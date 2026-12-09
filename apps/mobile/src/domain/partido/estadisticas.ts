import type { ConfiguracionPartido, EntradaAlineacion, EstadisticasJugador } from '../../models';
import { cronologico, esExpulsion, vigentes, type IncidenciaPartido } from './incidencias';
import { minutosTotales } from './reloj';

/**
 * Estadísticas del acta (§9.3), calculadas al cerrarla:
 * - Minutos jugados: el titular desde 0 hasta su sustitución, expulsión o el final; el
 *   suplente desde que entra hasta que sale o termina el partido. Se usa el minuto
 *   reglamentario, sin el añadido (`minuto` ya lo excluye).
 * - Goles, goles en propia, asistencias y tarjetas de las incidencias no anuladas.
 */
export function minutosJugados(
  alineacion: readonly EntradaAlineacion[],
  incs: readonly IncidenciaPartido[],
  configuracion: ConfiguracionPartido,
): Map<string, number> {
  const total = minutosTotales(configuracion);
  const minutos = new Map<string, number>(alineacion.map((a) => [a.jugador_uid, 0]));
  const desde = new Map<string, number>(
    alineacion.filter((a) => a.es_titular).map((a) => [a.jugador_uid, 0]),
  );
  const expulsados = new Set<string>();
  const cerrar = (uid: string | undefined, m: number) => {
    if (!uid) return;
    const inicio = desde.get(uid);
    if (inicio === undefined) return;
    minutos.set(uid, (minutos.get(uid) ?? 0) + Math.max(0, m - inicio));
    desde.delete(uid);
  };

  for (const i of cronologico(vigentes(incs))) {
    if (i.equipo !== 'propio') continue;
    const m = Math.min(i.minuto, total);
    if (i.tipo === 'sustitucion') {
      cerrar(i.sale_uid, m);
      if (i.entra_uid && !expulsados.has(i.entra_uid) && !desde.has(i.entra_uid)) {
        desde.set(i.entra_uid, m);
      }
    } else if (esExpulsion(i.tipo) && i.jugador_uid) {
      cerrar(i.jugador_uid, m);
      expulsados.add(i.jugador_uid);
    }
  }
  for (const uid of [...desde.keys()]) cerrar(uid, total);
  return minutos;
}

/** Jugadores que pisaron el campo: los titulares y los que entraron. */
export function jugaron(
  alineacion: readonly EntradaAlineacion[],
  incs: readonly IncidenciaPartido[],
): Set<string> {
  const out = new Set(alineacion.filter((a) => a.es_titular).map((a) => a.jugador_uid));
  for (const i of vigentes(incs)) {
    if (i.equipo === 'propio' && i.tipo === 'sustitucion' && i.entra_uid) out.add(i.entra_uid);
  }
  return out;
}

export type DatosEstadisticas = Pick<
  EstadisticasJugador,
  | 'jugador_uid'
  | 'convocado'
  | 'titular'
  | 'minutos'
  | 'goles'
  | 'goles_propia'
  | 'asistencias'
  | 'amarillas'
  | 'rojas'
>;

/** Una fila por convocado y por jugador de la alineación (normalmente, los mismos). */
export function estadisticasPartido(params: {
  alineacion: readonly EntradaAlineacion[];
  incidencias: readonly IncidenciaPartido[];
  convocados: readonly string[];
  configuracion: ConfiguracionPartido;
}): DatosEstadisticas[] {
  const { alineacion, configuracion } = params;
  const propias = vigentes(params.incidencias).filter((i) => i.equipo === 'propio');
  const minutos = minutosJugados(alineacion, params.incidencias, configuracion);
  const convocados = new Set(params.convocados);
  const jugadores = [...new Set([...params.convocados, ...alineacion.map((a) => a.jugador_uid)])];
  const cuenta = (pred: (i: IncidenciaPartido) => boolean) => propias.filter(pred).length;

  return jugadores.map((uid) => {
    const amarillas = cuenta(
      (i) => i.jugador_uid === uid && (i.tipo === 'amarilla' || i.tipo === 'segunda_amarilla'),
    );
    const rojas = cuenta((i) => i.jugador_uid === uid && esExpulsion(i.tipo));
    return {
      jugador_uid: uid,
      convocado: convocados.has(uid),
      titular: alineacion.some((a) => a.jugador_uid === uid && a.es_titular),
      minutos: minutos.get(uid) ?? 0,
      goles: cuenta((i) => i.tipo === 'gol' && i.jugador_uid === uid),
      goles_propia: cuenta((i) => i.tipo === 'gol_propia' && i.jugador_uid === uid),
      asistencias: cuenta((i) => i.tipo === 'gol' && i.asistencia_uid === uid),
      amarillas: Math.min(2, amarillas),
      rojas: Math.min(1, rojas),
    };
  });
}
