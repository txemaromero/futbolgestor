import type { EstadisticasJugador, Partido } from '../../models';
import { thresholds } from '../config/thresholds';

/**
 * Estadísticas competitivas (§8.8): las del jugador salen de sus `estadisticas_jugador` (actas
 * cerradas, §9.3) y las del equipo, de los marcadores de las actas cerradas y de las tarjetas
 * de esas mismas estadísticas.
 */

export type StatsJugador = Pick<
  EstadisticasJugador,
  | 'jugador_uid'
  | 'convocado'
  | 'titular'
  | 'minutos'
  | 'goles'
  | 'asistencias'
  | 'amarillas'
  | 'rojas'
>;

export interface CompetitivasJugador {
  convocado: number;
  titular: number;
  /** Partidos con algún minuto jugado. */
  jugados: number;
  minutos: number;
  goles: number;
  asistencias: number;
  amarillas: number;
  rojas: number;
}

export function competitivasJugador(stats: readonly StatsJugador[]): CompetitivasJugador {
  const suma = (f: (s: StatsJugador) => number) => stats.reduce((t, s) => t + f(s), 0);
  return {
    convocado: stats.filter((s) => s.convocado).length,
    titular: stats.filter((s) => s.titular).length,
    jugados: stats.filter((s) => s.minutos > 0).length,
    minutos: suma((s) => s.minutos),
    goles: suma((s) => s.goles),
    asistencias: suma((s) => s.asistencias),
    amarillas: suma((s) => s.amarillas),
    rojas: suma((s) => s.rojas),
  };
}

type PartidoActa = Pick<
  Partido,
  'uid' | 'fecha_inicio' | 'rival' | 'marcador' | 'acta_cerrada' | 'estado'
> & { eliminado_en?: Date | null };

/** Partidos con el acta cerrada (no eliminados), en orden cronológico. */
export function partidosCerrados<T extends PartidoActa>(partidos: readonly T[]): T[] {
  return partidos
    .filter((p) => p.acta_cerrada && !p.eliminado_en && p.estado !== 'cancelado')
    .sort((a, b) => a.fecha_inicio.getTime() - b.fecha_inicio.getTime());
}

export interface PuntoMinutos {
  partido_uid: string;
  rival: string;
  fecha: Date;
  minutos: number;
}

/**
 * Minutos del jugador en sus últimos N partidos convocado con el acta cerrada, del más
 * antiguo al más reciente (gráfica de línea).
 */
export function serieMinutos(
  partidos: readonly PartidoActa[],
  stats: ReadonlyMap<string, StatsJugador>,
  n: number = thresholds.estadisticas.partidosMinutos,
): PuntoMinutos[] {
  return partidosCerrados(partidos)
    .filter((p) => stats.get(p.uid)?.convocado)
    .slice(-n)
    .map((p) => ({
      partido_uid: p.uid,
      rival: p.rival,
      fecha: p.fecha_inicio,
      minutos: stats.get(p.uid)?.minutos ?? 0,
    }));
}

export type Resultado = 'ganado' | 'empatado' | 'perdido';

export function resultado(marcador: Partido['marcador']): Resultado {
  if (marcador.propio > marcador.rival) return 'ganado';
  if (marcador.propio < marcador.rival) return 'perdido';
  return 'empatado';
}

export interface CompetitivasEquipo {
  pj: number;
  g: number;
  e: number;
  p: number;
  gf: number;
  gc: number;
  /** Tarjetas amarillas (la segunda amarilla cuenta como amarilla y como roja, §9.3). */
  ta: number;
  tr: number;
}

/** PJ, G, E, P, GF, GC (actas cerradas) y TA, TR (sus estadísticas de jugador). */
export function competitivasEquipo(
  partidos: readonly PartidoActa[],
  stats: readonly Pick<StatsJugador, 'amarillas' | 'rojas'>[] = [],
): CompetitivasEquipo {
  const cerrados = partidosCerrados(partidos);
  const cuenta = (r: Resultado) => cerrados.filter((p) => resultado(p.marcador) === r).length;
  return {
    pj: cerrados.length,
    g: cuenta('ganado'),
    e: cuenta('empatado'),
    p: cuenta('perdido'),
    gf: cerrados.reduce((t, p) => t + p.marcador.propio, 0),
    gc: cerrados.reduce((t, p) => t + p.marcador.rival, 0),
    ta: stats.reduce((t, s) => t + s.amarillas, 0),
    tr: stats.reduce((t, s) => t + s.rojas, 0),
  };
}
