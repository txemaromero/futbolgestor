import type { Categoria, Equipo, Salud } from '../../models';
import { inicioDelDia } from '../intervalos';
import {
  extremosRanking,
  mediaAsistencia,
  rankingAsistencia,
  valorarAsistencia,
  type EventoAsistencia,
  type FilaRanking,
  type ValoracionAsistencia,
} from './asistencia';
import { competitivasEquipo, type CompetitivasEquipo } from './competitivas';

/**
 * Estadísticas de equipo y tabla del club (§8.8): asistencia media con su valoración, ranking
 * (mejores y peores), competitivas (PJ, G, E, P, GF, GC, TA, TR), lesiones activas y
 * formularios de bienestar completados.
 */

type PartidoEquipo = Parameters<typeof competitivasEquipo>[0][number] & { equipo_uid: string };

export interface AsistenciaEquipo {
  /** Entrenamientos con lista pasada en el rango. */
  entrenamientos: number;
  media: number | null;
  valoracion: ValoracionAsistencia | null;
  ranking: FilaRanking[];
  mejores: FilaRanking[];
  peores: FilaRanking[];
}

export function asistenciaEquipo(
  eventos: readonly EventoAsistencia[],
  jugadores: readonly string[],
): AsistenciaEquipo {
  const ranking = rankingAsistencia(eventos, jugadores);
  const media = mediaAsistencia(ranking);
  return {
    entrenamientos: eventos.filter((e) => e.tipo === 'entrenamiento').length,
    media,
    valoracion: media === null ? null : valorarAsistencia(media),
    ranking,
    ...extremosRanking(ranking),
  };
}

export type SaludLesion = Pick<
  Salud,
  'jugador_uid' | 'equipo_uid' | 'tipo' | 'estado' | 'fecha_inicio' | 'fecha_alta' | 'eliminado_en'
>;

/**
 * Lesión abierta en una fecha (BL-19, ADR-0078): empezó ese día o antes y aún no tenía el alta.
 * Con la fecha de hoy son las que no tienen el alta; con el final de una temporada pasada, las
 * que seguían abiertas aquel día, aunque se dieran de alta después.
 */
export function lesionActivaEn(s: SaludLesion, fecha: Date): boolean {
  if (s.eliminado_en || s.tipo !== 'lesion') return false;
  if (inicioDelDia(s.fecha_inicio).getTime() > fecha.getTime()) return false;
  if (s.estado !== 'alta') return true;
  return s.fecha_alta ? inicioDelDia(s.fecha_alta).getTime() > fecha.getTime() : false;
}

/** Jugadores con una lesión abierta en una fecha. */
export function lesionadosEn(salud: readonly SaludLesion[], fecha: Date): Set<string> {
  return new Set(salud.filter((s) => lesionActivaEn(s, fecha)).map((s) => s.jugador_uid));
}

/** Lesiones abiertas de un equipo en una fecha. */
export function lesionesActivas(
  salud: readonly SaludLesion[],
  equipoUid: string,
  fecha: Date,
): number {
  return salud.filter((s) => s.equipo_uid === equipoUid && lesionActivaEn(s, fecha)).length;
}

/** Formularios de bienestar esperados: pre y post de cada presente en eventos con lista pasada. */
export function formulariosEsperados(
  eventos: readonly Pick<EventoAsistencia, 'resumen'>[],
): number {
  return eventos.reduce(
    (total, e) => total + 2 * Object.values(e.resumen).filter((x) => x === 'presente').length,
    0,
  );
}

/**
 * Formularios completados (0–1): los enviados del periodo frente a los esperados (como mucho
 * 100 %). `null` si no se esperaba ninguno. Los enviados se cuentan en el servidor (ADR-0055).
 */
export function ratioCompletado(esperados: number, enviados: number): number | null {
  if (esperados <= 0) return null;
  return Math.min(1, enviados / esperados);
}

export interface FilaClub extends Pick<CompetitivasEquipo, 'pj' | 'g' | 'e' | 'p'> {
  equipo_uid: string;
  nombre: string;
  categoria_uid: string;
  categoria: string;
  asistencia: number | null;
  valoracion: ValoracionAsistencia | null;
  lesionesActivas: number;
  bienestar: number | null;
}

/** Una fila por equipo, ordenadas por categoría (su orden) y nombre. */
export function tablaClub(params: {
  equipos: readonly Pick<Equipo, 'uid' | 'nombre' | 'categoria_uid' | 'jugadores_uids'>[];
  categorias: readonly Pick<Categoria, 'uid' | 'nombre' | 'orden'>[];
  eventos: readonly EventoAsistencia[];
  partidos: readonly PartidoEquipo[];
  salud: readonly SaludLesion[];
  /** Formularios de bienestar enviados en el periodo, por equipo. */
  bienestarEnviados: ReadonlyMap<string, number>;
  /** Fecha de referencia: las lesiones se cuentan abiertas ese día. */
  fecha: Date;
}): FilaClub[] {
  const categoria = new Map(params.categorias.map((c) => [c.uid, c]));
  const orden = (uid: string) => categoria.get(uid)?.orden ?? Number.MAX_SAFE_INTEGER;
  return [...params.equipos]
    .sort(
      (a, b) => orden(a.categoria_uid) - orden(b.categoria_uid) || a.nombre.localeCompare(b.nombre),
    )
    .map((equipo) => {
      const eventos = params.eventos.filter((e) => e.equipo_uid === equipo.uid);
      const media = mediaAsistencia(rankingAsistencia(eventos, equipo.jugadores_uids));
      const { pj, g, e, p } = competitivasEquipo(
        params.partidos.filter((x) => x.equipo_uid === equipo.uid),
      );
      return {
        equipo_uid: equipo.uid,
        nombre: equipo.nombre,
        categoria_uid: equipo.categoria_uid,
        categoria: categoria.get(equipo.categoria_uid)?.nombre ?? '',
        asistencia: media,
        valoracion: media === null ? null : valorarAsistencia(media),
        pj,
        g,
        e,
        p,
        lesionesActivas: lesionesActivas(params.salud, equipo.uid, params.fecha),
        bienestar: ratioCompletado(
          formulariosEsperados(eventos),
          params.bienestarEnviados.get(equipo.uid) ?? 0,
        ),
      };
    });
}

/** Totales del club: medias de asistencia y bienestar de los equipos con datos y sumas. */
export function totalClub(
  filas: readonly FilaClub[],
): Omit<FilaClub, 'equipo_uid' | 'nombre' | 'categoria_uid' | 'categoria'> {
  const media = (valores: (number | null)[]) => {
    const v = valores.filter((x): x is number => x !== null);
    return v.length > 0 ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const suma = (f: (x: FilaClub) => number) => filas.reduce((t, x) => t + f(x), 0);
  const asistencia = media(filas.map((f) => f.asistencia));
  return {
    asistencia,
    valoracion: asistencia === null ? null : valorarAsistencia(asistencia),
    pj: suma((f) => f.pj),
    g: suma((f) => f.g),
    e: suma((f) => f.e),
    p: suma((f) => f.p),
    lesionesActivas: suma((f) => f.lesionesActivas),
    bienestar: media(filas.map((f) => f.bienestar)),
  };
}
