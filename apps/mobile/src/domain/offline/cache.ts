import { thresholds } from '../config/thresholds';
import { inicioDelDia, sumarDias } from '../intervalos';

/**
 * Qué se guarda para verlo sin conexión (§13, ADR-0064). Del calendario, solo los rangos que
 * tocan los ±30 días de hoy: lo que se consulta en el campo.
 */
export function rangoEnVentanaCalendario(
  desde: Date,
  hasta: Date,
  hoy: Date,
  dias: number = thresholds.offline.calendarioDias,
): boolean {
  const inicio = sumarDias(inicioDelDia(hoy), -dias);
  const fin = sumarDias(inicioDelDia(hoy), dias + 1);
  return desde.getTime() < fin.getTime() && hasta.getTime() > inicio.getTime();
}

/** Clave estable de una lista de IDs (sin importar el orden). */
export function claveLista(ids: readonly string[] | 'all'): string {
  return ids === 'all' ? '*' : [...new Set(ids)].sort().join(',');
}
