import type {
  Bienestar,
  BienestarPost,
  BienestarPre,
  EstadoEntrenamiento,
  EstadoPartido,
  EventoTipo,
  FaseBienestar,
  FaseMenstrual,
  Molestia,
} from '../../models';
import { thresholds } from '../config/thresholds';
import { sumarDias, type Intervalo } from '../intervalos';
import { conteoAsistencia, eventosEntre, type EventoAsistencia } from '../stats/asistencia';
import {
  acwr,
  alertasJugador,
  cargaSesion,
  hooper,
  nivelAcwr,
  riesgoLesion,
  semaforoHooper,
  ultimoPre,
  type Acwr,
  type NivelRiesgo,
  type Semaforo,
  type TipoAlerta,
} from '../stats/bienestar';
import { ventana } from './formularios';
import { molestiasRepetidas, type MolestiaRepetida } from './molestias';

/**
 * Resumen de bienestar de un evento para el entrenador (§8.6): medias, semáforo por jugador
 * y alertas (§9.2). El riesgo y la carga usan el historial del equipo de los últimos 28 días y
 * la asistencia baja, las listas de los últimos 30 días (Fase 8).
 */

const DIA_MS = 86_400_000;

export function esPre(b: Bienestar): b is BienestarPre {
  return b.fase === 'pre';
}

export function esPost(b: Bienestar): b is BienestarPost {
  return b.fase === 'post';
}

function media(valores: readonly (number | null | undefined)[]): number | null {
  const v = valores.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  return v.length > 0 ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

interface EventoPendiente extends Intervalo {
  uid: string;
  tipo: EventoTipo;
  estado: EstadoEntrenamiento | EstadoPartido;
}

/**
 * Formularios pendientes de un jugador: los de eventos no cancelados cuya ventana se abrió en
 * los últimos 7 días y que no ha rellenado (§9.2: alerta con ≥ 2).
 */
export function formulariosPendientes(
  eventos: readonly EventoPendiente[],
  registros: readonly Pick<Bienestar, 'jugador_uid' | 'evento_uid' | 'fase'>[],
  jugadorUid: string,
  ahora: Date,
): number {
  const hechos = new Set(
    registros.filter((r) => r.jugador_uid === jugadorUid).map((r) => `${r.evento_uid}_${r.fase}`),
  );
  const desde = ahora.getTime() - thresholds.alertas.diasPendientes * DIA_MS;
  let pendientes = 0;
  for (const e of eventos) {
    if (e.estado === 'cancelado') continue;
    for (const fase of ['pre', 'post'] as FaseBienestar[]) {
      const abre = ventana(fase, e).inicio.getTime();
      if (abre > desde && abre <= ahora.getTime() && !hechos.has(`${e.uid}_${fase}`)) pendientes++;
    }
  }
  return pendientes;
}

export interface FilaBienestar {
  jugador_uid: string;
  pre: BienestarPre | null;
  post: BienestarPost | null;
  /** Solo para el staff del equipo (ADR-0015). */
  fase_menstrual: FaseMenstrual | null;
  hooper: number | null;
  semaforo: Semaforo | null;
  srpe: number | null;
  molestiasIntensas: Molestia[];
  /** Zonas que se repiten en sus formularios previos recientes (BL-25). */
  molestiasRepetidas: MolestiaRepetida[];
  acwr: Acwr;
  riesgo: NivelRiesgo;
  alertas: TipoAlerta[];
}

export interface ResumenBienestar {
  total: number;
  conPre: number;
  conPost: number;
  medias: {
    calidad_sueno: number | null;
    horas_sueno: number | null;
    estres: number | null;
    fatiga: number | null;
    dolor_muscular: number | null;
    hooper: number | null;
    rpe: number | null;
    duracion_min: number | null;
    srpe: number | null;
    recuperacion_percibida: number | null;
  };
  filas: FilaBienestar[];
  /** Jugadores con alguna alerta, los de mayor riesgo primero. */
  alertas: {
    jugador_uid: string;
    alertas: TipoAlerta[];
    riesgo: NivelRiesgo;
    molestiasRepetidas: MolestiaRepetida[];
  }[];
}

const ORDEN_RIESGO: Record<NivelRiesgo, number> = { alto: 0, moderado: 1, bajo: 2 };

export function resumenBienestarEvento(params: {
  eventoUid: string;
  jugadores: readonly string[];
  /** Registros del equipo de los últimos 28 días (incluidos los del evento). */
  historial: readonly Bienestar[];
  ciclos: ReadonlyMap<string, FaseMenstrual>;
  lesionados: ReadonlySet<string>;
  /** Eventos del equipo recientes para contar formularios pendientes. */
  eventos: readonly EventoPendiente[];
  /** Eventos con lista pasada de los últimos 30 días (alerta de asistencia baja, §9.2). */
  asistencia?: readonly Pick<EventoAsistencia, 'inicio' | 'resumen'>[];
  ahora: Date;
}): ResumenBienestar {
  const { eventoUid, historial, ahora } = params;
  const recientes = params.asistencia
    ? eventosEntre(params.asistencia, sumarDias(ahora, -thresholds.asistencia.ventanaDias), ahora)
    : null;
  const delEvento = historial.filter((b) => b.evento_uid === eventoUid);
  const filas: FilaBienestar[] = params.jugadores.map((uid) => {
    const pre =
      (delEvento.find((b) => b.jugador_uid === uid && esPre(b)) as BienestarPre | undefined) ??
      null;
    const post =
      (delEvento.find((b) => b.jugador_uid === uid && esPost(b)) as BienestarPost | undefined) ??
      null;
    const propios = historial.filter((b) => b.jugador_uid === uid);
    const carga = acwr(propios.filter(esPost), ahora);
    // El semáforo del riesgo usa el último pre del jugador (el del evento si lo hay).
    const referencia = pre ?? ultimoPre(propios.filter(esPre));
    const indice = referencia ? hooper(referencia) : null;
    const semaforo = indice === null ? null : semaforoHooper(indice);
    const riesgo = riesgoLesion({
      acwr: carga.ratio === null ? null : nivelAcwr(carga.ratio),
      hooper: semaforo,
      lesionActiva: params.lesionados.has(uid),
    });
    const repetidas = molestiasRepetidas(propios.filter(esPre), ahora);
    return {
      jugador_uid: uid,
      pre,
      post,
      fase_menstrual: params.ciclos.get(uid) ?? null,
      hooper: pre ? hooper(pre) : null,
      semaforo: pre ? semaforoHooper(hooper(pre)) : null,
      srpe: post ? cargaSesion(post) : null,
      molestiasIntensas: (pre?.molestias ?? []).filter(
        (m) => m.intensidad >= thresholds.alertas.molestiaIntensa,
      ),
      molestiasRepetidas: repetidas,
      acwr: carga,
      riesgo,
      alertas: alertasJugador({
        acwr: carga,
        riesgo,
        hooper: semaforo,
        asistencia30d: recientes ? conteoAsistencia(recientes, uid).tasa : null,
        formulariosPendientes: formulariosPendientes(params.eventos, historial, uid, ahora),
        molestiasRepetidas: repetidas.length,
      }),
    };
  });
  const pres = filas.map((f) => f.pre).filter((p): p is BienestarPre => p !== null);
  const posts = filas.map((f) => f.post).filter((p): p is BienestarPost => p !== null);
  return {
    total: filas.length,
    conPre: pres.length,
    conPost: posts.length,
    medias: {
      calidad_sueno: media(pres.map((p) => p.calidad_sueno)),
      horas_sueno: media(pres.map((p) => p.horas_sueno)),
      estres: media(pres.map((p) => p.estres)),
      fatiga: media(pres.map((p) => p.fatiga)),
      dolor_muscular: media(pres.map((p) => p.dolor_muscular)),
      hooper: media(pres.map((p) => hooper(p))),
      rpe: media(posts.map((p) => p.rpe)),
      duracion_min: media(posts.map((p) => p.duracion_min)),
      srpe: media(posts.map((p) => cargaSesion(p))),
      recuperacion_percibida: media(posts.map((p) => p.recuperacion_percibida)),
    },
    filas,
    alertas: filas
      .filter((f) => f.alertas.length > 0)
      .map((f) => ({
        jugador_uid: f.jugador_uid,
        alertas: f.alertas,
        riesgo: f.riesgo,
        molestiasRepetidas: f.molestiasRepetidas,
      }))
      .sort((a, b) => ORDEN_RIESGO[a.riesgo] - ORDEN_RIESGO[b.riesgo]),
  };
}
