import type { EstadisticasJugador, Partido, Sancion } from '../../models';
import type { DatosEstadisticas } from './estadisticas';
import {
  amarillasComputables,
  idSancion,
  sancionesDelPartido,
  type ConfigSanciones,
  type NuevaSancion,
} from './sanciones';

/**
 * Anular una incidencia con el acta cerrada (coordinador, BL-16, ADR-0079): qué cambia en las
 * estadísticas del partido y en las sanciones del equipo.
 *
 * Las sanciones de un jugador dependen de todas las actas del equipo en la temporada, en el
 * orden en que se cerraron (ADR-0052): sus tarjetas en cada una (rojas y ciclo de amarillas)
 * y si jugó (descuentos). Se reproducen dos veces, con el acta como estaba y como queda, y la
 * diferencia se aplica a lo guardado: así se respetan los ajustes hechos a mano.
 */

const CAMPOS = ['minutos', 'goles', 'goles_propia', 'asistencias', 'amarillas', 'rojas'] as const;

export type CambiosFila = Partial<Pick<DatosEstadisticas, (typeof CAMPOS)[number]>>;

export interface CambioEstadisticas {
  jugador_uid: string;
  cambios: CambiosFila;
}

/** Las filas guardadas que cambian al recalcular, solo con los campos que cambian. */
export function cambiosEstadisticas(
  guardadas: readonly DatosEstadisticas[],
  recalculadas: readonly DatosEstadisticas[],
): CambioEstadisticas[] {
  const nuevas = new Map(recalculadas.map((r) => [r.jugador_uid, r]));
  return guardadas.flatMap((g) => {
    const n = nuevas.get(g.jugador_uid);
    if (!n) return [];
    const cambios: CambiosFila = {};
    for (const c of CAMPOS) if (n[c] !== g[c]) cambios[c] = n[c];
    return Object.keys(cambios).length > 0 ? [{ jugador_uid: g.jugador_uid, cambios }] : [];
  });
}

/** Lo que un acta cerrada aporta a las sanciones de un jugador. */
export interface ActaJugador {
  partido_uid: string;
  amarillas: number;
  rojas: number;
  /** Pisó el campo: las sanciones vigentes no se le descuentan en ese partido. */
  jugo: boolean;
}

type Tarjetas = Pick<DatosEstadisticas, 'jugador_uid' | 'amarillas' | 'rojas'>;

/** Una por jugador del acta: los que tienen fila de estadísticas y los que jugaron. */
export function actasDelPartido(
  partidoUid: string,
  filas: readonly Tarjetas[],
  jugaron: ReadonlySet<string>,
): Map<string, ActaJugador> {
  const out = new Map<string, ActaJugador>();
  for (const f of filas) {
    out.set(f.jugador_uid, {
      partido_uid: partidoUid,
      amarillas: f.amarillas,
      rojas: f.rojas,
      jugo: jugaron.has(f.jugador_uid),
    });
  }
  for (const j of jugaron) {
    if (!out.has(j)) out.set(j, { partido_uid: partidoUid, amarillas: 0, rojas: 0, jugo: true });
  }
  return out;
}

/** Jugadores cuyas sanciones pueden cambiar: cambian sus tarjetas o deja de constar que jugó. */
export function jugadoresAfectados(
  antes: ReadonlyMap<string, ActaJugador>,
  despues: ReadonlyMap<string, ActaJugador>,
): string[] {
  const vacia = { amarillas: 0, rojas: 0, jugo: false };
  return [...new Set([...antes.keys(), ...despues.keys()])].filter((j) => {
    const a = antes.get(j) ?? vacia;
    const d = despues.get(j) ?? vacia;
    return a.amarillas !== d.amarillas || a.rojas !== d.rojas || a.jugo !== d.jugo;
  });
}

/**
 * Si pisó el campo según su fila de otro partido: sin fila, no; titular o con minutos, sí.
 * Un suplente sin minutos pudo entrar en el último minuto: `null` (hay que mirar los cambios).
 */
export function jugoSegunFila(
  fila: Pick<EstadisticasJugador, 'titular' | 'minutos'> | null,
): boolean | null {
  if (!fila) return false;
  if (fila.titular || fila.minutos > 0) return true;
  return null;
}

/** Actas cerradas en el orden en que se cerraron (el que siguieron las sanciones). */
export function ordenCierre<T extends Pick<Partido, 'uid' | 'acta_cerrada_en' | 'fecha_inicio'>>(
  partidos: readonly T[],
): T[] {
  const cuando = (p: T) => (p.acta_cerrada_en ?? p.fecha_inicio).getTime();
  return [...partidos].sort((a, b) => cuando(a) - cuando(b) || a.uid.localeCompare(b.uid));
}

export interface SancionCalculada extends NuevaSancion {
  uid: string;
  origen_partido_uid: string;
}

/**
 * Las sanciones de un jugador al cerrar, una tras otra, sus actas del equipo (ADR-0052): cada
 * acta descuenta un partido a las vigentes si no jugó y después genera las suyas.
 */
export function reproducirSanciones(
  jugadorUid: string,
  actas: readonly ActaJugador[],
  config: ConfigSanciones,
): Map<string, SancionCalculada> {
  const out = new Map<string, SancionCalculada>();
  let previas = 0;
  for (const a of actas) {
    if (!a.jugo) {
      for (const s of out.values()) {
        if (s.partidos_restantes > 0 && s.origen_partido_uid !== a.partido_uid) {
          s.partidos_restantes -= 1;
        }
      }
    }
    const tarjetas = { jugador_uid: jugadorUid, amarillas: a.amarillas, rojas: a.rojas };
    for (const n of sancionesDelPartido([tarjetas], new Map([[jugadorUid, previas]]), config)) {
      const uid = idSancion(a.partido_uid, jugadorUid, n.motivo);
      out.set(uid, { ...n, uid, origen_partido_uid: a.partido_uid });
    }
    previas += amarillasComputables(a);
  }
  return out;
}

export type SancionGuardada = Pick<
  Sancion,
  'uid' | 'partidos_restantes' | 'origen_partido_uid' | 'creado_en' | 'eliminado_en'
>;

export type AjusteSancion =
  /** Ahora corresponde y no existía. */
  | { tipo: 'crear'; sancion: SancionCalculada }
  /** Ahora corresponde y estaba anulada por una corrección anterior. */
  | { tipo: 'restaurar'; uid: string; partidos_restantes: number }
  | { tipo: 'actualizar'; uid: string; partidos_restantes: number }
  /** Ya no corresponde (borrado lógico), aunque se haya cumplido. */
  | { tipo: 'anular'; uid: string };

const MAX_PARTIDOS = 50;
const acotar = (n: number) => Math.min(MAX_PARTIDOS, Math.max(0, n));

/**
 * Lo que hay que cambiar en las sanciones guardadas de un jugador (las del equipo, también las
 * anuladas) para pasar de sus actas como estaban (`antes`) a como quedan (`despues`).
 * - Las de las actas: guardada + (como queda − como estaba). Una que nace se crea ya con los
 *   descuentos de los partidos que no jugó después; si ya estaría cumplida, no se crea.
 * - Las demás (a mano): si ya no consta que jugó el partido corregido, el descuento que no se
 *   le hizo entonces, si se creó antes del cierre y sigue vigente.
 */
export function ajustarSanciones(params: {
  jugadorUid: string;
  antes: readonly ActaJugador[];
  despues: readonly ActaJugador[];
  guardadas: readonly SancionGuardada[];
  config: ConfigSanciones;
  partido: Pick<Partido, 'uid' | 'acta_cerrada_en'>;
}): AjusteSancion[] {
  const { jugadorUid, guardadas, config, partido } = params;
  const viejas = reproducirSanciones(jugadorUid, params.antes, config);
  const nuevas = reproducirSanciones(jugadorUid, params.despues, config);
  const porUid = new Map(guardadas.map((g) => [g.uid, g]));
  const out: AjusteSancion[] = [];

  for (const uid of new Set([...viejas.keys(), ...nuevas.keys()])) {
    const o = viejas.get(uid);
    const n = nuevas.get(uid);
    const g = porUid.get(uid);
    const viva = g !== undefined && g.eliminado_en === null;
    if (n && !o) {
      if (!g && n.partidos_restantes > 0) out.push({ tipo: 'crear', sancion: n });
      else if (g && !viva && n.partidos_restantes > 0) {
        out.push({ tipo: 'restaurar', uid, partidos_restantes: n.partidos_restantes });
      }
    } else if (o && !n) {
      if (viva) out.push({ tipo: 'anular', uid });
    } else if (o && n && viva) {
      const restantes = acotar(g.partidos_restantes + n.partidos_restantes - o.partidos_restantes);
      if (restantes !== g.partidos_restantes) {
        out.push({ tipo: 'actualizar', uid, partidos_restantes: restantes });
      }
    }
  }

  const jugo = (actas: readonly ActaJugador[]) =>
    actas.find((a) => a.partido_uid === partido.uid)?.jugo ?? false;
  const cierre = partido.acta_cerrada_en?.getTime() ?? null;
  if (jugo(params.antes) && !jugo(params.despues) && cierre !== null) {
    for (const g of guardadas) {
      if (
        g.eliminado_en === null &&
        !viejas.has(g.uid) &&
        !nuevas.has(g.uid) &&
        g.origen_partido_uid !== partido.uid &&
        g.partidos_restantes > 0 &&
        g.creado_en !== null &&
        g.creado_en.getTime() < cierre
      ) {
        out.push({ tipo: 'actualizar', uid: g.uid, partidos_restantes: g.partidos_restantes - 1 });
      }
    }
  }
  return out;
}
