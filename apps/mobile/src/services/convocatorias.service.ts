import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  where,
  type Transaction,
  type Unsubscribe,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';

import {
  admiteRespuestas,
  convocadosDe,
  convocatoriaId,
  generaIncidencia,
  normalizarRespuesta,
  type NuevaRespuesta,
} from '../domain/convocatorias/convocatoria';
import { AppError } from '../domain/errors';
import { claveLista } from '../domain/offline/cache';
import { ganaLaAccion } from '../domain/offline/cola';
import { getDb, getFirebase } from '../firebase';
import type {
  Asistencia,
  Convocatoria,
  Entrenamiento,
  EventoTipo,
  NewEntity,
  Partido,
  RespuestaConvocatoria,
  Salud,
  Sancion,
} from '../models';
import { suscribirConCache } from './cache.service';
import { withFirebaseErrors } from './errors';
import {
  conNulos,
  docRef,
  listEntities,
  subscribeEntities,
  subscribeEntity,
  writeCreate,
  writeUpdate,
} from './firestore-base.service';
import { fromFirestore } from './firestore-mappers';
import { paths } from './paths';
import { cargarLesionadosClub } from './salud.service';

/**
 * Convocatorias (§8.4, RF-002, RF-003, RF-016): una por evento (`{tipo}_{eventoUid}`).
 * Guardar y publicar van en una transacción que escribe la convocatoria, enlaza el evento y
 * crea las respuestas `pendiente` de los convocados que aún no tienen (las existentes no se
 * tocan: las reglas solo dejan al jugador o a su familia cambiarlas).
 */

const ESTADOS_VISIBLES = ['publicada', 'cerrada', 'cancelada'] as const;

export function subscribeConvocatoria(
  clubId: string,
  convId: string,
  onData: (conv: Convocatoria | null) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return suscribirConCache<Convocatoria | null>(
    `convocatoria:${clubId}:${convId}`,
    (entregar, fallar) =>
      subscribeEntity<Convocatoria>(paths.convocatoria(clubId, convId), entregar, fallar),
    onData,
    onError,
  );
}

/** Todas las respuestas (staff y coordinador). */
export function subscribeRespuestas(
  clubId: string,
  convId: string,
  onData: (respuestas: RespuestaConvocatoria[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return subscribeEntities<RespuestaConvocatoria>(
    paths.respuestas(clubId, convId),
    [],
    onData,
    onError,
  );
}

/** La respuesta de un jugador (el propio jugador o su familia). */
export function subscribeRespuesta(
  clubId: string,
  convId: string,
  jugadorUid: string,
  onData: (respuesta: RespuestaConvocatoria | null) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return suscribirConCache<RespuestaConvocatoria | null>(
    `respuesta:${clubId}:${convId}:${jugadorUid}`,
    (entregar, fallar) =>
      subscribeEntity<RespuestaConvocatoria>(
        `${paths.respuestas(clubId, convId)}/${jugadorUid}`,
        entregar,
        fallar,
      ),
    onData,
    onError,
  );
}

/**
 * Convocatorias visibles (publicadas, cerradas o canceladas) de unos jugadores desde una
 * fecha: una consulta por los del equipo y otra por los externos (las reglas exigen filtrar
 * por los propios jugadores).
 */
export function subscribeMisConvocatorias(
  clubId: string,
  jugadores: readonly string[],
  desde: Date,
  onData: (convocatorias: Convocatoria[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  const uids = [...new Set(jugadores)].slice(0, 30);
  if (uids.length === 0) {
    const timer = setTimeout(() => onData([]), 0);
    return () => clearTimeout(timer);
  }
  const contiene = (campo: string) =>
    uids.length === 1
      ? where(campo, 'array-contains', uids[0])
      : where(campo, 'array-contains-any', uids);
  return suscribirConCache<Convocatoria[]>(
    `mis-convocatorias:${clubId}:${claveLista(uids)}`,
    (entregarConMeta, fallar) => {
      const listas: (Convocatoria[] | undefined)[] = [undefined, undefined];
      const enCache = [false, false];
      const entregar = () => {
        if (listas.some((l) => l === undefined)) return;
        const porId = new Map<string, Convocatoria>();
        for (const c of listas.flat()) if (c) porId.set(c.uid, c);
        entregarConMeta(
          [...porId.values()].sort((a, b) => a.fecha_evento.getTime() - b.fecha_evento.getTime()),
          { fromCache: enCache.some(Boolean) },
        );
      };
      const unsubs = (['jugadores_uids', 'jugadores_externos_uids'] as const).map((campo, i) =>
        subscribeEntities<Convocatoria>(
          paths.convocatorias(clubId),
          [
            contiene(campo),
            where('estado', 'in', [...ESTADOS_VISIBLES]),
            where('fecha_evento', '>=', desde),
          ],
          (items, meta) => {
            listas[i] = items;
            enCache[i] = meta?.fromCache === true;
            entregar();
          },
          fallar,
        ),
      );
      return () => unsubs.forEach((u) => u());
    },
    onData,
    onError,
  );
}

// ---------------------------------------------------------------------------------------
// Datos para el formulario (indicadores)
// ---------------------------------------------------------------------------------------

export interface ContextoConvocatoria {
  salud: Salud[];
  sanciones: Sancion[];
  /** Jugadores del club con una lesión activa, también de otros equipos (BL-14). */
  lesionados: string[];
}

/**
 * Lesiones y sanciones del equipo (las lee su staff) y los lesionados del club (para los
 * externos). Las sanciones de un externo que cuentan son las de este equipo (ADR-0052): ya están.
 */
export async function cargarContextoEquipo(
  clubId: string,
  equipoUid: string,
): Promise<ContextoConvocatoria> {
  const porEquipo = [where('equipo_uid', '==', equipoUid)];
  const [salud, sanciones, lesionados] = await Promise.all([
    listEntities<Salud>(paths.salud(clubId), porEquipo),
    listEntities<Sancion>(paths.sanciones(clubId), porEquipo),
    cargarLesionadosClub(clubId),
  ]);
  return { salud, sanciones, lesionados };
}

/** Respuestas y asistencia de un evento (para el indicador «faltó al anterior»). */
export async function cargarRespuestasYAsistencia(
  clubId: string,
  evento: { tipo: EventoTipo; uid: string; convocatoria_uid?: string },
): Promise<{ respuestas: RespuestaConvocatoria[]; asistencias: Asistencia[] }> {
  const coleccion = evento.tipo === 'partido' ? 'partidos' : 'entrenamientos';
  const [respuestas, asistencias] = await Promise.all([
    evento.convocatoria_uid
      ? listEntities<RespuestaConvocatoria>(paths.respuestas(clubId, evento.convocatoria_uid))
      : Promise.resolve([]),
    listEntities<Asistencia>(paths.asistencia(clubId, coleccion, evento.uid)),
  ]);
  return { respuestas, asistencias };
}

// ---------------------------------------------------------------------------------------
// Guardar y publicar (CU-02)
// ---------------------------------------------------------------------------------------

async function leer<T extends { uid: string }>(tx: Transaction, path: string): Promise<T | null> {
  const snap = await tx.get(docRef(path));
  const data = snap.data();
  return snap.exists() && data ? fromFirestore<T>(snap.id, data) : null;
}

function rutaEvento(clubId: string, tipo: EventoTipo, uid: string): string {
  return tipo === 'partido' ? paths.partido(clubId, uid) : paths.entrenamiento(clubId, uid);
}

export interface DatosConvocatoria {
  evento_tipo: EventoTipo;
  evento_uid: string;
  titulo: string;
  mensaje?: string;
  jugadores_uids: string[];
  jugadores_externos_uids: string[];
  cierre_respuestas_en: Date | null;
}

export interface ResultadoConvocatoria {
  convId: string;
  estado: Convocatoria['estado'];
  /** Respuestas `pendiente` creadas (convocados nuevos al publicar o al editar). */
  nuevas: string[];
}

/**
 * Guarda la convocatoria del evento (alta o edición) y, con `publicar`, la publica. Una ya
 * publicada sigue publicada al editarla; las cerradas o canceladas no se editan.
 */
export async function guardarConvocatoria(
  clubId: string,
  actorUid: string,
  datos: DatosConvocatoria,
  opciones: { publicar: boolean },
): Promise<ResultadoConvocatoria> {
  const convId = convocatoriaId(datos.evento_tipo, datos.evento_uid);
  return withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const [evento, actual] = await Promise.all([
        leer<Entrenamiento | Partido>(tx, rutaEvento(clubId, datos.evento_tipo, datos.evento_uid)),
        leer<Convocatoria>(tx, paths.convocatoria(clubId, convId)),
      ]);
      if (!evento || evento.eliminado_en || evento.estado !== 'programado') {
        throw new AppError('conflict', 'errors.conflict');
      }
      if (actual && (actual.estado === 'cerrada' || actual.estado === 'cancelada')) {
        throw new AppError('conflict', 'errors.conflict');
      }
      const estado: Convocatoria['estado'] =
        opciones.publicar || actual?.estado === 'publicada' ? 'publicada' : 'borrador';
      const convocados = convocadosDe(datos);
      // Respuestas existentes (solo si la convocatoria ya existía: si no, no hay ninguna).
      const existentes = new Set<string>();
      if (actual && estado === 'publicada') {
        const snaps = await Promise.all(
          convocados.map((u) => tx.get(docRef(`${paths.respuestas(clubId, convId)}/${u}`))),
        );
        snaps.forEach((s, i) => {
          if (s.exists()) existentes.add(convocados[i] ?? '');
        });
      }

      const campos = {
        evento_tipo: datos.evento_tipo,
        evento_uid: datos.evento_uid,
        equipo_uid: evento.equipo_uid,
        temporada_uid: evento.temporada_uid,
        titulo: datos.titulo,
        mensaje: datos.mensaje,
        fecha_evento: evento.fecha_inicio,
        lugar: evento.lugar,
        estado,
        jugadores_uids: datos.jugadores_uids,
        jugadores_externos_uids: datos.jugadores_externos_uids,
        cierre_respuestas_en: datos.cierre_respuestas_en,
      };
      const ref = docRef(paths.convocatoria(clubId, convId));
      const publicadaAhora = estado === 'publicada' && actual?.estado !== 'publicada';
      if (actual) {
        writeUpdate(
          tx,
          ref,
          {
            ...conNulos(campos, ['mensaje', 'cierre_respuestas_en']),
            ...(publicadaAhora ? { publicada_en: serverTimestamp() } : {}),
          },
          actorUid,
        );
      } else {
        writeCreate(
          tx,
          ref,
          {
            ...campos,
            publicada_en: publicadaAhora ? serverTimestamp() : null,
            notificacion_fallida_uids: [],
          },
          actorUid,
        );
      }
      if (evento.convocatoria_uid !== convId) {
        writeUpdate(
          tx,
          docRef(rutaEvento(clubId, datos.evento_tipo, datos.evento_uid)),
          { convocatoria_uid: convId },
          actorUid,
        );
      }
      const nuevas = estado === 'publicada' ? convocados.filter((u) => !existentes.has(u)) : [];
      for (const jugador of nuevas) {
        const respuesta: NewEntity<RespuestaConvocatoria> = {
          equipo_uid: evento.equipo_uid,
          jugador_uid: jugador,
          estado: 'pendiente',
          respondido_por: null,
          respondido_en: null,
        };
        writeCreate(
          tx,
          docRef(`${paths.respuestas(clubId, convId)}/${jugador}`),
          respuesta,
          actorUid,
        );
      }
      return { convId, estado, nuevas };
    }),
  );
}

async function cambiarEstado(
  clubId: string,
  actorUid: string,
  convId: string,
  desde: readonly Convocatoria['estado'][],
  hacia: Convocatoria['estado'],
): Promise<void> {
  await withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const conv = await leer<Convocatoria>(tx, paths.convocatoria(clubId, convId));
      if (!conv || !desde.includes(conv.estado)) throw new AppError('conflict', 'errors.conflict');
      writeUpdate(tx, docRef(paths.convocatoria(clubId, convId)), { estado: hacia }, actorUid);
    }),
  );
}

/** Cancelar (borrador o publicada): los convocados dejan de poder responder. */
export function cancelarConvocatoria(clubId: string, actorUid: string, convId: string) {
  return cambiarEstado(clubId, actorUid, convId, ['borrador', 'publicada'], 'cancelada');
}

/** Cierre manual de respuestas: los pendientes quedan «sin respuesta». */
export function cerrarConvocatoria(clubId: string, actorUid: string, convId: string) {
  return cambiarEstado(clubId, actorUid, convId, ['publicada'], 'cerrada');
}

// ---------------------------------------------------------------------------------------
// Responder (CU-03)
// ---------------------------------------------------------------------------------------

/**
 * Respuesta del jugador o de su familiar (ID = jugador). Un «No puedo» por lesión crea, en la
 * misma transacción y una sola vez, una incidencia de salud `molestia` sin revisar (§8.4).
 * Desde la cola offline llega `accionEn`: si alguien respondió después, gana el servidor y no
 * se escribe nada (`omitida`, last-write-wins §13). Fuera de plazo se rechaza.
 */
export async function responderConvocatoria(
  clubId: string,
  params: {
    actorUid: string;
    convId: string;
    jugadorUid: string;
    /** persona_uid de quien responde (jugador o familiar). */
    respondidoPor: string;
    respuesta: NuevaRespuesta;
    /** Equipo del jugador para la incidencia de salud (su equipo, aunque sea externo). */
    equipoSalud: string | null;
    /** Momento de la respuesta en el dispositivo (cola offline). */
    accionEn?: Date;
  },
): Promise<{ incidencia: boolean; omitida?: boolean }> {
  const respuesta = normalizarRespuesta(params.respuesta);
  const ruta = `${paths.respuestas(clubId, params.convId)}/${params.jugadorUid}`;
  return withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const [conv, anterior] = await Promise.all([
        leer<Convocatoria>(tx, paths.convocatoria(clubId, params.convId)),
        leer<RespuestaConvocatoria>(tx, ruta),
      ]);
      if (!conv) throw new AppError('not-found', 'errors.notFound');
      if (!admiteRespuestas(conv, new Date())) {
        throw new AppError('conflict', 'convocatorias.respuesta.cerrada');
      }
      if (params.accionEn && anterior && !ganaLaAccion(anterior.respondido_en, params.accionEn)) {
        return { incidencia: false, omitida: true };
      }
      const datos = {
        equipo_uid: conv.equipo_uid,
        jugador_uid: params.jugadorUid,
        estado: respuesta.estado,
        motivo: respuesta.motivo,
        comentario: respuesta.comentario,
        respondido_por: params.respondidoPor,
        respondido_en: serverTimestamp(),
      };
      if (anterior)
        writeUpdate(tx, docRef(ruta), conNulos(datos, ['motivo', 'comentario']), params.actorUid);
      else writeCreate(tx, docRef(ruta), datos, params.actorUid);

      const incidencia = generaIncidencia(anterior, respuesta);
      if (incidencia) {
        const salud: NewEntity<Salud> = {
          jugador_uid: params.jugadorUid,
          equipo_uid: params.equipoSalud ?? conv.equipo_uid,
          tipo: 'molestia',
          gravedad: 'leve',
          descripcion: respuesta.comentario,
          fecha_inicio: new Date(),
          estado: 'activa',
          origen_evento_uid: conv.evento_uid,
          reportado_por: params.respondidoPor,
          revisada: false,
        };
        writeCreate(tx, doc(collection(getDb(), paths.salud(clubId))), salud, params.actorUid);
      }
      return { incidencia };
    }),
  );
}

/**
 * «Recordar a pendientes» (§8.4): push y bandeja a los convocados sin respuesta y sus familias,
 * con la callable `recordarConvocatoria` (como mucho uno por jugador y hora; ADR-0062).
 */
export function recordarPendientes(
  clubId: string,
  convId: string,
): Promise<{ pendientes: number; notificados: number }> {
  return withFirebaseErrors(async () => {
    const llamar = httpsCallable<
      { clubUid: string; convocatoriaUid: string },
      { pendientes: number; notificados: number }
    >(getFirebase().functions, 'recordarConvocatoria');
    return (await llamar({ clubUid: clubId, convocatoriaUid: convId })).data;
  });
}
