import { runTransaction, where, type Unsubscribe } from 'firebase/firestore';

import type { AppError } from '../domain/errors';
import { bienestarId } from '../domain/ids';
import { ganaLaAccion } from '../domain/offline/cola';
import { getDb } from '../firebase';
import type {
  Bienestar,
  BienestarCiclo,
  BienestarPost,
  BienestarPre,
  EventoTipo,
  FaseBienestar,
  FaseMenstrual,
} from '../models';
import { withFirebaseErrors } from './errors';
import {
  conNulos,
  docRef,
  getEntity,
  listEntities,
  subscribeEntities,
  subscribeEntity,
  writeCreate,
  writeUpdate,
} from './firestore-base.service';
import { fromFirestore } from './firestore-mappers';
import { paths } from './paths';

/**
 * Bienestar (§8.6, RF-009): formularios pre y post por evento y jugador (ID determinista
 * `${evento}_${jugador}_${fase}`), la fase del ciclo en un documento privado que solo ve el
 * staff del equipo (ADR-0015) y las lecturas del resumen del entrenador.
 */

const ruta = (clubId: string, id: string) => `${paths.bienestar(clubId)}/${id}`;
/** `privado/ciclo` (BIENESTAR_CICLO_DOC_ID). */
const rutaCiclo = (clubId: string, id: string) => paths.bienestarCiclo(clubId, id);

export function subscribeFormulario(
  clubId: string,
  eventoUid: string,
  jugadorUid: string,
  fase: FaseBienestar,
  onData: (registro: Bienestar | null) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return subscribeEntity<Bienestar>(
    ruta(clubId, bienestarId(eventoUid, jugadorUid, fase)),
    onData,
    onError,
  );
}

export function subscribeCiclo(
  clubId: string,
  eventoUid: string,
  jugadorUid: string,
  onData: (ciclo: BienestarCiclo | null) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return subscribeEntity<BienestarCiclo>(
    rutaCiclo(clubId, bienestarId(eventoUid, jugadorUid, 'pre')),
    onData,
    onError,
  );
}

export type DatosPre = Pick<
  BienestarPre,
  'calidad_sueno' | 'horas_sueno' | 'estres' | 'fatiga' | 'dolor_muscular' | 'molestias'
>;
export type DatosPost = Pick<
  BienestarPost,
  'rpe' | 'duracion_min' | 'recuperacion_percibida' | 'comentario'
>;

const OPCIONALES_PRE = ['horas_sueno', 'molestias'] as const;
const OPCIONALES_POST = ['recuperacion_percibida', 'comentario'] as const;

/**
 * Guarda (alta o edición durante 24 h) el formulario de un jugador. En el pre, con
 * `faseMenstrual` definida se guarda también el documento privado del ciclo; `null` tras haberla
 * registrado la deja en «prefiero no decirlo» (el documento no se borra).
 */
export async function guardarFormulario(
  clubId: string,
  params: {
    actorUid: string;
    evento: { tipo: EventoTipo; uid: string; equipo_uid: string; inicio: Date };
    jugadorUid: string;
    formulario: { fase: 'pre'; datos: DatosPre } | { fase: 'post'; datos: DatosPost };
    /** Solo en el pre y si se pregunta (§8.6). `undefined`: no se pregunta. */
    faseMenstrual?: FaseMenstrual | null;
    /** Momento del envío en el dispositivo (cola offline): si se editó después, gana el servidor. */
    accionEn?: Date;
  },
): Promise<void> {
  const { evento, jugadorUid, formulario } = params;
  const id = bienestarId(evento.uid, jugadorUid, formulario.fase);
  await withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const preguntaCiclo = formulario.fase === 'pre' && params.faseMenstrual !== undefined;
      const [actual, ciclo] = await Promise.all([
        tx.get(docRef(ruta(clubId, id))),
        preguntaCiclo ? tx.get(docRef(rutaCiclo(clubId, id))) : Promise.resolve(null),
      ]);
      const actualizadoEn = actual.exists()
        ? fromFirestore<Bienestar>(actual.id, actual.data()).actualizado_en
        : null;
      if (params.accionEn && !ganaLaAccion(actualizadoEn, params.accionEn)) return;
      const base = {
        jugador_uid: jugadorUid,
        equipo_uid: evento.equipo_uid,
        evento_tipo: evento.tipo,
        evento_uid: evento.uid,
        fase: formulario.fase,
        // La fecha de la sesión (cuenta en el día del evento para la carga, §9.2).
        fecha: evento.inicio,
      };
      const opcionales = formulario.fase === 'pre' ? OPCIONALES_PRE : OPCIONALES_POST;
      const ref = docRef(ruta(clubId, id));
      if (actual.exists()) {
        writeUpdate(
          tx,
          ref,
          conNulos({ ...base, ...formulario.datos } as Record<string, unknown>, [...opcionales]),
          params.actorUid,
        );
      } else {
        writeCreate(tx, ref, { ...base, ...formulario.datos }, params.actorUid);
      }
      if (preguntaCiclo && ciclo) {
        const fase = params.faseMenstrual ?? (ciclo.exists() ? 'prefiero_no_decir' : null);
        if (fase) {
          const datosCiclo = {
            jugador_uid: jugadorUid,
            equipo_uid: evento.equipo_uid,
            evento_uid: evento.uid,
            fase_menstrual: fase,
          };
          const refCiclo = docRef(rutaCiclo(clubId, id));
          if (ciclo.exists()) writeUpdate(tx, refCiclo, datosCiclo, params.actorUid);
          else writeCreate(tx, refCiclo, datosCiclo, params.actorUid);
        }
      }
    }),
  );
}

/** Formularios de un evento (staff del equipo). */
export function subscribeBienestarEvento(
  clubId: string,
  equipoUid: string,
  eventoUid: string,
  onData: (registros: Bienestar[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return subscribeEntities<Bienestar>(
    paths.bienestar(clubId),
    [where('equipo_uid', '==', equipoUid), where('evento_uid', '==', eventoUid)],
    onData,
    onError,
  );
}

/** Historial del equipo desde una fecha (carga y riesgo, §9.2). */
export async function cargarBienestarEquipo(
  clubId: string,
  equipoUid: string,
  desde: Date,
): Promise<Bienestar[]> {
  return listEntities<Bienestar>(paths.bienestar(clubId), [
    where('equipo_uid', '==', equipoUid),
    where('fecha', '>=', desde),
  ]);
}

/** Fases del ciclo de los formularios pre de un evento (solo el staff del equipo, ADR-0015). */
export async function cargarCiclos(
  clubId: string,
  eventoUid: string,
  jugadores: readonly string[],
): Promise<Map<string, FaseMenstrual>> {
  const ciclos = await Promise.all(
    jugadores.map((j) =>
      getEntity<BienestarCiclo>(rutaCiclo(clubId, bienestarId(eventoUid, j, 'pre'))),
    ),
  );
  const out = new Map<string, FaseMenstrual>();
  ciclos.forEach((c, i) => {
    const j = jugadores[i];
    if (c && j) out.set(j, c.fase_menstrual);
  });
  return out;
}
