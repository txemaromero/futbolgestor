/**
 * Punto de entrada de Cloud Functions (2.ª gen) de futbolgestor.
 *
 * Estructura (§4):
 *  - notifications/  envío de push vía Expo Push API, bandeja y acciones rápidas (Fase 9)
 *  - triggers/       triggers de Firestore que generan notificaciones (Fase 9)
 *  - scheduled/      funciones programadas: recordatorios y recibos (Fase 9) y caducidad de
 *                    documentos médicos (Fase 10)
 *  - lib/            utilidades puras y configuración compartida
 *
 * Los triggers solo traducen el evento a los manejadores (probados con el emulador en `test/`).
 * Las entregas son «al menos una vez»: los manejadores son idempotentes (ADR-0060).
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { logger } from 'firebase-functions';
import { setGlobalOptions } from 'firebase-functions/v2';
import {
  onDocumentCreated,
  onDocumentUpdated,
  onDocumentWritten,
  type Change,
  type DocumentSnapshot,
} from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { CADUCIDAD, HUERFANOS, MAX_INSTANCES, REGION, ZONA_HORARIA } from './lib/config';
import { buildHealthResponse } from './lib/health';
import { ErrorAccion, responderDesdeNotificacion, validarDatos } from './notifications/acciones';
import { servicioExpo } from './notifications/expo';
import { recordarPendientes, validarRecordatorio } from './notifications/recordar';
import { avisarCaducidades } from './scheduled/caducidad';
import { limpiarHuerfanos } from './scheduled/huerfanos';
import { procesarRecibos } from './scheduled/recibos';
import { enviarRecordatorios } from './scheduled/recordatorios';
import { alActualizarEquipo, alCrearSalud, alEscribirSolicitud } from './triggers/club';
import { alEscribirSalud } from './triggers/disponibilidad';
import {
  alEscribirConvocatoria,
  alEscribirRespuesta,
  type Contexto,
} from './triggers/convocatorias';
import { alActualizarEvento, alCrearIncidencia, type TipoEvento } from './triggers/eventos';

setGlobalOptions({ region: REGION, maxInstances: MAX_INSTANCES });
initializeApp();

let contexto: Contexto | null = null;
/** Firestore y el servicio de push, creados en la primera invocación. */
function ctx(): Contexto {
  contexto ??= {
    db: getFirestore(),
    // Solo hace falta si se activa la seguridad de push en Expo (DEPLOY.md).
    push: servicioExpo({ accessToken: process.env.EXPO_ACCESS_TOKEN }),
  };
  return contexto;
}

type Datos = Record<string, unknown> | undefined;
const cambio = (c: Change<DocumentSnapshot> | undefined): { antes: Datos; despues: Datos } => ({
  antes: c?.before.exists ? c.before.data() : undefined,
  despues: c?.after.exists ? c.after.data() : undefined,
});

/** Callable autenticada de comprobación de salud. */
export const ping = onCall((request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Se requiere autenticación');
  }
  return buildHealthResponse(request.auth.uid);
});

// ---------------------------------------------------------------------------------------
// Callables: acción rápida «Confirmar» / «No puedo» con la app cerrada y recordatorio manual
// a los pendientes (ADR-0062)
// ---------------------------------------------------------------------------------------

export const responderConvocatoria = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Se requiere autenticación');
  try {
    return await responderDesdeNotificacion(ctx().db, request.auth.uid, validarDatos(request.data));
  } catch (error) {
    if (error instanceof ErrorAccion) throw new HttpsError(error.codigo, error.message);
    throw error;
  }
});

/** «Recordar a pendientes» del panel de la convocatoria (staff del equipo o coordinador). */
export const recordarConvocatoria = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Se requiere autenticación');
  try {
    const { db, push } = ctx();
    return await recordarPendientes(db, push, request.auth.uid, validarRecordatorio(request.data));
  } catch (error) {
    if (error instanceof ErrorAccion) throw new HttpsError(error.codigo, error.message);
    throw error;
  }
});

// ---------------------------------------------------------------------------------------
// Triggers de Firestore (§12)
// ---------------------------------------------------------------------------------------

export const notificarConvocatoria = onDocumentWritten(
  'clubs/{clubUid}/convocatorias/{convUid}',
  (event) =>
    alEscribirConvocatoria(ctx(), {
      clubUid: event.params.clubUid,
      convUid: event.params.convUid,
      ...cambio(event.data),
      eventoId: event.id,
    }),
);

export const notificarRespuesta = onDocumentWritten(
  'clubs/{clubUid}/convocatorias/{convUid}/respuestas/{jugadorUid}',
  (event) =>
    alEscribirRespuesta(ctx(), {
      clubUid: event.params.clubUid,
      convUid: event.params.convUid,
      jugadorUid: event.params.jugadorUid,
      ...cambio(event.data),
      eventoId: event.id,
    }),
);

const triggerEvento = (tipo: TipoEvento) =>
  onDocumentUpdated(
    `clubs/{clubUid}/${tipo === 'partido' ? 'partidos' : 'entrenamientos'}/{eventoUid}`,
    (event) =>
      alActualizarEvento(ctx(), {
        clubUid: event.params.clubUid,
        tipo,
        eventoUid: event.params.eventoUid,
        ...cambio(event.data),
        eventoId: event.id,
      }),
  );

export const notificarEntrenamiento = triggerEvento('entrenamiento');
export const notificarPartido = triggerEvento('partido');

export const notificarGol = onDocumentCreated(
  'clubs/{clubUid}/partidos/{partidoUid}/incidencias/{incidenciaUid}',
  (event) =>
    alCrearIncidencia(ctx(), {
      clubUid: event.params.clubUid,
      partidoUid: event.params.partidoUid,
      incidenciaUid: event.params.incidenciaUid,
      incidencia: event.data?.data(),
    }),
);

export const notificarEquipo = onDocumentUpdated('clubs/{clubUid}/equipos/{equipoUid}', (event) =>
  alActualizarEquipo(ctx(), {
    clubUid: event.params.clubUid,
    equipoUid: event.params.equipoUid,
    ...cambio(event.data),
    eventoId: event.id,
  }),
);

export const notificarSalud = onDocumentCreated('clubs/{clubUid}/salud/{saludUid}', (event) =>
  alCrearSalud(ctx(), {
    clubUid: event.params.clubUid,
    saludUid: event.params.saludUid,
    salud: event.data?.data(),
  }),
);

/** Resumen de disponibilidad del jugador (lesión activa) para el staff de otros equipos (BL-14). */
export const disponibilidadSalud = onDocumentWritten('clubs/{clubUid}/salud/{saludUid}', (event) =>
  alEscribirSalud(ctx(), { clubUid: event.params.clubUid, ...cambio(event.data) }),
);

export const notificarSolicitud = onDocumentWritten(
  'clubs/{clubUid}/solicitudes/{solicitudUid}',
  (event) =>
    alEscribirSolicitud(ctx(), {
      clubUid: event.params.clubUid,
      solicitudUid: event.params.solicitudUid,
      ...cambio(event.data),
      eventoId: event.id,
    }),
);

// ---------------------------------------------------------------------------------------
// Programadas
// ---------------------------------------------------------------------------------------

export const recordatorios = onSchedule(
  { schedule: 'every 15 minutes', timeZone: ZONA_HORARIA },
  async (event) => {
    await enviarRecordatorios(ctx(), new Date(event.scheduleTime));
  },
);

/** Documentos médicos que caducan en 30 días: a la familia y a la coordinación (ADR-0063). */
export const caducidadDocumentos = onSchedule(
  { schedule: CADUCIDAD.horario, timeZone: ZONA_HORARIA },
  async (event) => {
    await avisarCaducidades(ctx(), new Date(event.scheduleTime));
  },
);

/** Ficheros de documentos médicos sin metadatos o con borrado lógico (ADR-0069). */
export const limpiezaHuerfanos = onSchedule(
  { schedule: HUERFANOS.horario, timeZone: ZONA_HORARIA },
  async (event) => {
    const { borrados } = await limpiarHuerfanos(
      { db: ctx().db, bucket: getStorage().bucket() },
      new Date(event.scheduleTime),
    );
    if (borrados.length > 0) logger.info('Ficheros huérfanos borrados', { borrados });
  },
);

export const recibosPush = onSchedule(
  { schedule: 'every 30 minutes', timeZone: ZONA_HORARIA },
  async () => {
    await procesarRecibos(ctx().db, ctx().push);
  },
);
