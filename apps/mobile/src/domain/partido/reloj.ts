import type { Partido, RelojPartido } from '../../models';

/**
 * Reloj oficial del partido (§9.3):
 * `minuto = floor((ahora − parte_iniciada_en − segundos_pausados) / 60) + 1
 *           + minutos_por_parte × (parte_actual − 1)`.
 * Pasado el límite de la parte se muestra `límite'+exceso'` (p. ej. `30'+5'`). `ahora` es la
 * hora del servidor (la hora del dispositivo corregida con el desfase medido).
 */
export interface MinutoPartido {
  /** Minuto reglamentario (sin pasar del límite de la parte). */
  minuto: number;
  /** Minutos de añadido. */
  anadido: number;
  parte: number;
}

/** Segundos jugados en la parte actual, sin las pausas. Pausado, el reloj se detiene. */
export function segundosDeParte(reloj: RelojPartido, ahora: Date): number {
  const inicio = reloj.parte_iniciada_en;
  if (!inicio) return 0;
  const fin = reloj.pausado_desde ?? ahora;
  return Math.max(0, (fin.getTime() - inicio.getTime()) / 1000 - reloj.segundos_pausados);
}

/** Minuto actual del partido, o `null` si aún no ha empezado. */
export function minutoPartido(
  p: Pick<Partido, 'parte_actual' | 'configuracion' | 'reloj'>,
  ahora: Date,
): MinutoPartido | null {
  if (p.parte_actual < 1) return null;
  const porParte = p.configuracion.minutos_por_parte;
  const bruto =
    Math.floor(segundosDeParte(p.reloj, ahora) / 60) + 1 + porParte * (p.parte_actual - 1);
  const limite = porParte * p.parte_actual;
  return {
    minuto: Math.min(bruto, limite),
    anadido: Math.max(0, bruto - limite),
    parte: p.parte_actual,
  };
}

/** `12'` o `30'+5'`. */
export function formatoMinuto(m: Pick<MinutoPartido, 'minuto' | 'anadido'>): string {
  return m.anadido > 0 ? `${m.minuto}'+${m.anadido}'` : `${m.minuto}'`;
}

/** Al reanudar tras una pausa: suma el tiempo pausado (en segundos enteros). */
export function segundosPausadosAlReanudar(reloj: RelojPartido, ahora: Date): number {
  const desde = reloj.pausado_desde;
  const pausa = desde ? Math.max(0, Math.round((ahora.getTime() - desde.getTime()) / 1000)) : 0;
  return reloj.segundos_pausados + pausa;
}

/** Añadido máximo que se puede anotar a mano al registrar o corregir una incidencia. */
export const MAX_ANADIDO = 30;

/** Minuto de inicio de una parte (0, 30, 60…): el de la incidencia `inicio_parte`. */
export function minutoInicioParte(parte: number, minutosPorParte: number): number {
  return minutosPorParte * (parte - 1);
}

/** Minuto final del partido (para los minutos jugados, sin añadido). */
export function minutosTotales(configuracion: Partido['configuracion']): number {
  return configuracion.partes * configuracion.minutos_por_parte;
}

/**
 * Corrige un minuto introducido a mano (minuto + añadido): no puede ser anterior al primer
 * minuto de la parte. Si pasa del límite, el exceso es añadido.
 */
export function normalizarMinuto(
  parte: number,
  minutoTotal: number,
  minutosPorParte: number,
): Pick<MinutoPartido, 'minuto' | 'anadido'> {
  const inicio = minutoInicioParte(parte, minutosPorParte);
  const limite = minutosPorParte * parte;
  const m = Math.max(inicio + 1, Math.round(minutoTotal));
  return { minuto: Math.min(m, limite), anadido: Math.max(0, m - limite) };
}
