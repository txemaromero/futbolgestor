import { thresholds } from '../config/thresholds';
import { sumarDias, type Intervalo } from '../intervalos';

/**
 * Historial por tramos (BL-10, ADR-0081): en vez de leer de una vez las tres temporadas, se lee
 * hacia atrás desde el final del rango, en tramos de días consecutivos (sin huecos ni
 * solapes), hasta reunir unos cuantos eventos o llegar al principio. Los tramos empiezan
 * cortos y se duplican mientras salen pocos eventos, así que un club grande lee poco y un
 * jugador no necesita muchas cargas.
 */

export interface OpcionesTramos {
  minimoPorTramo: number;
  diasIniciales: number;
  diasMaximos: number;
}

/** El tramo de `dias` días que acaba en `hasta`, sin pasar de `desde`. */
export function tramoAnterior(desde: Date, hasta: Date, dias: number): Intervalo {
  const inicio = sumarDias(hasta, -dias);
  return { inicio: inicio.getTime() > desde.getTime() ? inicio : desde, fin: hasta };
}

export interface CargaPorTramos<L> {
  lotes: L[];
  /** Hasta dónde seguir en la próxima carga (fin del siguiente tramo); `null` si no queda nada. */
  siguiente: Date | null;
}

/**
 * Lee hacia atrás, desde `hasta`, los tramos que hagan falta para reunir al menos
 * `minimoPorTramo` eventos (`contar`) o llegar a `desde`.
 */
export async function cargarPorTramos<L>(
  cargar: (tramo: Intervalo) => Promise<L>,
  contar: (lote: L) => number,
  desde: Date,
  hasta: Date,
  opciones: OpcionesTramos = thresholds.historial,
): Promise<CargaPorTramos<L>> {
  const lotes: L[] = [];
  let total = 0;
  let fin = hasta;
  let dias = opciones.diasIniciales;
  while (fin.getTime() > desde.getTime()) {
    const tramo = tramoAnterior(desde, fin, dias);
    const lote = await cargar(tramo);
    lotes.push(lote);
    total += contar(lote);
    fin = tramo.inicio;
    if (total >= opciones.minimoPorTramo) break;
    dias = Math.min(dias * 2, opciones.diasMaximos);
  }
  return { lotes, siguiente: fin.getTime() > desde.getTime() ? fin : null };
}
