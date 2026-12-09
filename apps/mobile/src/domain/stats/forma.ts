import type { BienestarPost, BienestarPre } from '../../models';
import { molestiasRepetidas } from '../bienestar/molestias';
import { thresholds } from '../config/thresholds';
import {
  acwr,
  acwrFueraDeRango,
  alertasJugador,
  cargaMuscular,
  hooper,
  nivelAcwr,
  riesgoLesion,
  semaforoHooper,
  ultimoPre,
  type Acwr,
  type NivelAcwr,
  type NivelRiesgo,
  type Semaforo,
  type TipoAlerta,
} from './bienestar';

/**
 * Análisis deportivo y estado de forma (§8.8, §9.2): Hooper, ACWR con su rango, carga
 * muscular, riesgo de lesión, alertas, estado de forma (últimos 5 registros), evolución del
 * RPE (últimas 10 sesiones) y el estado de forma del grupo.
 */

type Pre = Pick<
  BienestarPre,
  'jugador_uid' | 'fecha' | 'calidad_sueno' | 'estres' | 'fatiga' | 'dolor_muscular' | 'molestias'
>;
type Post = Pick<BienestarPost, 'jugador_uid' | 'fecha' | 'rpe' | 'duracion_min' | 'evento_uid'>;

function media(valores: readonly number[]): number | null {
  return valores.length > 0 ? valores.reduce((a, b) => a + b, 0) / valores.length : null;
}

const recientes = <T extends { fecha: Date }>(lista: readonly T[], n: number): T[] =>
  [...lista].sort((a, b) => b.fecha.getTime() - a.fecha.getTime()).slice(0, n);

export interface EstadoForma {
  /** Registros considerados (pre + post). */
  registros: number;
  calidad_sueno: number | null;
  fatiga: number | null;
  rpe: number | null;
}

/** Medias de calidad del sueño y fatiga (últimos N pre) y de RPE (últimos N post). */
export function estadoForma(
  pres: readonly Pre[],
  posts: readonly Post[],
  n: number = thresholds.estadisticas.registrosForma,
): EstadoForma {
  const p = recientes(pres, n);
  const q = recientes(posts, n);
  return {
    registros: p.length + q.length,
    calidad_sueno: media(p.map((x) => x.calidad_sueno)),
    fatiga: media(p.map((x) => x.fatiga)),
    rpe: media(q.map((x) => x.rpe)),
  };
}

export interface PuntoRpe {
  evento_uid: string;
  fecha: Date;
  rpe: number;
}

/** RPE de las últimas N sesiones, de la más antigua a la más reciente. */
export function evolucionRpe(
  posts: readonly Post[],
  n: number = thresholds.estadisticas.sesionesRpe,
): PuntoRpe[] {
  return recientes(posts, n)
    .reverse()
    .map((p) => ({ evento_uid: p.evento_uid, fecha: p.fecha, rpe: p.rpe }));
}

export interface AnalisisJugador {
  hooper: number | null;
  semaforo: Semaforo | null;
  acwr: Acwr;
  nivelAcwr: NivelAcwr | null;
  /** Fuera de 0.8–1.3: se muestra «Fuera de rango». */
  fueraDeRango: boolean;
  cargaMuscular: number | null;
  riesgo: NivelRiesgo;
  alertas: TipoAlerta[];
}

/** Análisis deportivo de un jugador a fecha `ahora` (§9.2). */
export function analisisJugador(params: {
  pres: readonly Pre[];
  posts: readonly Post[];
  lesionActiva: boolean;
  /** Asistencia de los últimos 30 días (0–1) o `null` sin registros. */
  asistencia30d: number | null;
  formulariosPendientes: number;
  ahora: Date;
}): AnalisisJugador {
  const pasados = <T extends { fecha: Date }>(l: readonly T[]) =>
    l.filter((x) => x.fecha.getTime() <= params.ahora.getTime());
  const ultimo = ultimoPre(pasados(params.pres));
  const indice = ultimo ? hooper(ultimo) : null;
  const semaforo = indice === null ? null : semaforoHooper(indice);
  const carga = acwr(params.posts, params.ahora);
  const nivel = carga.ratio === null ? null : nivelAcwr(carga.ratio);
  const riesgo = riesgoLesion({ acwr: nivel, hooper: semaforo, lesionActiva: params.lesionActiva });
  return {
    hooper: indice,
    semaforo,
    acwr: carga,
    nivelAcwr: nivel,
    fueraDeRango: carga.ratio !== null && acwrFueraDeRango(carga.ratio),
    cargaMuscular: cargaMuscular(pasados(params.pres)),
    riesgo,
    alertas: alertasJugador({
      acwr: carga,
      riesgo,
      hooper: semaforo,
      asistencia30d: params.asistencia30d,
      formulariosPendientes: params.formulariosPendientes,
      // La misma zona en varios formularios previos recientes (BL-25).
      molestiasRepetidas: molestiasRepetidas(pasados(params.pres), params.ahora).length,
    }),
  };
}

export interface FormaGrupo extends EstadoForma {
  /** Jugadores con algún registro. */
  jugadores: number;
  riesgo: Record<NivelRiesgo, number>;
}

/**
 * Estado de forma del grupo: media de los estados de forma individuales (últimos N registros de
 * cada jugador) y reparto del riesgo de lesión de los jugadores con datos.
 */
export function formaGrupo(params: {
  jugadores: readonly string[];
  pres: readonly Pre[];
  posts: readonly Post[];
  lesionados: ReadonlySet<string>;
  ahora: Date;
}): FormaGrupo {
  const individuales: EstadoForma[] = [];
  const riesgo: Record<NivelRiesgo, number> = { bajo: 0, moderado: 0, alto: 0 };
  for (const uid of new Set(params.jugadores)) {
    const pres = params.pres.filter((p) => p.jugador_uid === uid);
    const posts = params.posts.filter((p) => p.jugador_uid === uid);
    const forma = estadoForma(pres, posts);
    const lesion = params.lesionados.has(uid);
    if (forma.registros === 0 && !lesion) continue;
    individuales.push(forma);
    const a = analisisJugador({
      pres,
      posts,
      lesionActiva: lesion,
      asistencia30d: null,
      formulariosPendientes: 0,
      ahora: params.ahora,
    });
    riesgo[a.riesgo]++;
  }
  const medias = (f: (e: EstadoForma) => number | null) =>
    media(individuales.map(f).filter((v): v is number => v !== null));
  return {
    jugadores: individuales.length,
    registros: individuales.reduce((t, e) => t + e.registros, 0),
    calidad_sueno: medias((e) => e.calidad_sueno),
    fatiga: medias((e) => e.fatiga),
    rpe: medias((e) => e.rpe),
    riesgo,
  };
}
