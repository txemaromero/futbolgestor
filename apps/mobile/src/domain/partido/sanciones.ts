import type { Club, Sancion } from '../../models';
import type { DatosEstadisticas } from './estadisticas';

/**
 * Sanciones al cerrar el acta (§8.7, ADR-0052):
 * - Roja directa → `partidos_sancion_roja` partidos; expulsión por doble amarilla → 1.
 * - Cada vez que las amarillas de la temporada en el equipo llegan a un múltiplo de
 *   `amarillas_para_sancion` → 1 partido. Las dos amarillas de una expulsión por doble
 *   amarilla no cuentan para el ciclo.
 * - Cada acta cerrada descuenta un partido a las sanciones vigentes del equipo de los
 *   jugadores que no jugaron (no a las que nacen en ese mismo partido).
 */
export type ConfigSanciones = Pick<
  Club['configuracion'],
  'amarillas_para_sancion' | 'partidos_sancion_roja'
>;

export interface NuevaSancion {
  jugador_uid: string;
  motivo: 'roja' | 'acumulacion_amarillas';
  partidos_restantes: number;
}

type Tarjetas = Pick<DatosEstadisticas, 'amarillas' | 'rojas'>;

/** Expulsión por doble amarilla: dos amarillas y la roja que generan. */
export function esDobleAmarilla(t: Tarjetas): boolean {
  return t.amarillas >= 2 && t.rojas >= 1;
}

/** Amarillas de un partido que cuentan para el ciclo de acumulación. */
export function amarillasComputables(t: Tarjetas): number {
  return esDobleAmarilla(t) ? 0 : t.amarillas;
}

export function sancionesDelPartido(
  estadisticas: readonly (Tarjetas & Pick<DatosEstadisticas, 'jugador_uid'>)[],
  /** Amarillas computables de la temporada en el equipo, antes de este partido. */
  previas: ReadonlyMap<string, number>,
  config: ConfigSanciones,
): NuevaSancion[] {
  const out: NuevaSancion[] = [];
  for (const e of estadisticas) {
    if (e.rojas >= 1) {
      out.push({
        jugador_uid: e.jugador_uid,
        motivo: 'roja',
        partidos_restantes: esDobleAmarilla(e) ? 1 : config.partidos_sancion_roja,
      });
    }
    const ciclo = config.amarillas_para_sancion;
    const antes = previas.get(e.jugador_uid) ?? 0;
    const despues = antes + amarillasComputables(e);
    if (ciclo > 0 && Math.floor(despues / ciclo) > Math.floor(antes / ciclo)) {
      out.push({
        jugador_uid: e.jugador_uid,
        motivo: 'acumulacion_amarillas',
        partidos_restantes: 1,
      });
    }
  }
  return out.filter((s) => s.partidos_restantes > 0);
}

/** ID determinista: cerrar el acta dos veces no duplica la sanción. */
export function idSancion(partidoUid: string, jugadorUid: string, motivo: string): string {
  return `${partidoUid}_${jugadorUid}_${motivo}`;
}

export function descuentosSanciones(
  vigentes: readonly Pick<
    Sancion,
    'uid' | 'jugador_uid' | 'partidos_restantes' | 'origen_partido_uid'
  >[],
  jugaron: ReadonlySet<string>,
  partidoUid: string,
): { uid: string; partidos_restantes: number }[] {
  return vigentes
    .filter(
      (s) =>
        s.partidos_restantes > 0 &&
        s.origen_partido_uid !== partidoUid &&
        !jugaron.has(s.jugador_uid),
    )
    .map((s) => ({ uid: s.uid, partidos_restantes: s.partidos_restantes - 1 }));
}
