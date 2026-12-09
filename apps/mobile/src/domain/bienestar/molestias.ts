import type { BienestarPre } from '../../models';
import { thresholds } from '../config/thresholds';
import { esCodigoZona, ZONAS, type CodigoZona } from '../salud/zonas';

/**
 * Molestias repetidas (BL-25, ADR-0088): la misma zona del cuerpo en varios formularios previos
 * de un jugador en pocos días, que a menudo anticipa una lesión. Solo cuentan las zonas de la
 * lista (BL-15): el texto libre de «Otra zona» no se puede comparar.
 */

export interface MolestiaRepetida {
  zona: CodigoZona;
  /** Formularios en los que aparece (cada formulario cuenta una vez). */
  veces: number;
}

export interface OpcionesMolestias {
  veces: number;
  dias: number;
}

const DIA_MS = 86_400_000;
const ORDEN_ZONA = new Map(ZONAS.map((z, i) => [z.codigo, i]));

/**
 * Zonas que se repiten en los formularios previos de `(ahora − dias, ahora]`, las más repetidas
 * primero (y, a igualdad, en el orden de la lista de zonas).
 */
export function molestiasRepetidas(
  pres: readonly Pick<BienestarPre, 'fecha' | 'molestias'>[],
  ahora: Date,
  opciones: OpcionesMolestias = thresholds.alertas.molestiasRepetidas,
): MolestiaRepetida[] {
  const desde = ahora.getTime() - opciones.dias * DIA_MS;
  const veces = new Map<CodigoZona, number>();
  for (const pre of pres) {
    const t = pre.fecha.getTime();
    if (t <= desde || t > ahora.getTime()) continue;
    const zonas = new Set((pre.molestias ?? []).map((m) => m.zona).filter(esCodigoZona));
    for (const z of zonas) veces.set(z, (veces.get(z) ?? 0) + 1);
  }
  return [...veces.entries()]
    .filter(([, n]) => n >= opciones.veces)
    .map(([zona, n]) => ({ zona, veces: n }))
    .sort(
      (a, b) => b.veces - a.veces || (ORDEN_ZONA.get(a.zona) ?? 0) - (ORDEN_ZONA.get(b.zona) ?? 0),
    );
}
