import { inicioDelDia, sumarDias, type Intervalo } from '../intervalos';

/**
 * Repetición semanal de entrenamientos (§8.3: «crea N eventos»). Se elige en qué días de la
 * semana se repite y hasta qué fecha; cada ocurrencia conserva la hora local de inicio y fin
 * (también al cambiar la hora oficial).
 */

/** Día de la semana empezando en lunes: 0 = lunes … 6 = domingo. */
export type DiaSemana = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const DIAS_SEMANA: readonly DiaSemana[] = [0, 1, 2, 3, 4, 5, 6];

export function diaSemana(fecha: Date): DiaSemana {
  return ((fecha.getDay() + 6) % 7) as DiaSemana;
}

export interface Repeticion {
  dias: readonly DiaSemana[];
  /** Último día (incluido) en el que puede haber una ocurrencia. */
  hasta: Date;
}

/** Máximo de eventos por serie: 2 escrituras por evento + auditoría < 500 por batch. */
export const MAX_OCURRENCIAS = 120;

export interface Ocurrencias {
  intervalos: Intervalo[];
  /** Se alcanzó `MAX_OCURRENCIAS` antes de llegar a `hasta`. */
  truncado: boolean;
}

/**
 * Ocurrencias de una serie. La primera es siempre la del formulario (aunque su día no esté
 * marcado); las demás caen en los días elegidos, desde el día siguiente hasta `hasta`.
 */
export function ocurrencias(primera: Intervalo, repeticion: Repeticion | null): Ocurrencias {
  const intervalos: Intervalo[] = [{ inicio: primera.inicio, fin: primera.fin }];
  if (!repeticion || repeticion.dias.length === 0) return { intervalos, truncado: false };
  const ultimo = inicioDelDia(repeticion.hasta).getTime();
  const dias = new Set(repeticion.dias);
  for (let offset = 1; ; offset++) {
    const inicio = sumarDias(primera.inicio, offset);
    if (inicioDelDia(inicio).getTime() > ultimo) return { intervalos, truncado: false };
    if (!dias.has(diaSemana(inicio))) continue;
    if (intervalos.length >= MAX_OCURRENCIAS) return { intervalos, truncado: true };
    intervalos.push({ inicio, fin: sumarDias(primera.fin, offset) });
  }
}
