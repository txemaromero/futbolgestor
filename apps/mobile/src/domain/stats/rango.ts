import { thresholds } from '../config/thresholds';
import { inicioDelDia, sumarDias } from '../intervalos';

/**
 * Filtro de rango de las estadísticas (§8.8): la temporada (desde su inicio), el último
 * trimestre (90 días) o el último mes (30 días), siempre hasta `hoy`.
 */
export type RangoEstadisticas = 'temporada' | 'trimestre' | 'mes';

export const RANGOS_ESTADISTICAS: readonly RangoEstadisticas[] = ['temporada', 'trimestre', 'mes'];

/** Inicio del rango. Sin temporada, «temporada» equivale a un año hacia atrás. */
export function inicioRango(
  rango: RangoEstadisticas,
  hoy: Date,
  temporada: { fecha_inicio: Date } | null,
): Date {
  if (rango === 'mes') return sumarDias(hoy, -thresholds.estadisticas.diasMes);
  if (rango === 'trimestre') return sumarDias(hoy, -thresholds.estadisticas.diasTrimestre);
  return temporada ? temporada.fecha_inicio : sumarDias(hoy, -365);
}

/**
 * Fecha desde la que hay que cargar datos para un rango: el inicio del rango o, si es
 * posterior, el que necesitan las gráficas y alertas de ventana fija (asistencia mensual del
 * último trimestre, alerta de 30 días y carga crónica de 28 días).
 */
export function inicioCarga(
  rango: RangoEstadisticas,
  hoy: Date,
  temporada: { fecha_inicio: Date } | null,
): Date {
  const inicio = inicioRango(rango, hoy, temporada);
  const meses = thresholds.estadisticas.mesesAsistencia;
  const inicioGrafica = new Date(hoy.getFullYear(), hoy.getMonth() - (meses - 1), 1);
  const minimos = [
    inicioGrafica,
    sumarDias(hoy, -thresholds.asistencia.ventanaDias),
    sumarDias(hoy, -thresholds.carga.diasCronica),
  ];
  return new Date(Math.min(inicio.getTime(), ...minimos.map((d) => d.getTime())));
}

/**
 * Fecha de referencia de las estadísticas: hoy o, si la temporada activa ya terminó, el final
 * de su último día (los rangos y el análisis se calculan «a fin de temporada», ADR-0057).
 * `fecha_fin` se guarda a mediodía, así que se toma el final de ese día para no dejar fuera
 * los eventos de la tarde.
 */
export function fechaReferencia(
  hoy: Date,
  temporada: { fecha_fin: Date } | null,
): { fecha: Date; finTemporada: boolean } {
  if (temporada) {
    const fin = new Date(sumarDias(inicioDelDia(temporada.fecha_fin), 1).getTime() - 1);
    if (fin.getTime() < hoy.getTime()) return { fecha: fin, finTemporada: true };
  }
  return { fecha: hoy, finTemporada: false };
}

/** `fecha` en `[desde, hasta]`. */
export function enRango(fecha: Date, desde: Date, hasta: Date): boolean {
  return fecha.getTime() >= desde.getTime() && fecha.getTime() <= hasta.getTime();
}
