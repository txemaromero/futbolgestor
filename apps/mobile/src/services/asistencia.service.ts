import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';

import {
  filasCambiadas,
  nuevasLesiones,
  resumenAsistencia,
  resumenParaEvento,
  type FilaAsistencia,
  type ResumenAsistencia,
} from '../domain/convocatorias/asistencia';
import { AppError } from '../domain/errors';
import { ganaLaAccion } from '../domain/offline/cola';
import { getDb } from '../firebase';
import type { Asistencia, Entrenamiento, EventoTipo, NewEntity, Partido, Salud } from '../models';
import { withFirebaseErrors } from './errors';
import {
  conNulos,
  docRef,
  subscribeEntities,
  subscribeEntity,
  writeCreate,
  writeUpdate,
} from './firestore-base.service';
import { fromFirestore } from './firestore-mappers';
import { paths } from './paths';

/**
 * Asistencia (§8.5, RF-004): pase de lista de entrenamientos (CU-04) y validación de la
 * asistencia de un partido. Un registro por jugador (ID = jugador) en una transacción con el
 * evento (`asistencia_registrada_en/por` o `asistencia_validada`, más `asistencia_resumen` con el
 * estado de cada jugador para las estadísticas, ADR-0055) y, para cada nueva ausencia
 * por lesión, una incidencia de salud sin revisar que se escala al staff (§8.5).
 */

const coleccion = (tipo: EventoTipo) => (tipo === 'partido' ? 'partidos' : 'entrenamientos');

export function subscribeAsistencias(
  clubId: string,
  tipo: EventoTipo,
  eventoUid: string,
  onData: (registros: Asistencia[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return subscribeEntities<Asistencia>(
    paths.asistencia(clubId, coleccion(tipo), eventoUid),
    [],
    onData,
    onError,
  );
}

/** El registro de un jugador (lo leen él y su familia). */
export function subscribeAsistenciaJugador(
  clubId: string,
  tipo: EventoTipo,
  eventoUid: string,
  jugadorUid: string,
  onData: (registro: Asistencia | null) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return subscribeEntity<Asistencia>(
    `${paths.asistencia(clubId, coleccion(tipo), eventoUid)}/${jugadorUid}`,
    onData,
    onError,
  );
}

export interface GuardarAsistencia {
  actorUid: string;
  /** persona_uid de quien pasa lista (`registrado_por`). */
  actorPersonaUid: string;
  tipo: EventoTipo;
  eventoUid: string;
  filas: readonly FilaAsistencia[];
  /**
   * Momento del pase de lista en el dispositivo (cola offline): una fila que alguien cambió
   * después en el servidor se queda como está (last-write-wins, §13).
   */
  accionEn?: Date;
}

export interface ResultadoAsistencia {
  resumen: ResumenAsistencia;
  lesiones: string[];
}

export async function guardarAsistencia(
  clubId: string,
  params: GuardarAsistencia,
): Promise<ResultadoAsistencia> {
  const rutaEvento =
    params.tipo === 'partido'
      ? paths.partido(clubId, params.eventoUid)
      : paths.entrenamiento(clubId, params.eventoUid);
  const base = paths.asistencia(clubId, coleccion(params.tipo), params.eventoUid);
  return withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const snapEvento = await tx.get(docRef(rutaEvento));
      const dataEvento = snapEvento.data();
      const evento =
        snapEvento.exists() && dataEvento
          ? fromFirestore<Entrenamiento | Partido>(snapEvento.id, dataEvento)
          : null;
      const cerrado =
        !evento ||
        evento.eliminado_en ||
        evento.estado === 'cancelado' ||
        (params.tipo === 'partido' && (evento as Partido).acta_cerrada);
      if (!evento || cerrado) throw new AppError('conflict', 'errors.conflict');

      const snaps = await Promise.all(
        params.filas.map((f) => tx.get(docRef(`${base}/${f.jugador_uid}`))),
      );
      const existentes = new Map<string, Asistencia>();
      snaps.forEach((s) => {
        const d = s.data();
        if (s.exists() && d) existentes.set(s.id, fromFirestore<Asistencia>(s.id, d));
      });
      const filas = params.filas.map((f): FilaAsistencia => {
        const e = existentes.get(f.jugador_uid);
        if (!params.accionEn || !e || ganaLaAccion(e.registrado_en, params.accionEn)) return f;
        return {
          jugador_uid: f.jugador_uid,
          estado: e.estado,
          ...(e.motivo ? { motivo: e.motivo } : {}),
          ...(e.nota ? { nota: e.nota } : {}),
        };
      });

      for (const fila of filasCambiadas(filas, existentes)) {
        const datos = {
          equipo_uid: evento.equipo_uid,
          estado: fila.estado,
          motivo: fila.motivo,
          nota: fila.nota,
          registrado_por: params.actorPersonaUid,
          registrado_en: serverTimestamp(),
        };
        const ref = docRef(`${base}/${fila.jugador_uid}`);
        if (existentes.has(fila.jugador_uid)) {
          writeUpdate(tx, ref, conNulos(datos, ['motivo', 'nota']), params.actorUid);
        } else {
          writeCreate(tx, ref, datos, params.actorUid);
        }
      }

      writeUpdate(
        tx,
        docRef(rutaEvento),
        params.tipo === 'partido'
          ? { asistencia_validada: true, asistencia_resumen: resumenParaEvento(filas) }
          : {
              asistencia_registrada_en: serverTimestamp(),
              asistencia_registrada_por: params.actorPersonaUid,
              asistencia_resumen: resumenParaEvento(filas),
            },
        params.actorUid,
      );

      const lesiones = nuevasLesiones(filas, existentes);
      for (const jugador of lesiones) {
        const salud: NewEntity<Salud> = {
          jugador_uid: jugador,
          // El equipo del evento: su staff la crea y la revisa (también para los externos).
          equipo_uid: evento.equipo_uid,
          tipo: 'lesion',
          gravedad: 'leve',
          fecha_inicio: evento.fecha_inicio,
          estado: 'activa',
          origen_evento_uid: params.eventoUid,
          reportado_por: params.actorPersonaUid,
          revisada: false,
        };
        writeCreate(tx, doc(collection(getDb(), paths.salud(clubId))), salud, params.actorUid);
      }
      return { resumen: resumenAsistencia(filas), lesiones };
    }),
  );
}
