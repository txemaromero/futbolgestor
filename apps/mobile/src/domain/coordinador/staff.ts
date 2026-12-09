import type { Equipo } from '../../models';
import { solapan, type Intervalo } from '../intervalos';

/**
 * Staff de un equipo (§8.2 «Asignar staff»): entrenador principal, entrenadores y ayudantes,
 * con la misma mecánica de cambios pendientes que la plantilla. Los solapamientos de eventos
 * entre equipos de un mismo miembro del staff generan un aviso no bloqueante.
 */
export type RolStaff = 'entrenador' | 'ayudante';

export interface EstadoStaff {
  entrenador_principal_uid: string | null;
  entrenadores_uids: string[];
  ayudantes_uids: string[];
}

/** Máximos por lista (los mismos que validan las reglas). */
export const MAX_STAFF_POR_LISTA = 10;

export function staffDeEquipo(
  equipo: Pick<Equipo, 'entrenador_principal_uid' | 'entrenadores_uids' | 'ayudantes_uids'>,
): EstadoStaff {
  return {
    entrenador_principal_uid: equipo.entrenador_principal_uid ?? null,
    entrenadores_uids: [...equipo.entrenadores_uids],
    ayudantes_uids: [...equipo.ayudantes_uids],
  };
}

/** Añade o quita a la persona de la lista del rol. Una persona no está en ambas listas. */
export function alternarStaff(estado: EstadoStaff, rol: RolStaff, personaUid: string): EstadoStaff {
  const lista = rol === 'entrenador' ? estado.entrenadores_uids : estado.ayudantes_uids;
  const estaba = lista.includes(personaUid);
  const sin = (l: readonly string[]) => l.filter((u) => u !== personaUid);
  if (estaba) {
    return rol === 'entrenador'
      ? {
          ...estado,
          entrenadores_uids: sin(estado.entrenadores_uids),
          entrenador_principal_uid:
            estado.entrenador_principal_uid === personaUid ? null : estado.entrenador_principal_uid,
        }
      : { ...estado, ayudantes_uids: sin(estado.ayudantes_uids) };
  }
  return rol === 'entrenador'
    ? {
        ...estado,
        entrenadores_uids: [...estado.entrenadores_uids, personaUid],
        ayudantes_uids: sin(estado.ayudantes_uids),
      }
    : {
        ...estado,
        ayudantes_uids: [...estado.ayudantes_uids, personaUid],
        entrenadores_uids: sin(estado.entrenadores_uids),
        entrenador_principal_uid:
          estado.entrenador_principal_uid === personaUid ? null : estado.entrenador_principal_uid,
      };
}

/** El principal siempre figura también entre los entrenadores. */
export function fijarPrincipal(estado: EstadoStaff, personaUid: string | null): EstadoStaff {
  if (!personaUid) return { ...estado, entrenador_principal_uid: null };
  return {
    entrenador_principal_uid: personaUid,
    entrenadores_uids: estado.entrenadores_uids.includes(personaUid)
      ? estado.entrenadores_uids
      : [...estado.entrenadores_uids, personaUid],
    ayudantes_uids: estado.ayudantes_uids.filter((u) => u !== personaUid),
  };
}

export type ErrorStaff = 'demasiados_entrenadores' | 'demasiados_ayudantes';

export function validarStaff(estado: EstadoStaff): ErrorStaff | null {
  if (estado.entrenadores_uids.length > MAX_STAFF_POR_LISTA) return 'demasiados_entrenadores';
  if (estado.ayudantes_uids.length > MAX_STAFF_POR_LISTA) return 'demasiados_ayudantes';
  return null;
}

function miembrosStaff(estado: EstadoStaff): Set<string> {
  return new Set(
    [estado.entrenador_principal_uid, ...estado.entrenadores_uids, ...estado.ayudantes_uids].filter(
      (u): u is string => Boolean(u),
    ),
  );
}

/** Personas cuyo rol en el equipo cambia (hay que recalcular su `miembros`). */
export function cambiosStaff(
  original: EstadoStaff,
  actual: EstadoStaff,
): {
  anadidos: string[];
  quitados: string[];
  afectados: string[];
} {
  const antes = miembrosStaff(original);
  const despues = miembrosStaff(actual);
  const anadidos = [...despues].filter((u) => !antes.has(u));
  const quitados = [...antes].filter((u) => !despues.has(u));
  const rolCambiado = [...despues].filter(
    (u) =>
      antes.has(u) &&
      (original.entrenadores_uids.includes(u) !== actual.entrenadores_uids.includes(u) ||
        original.ayudantes_uids.includes(u) !== actual.ayudantes_uids.includes(u) ||
        (original.entrenador_principal_uid === u) !== (actual.entrenador_principal_uid === u)),
  );
  return { anadidos, quitados, afectados: [...anadidos, ...quitados, ...rolCambiado].sort() };
}

export function hayCambiosStaff(original: EstadoStaff, actual: EstadoStaff): boolean {
  return cambiosStaff(original, actual).afectados.length > 0;
}

// ---------------------------------------------------------------------------------------
// Solapamientos (aviso no bloqueante)
// ---------------------------------------------------------------------------------------

export interface EventoDeEquipo extends Intervalo {
  uid: string;
  equipo_uid: string;
  titulo: string;
}

export interface SolapamientoStaff {
  persona_uid: string;
  evento: EventoDeEquipo;
  /** Evento de otro equipo del que la persona también es staff. */
  otro: EventoDeEquipo;
}

/**
 * Para cada persona del staff, los eventos del equipo que se solapan con eventos de otros
 * equipos donde también es staff (`[inicio, fin)`).
 */
export function solapamientosStaff(params: {
  equipoUid: string;
  staff: EstadoStaff;
  /** Equipos de la temporada con su staff (para saber dónde más está cada persona). */
  equipos: readonly Pick<
    Equipo,
    'uid' | 'entrenador_principal_uid' | 'entrenadores_uids' | 'ayudantes_uids'
  >[];
  eventos: readonly EventoDeEquipo[];
}): SolapamientoStaff[] {
  const { equipoUid, staff, equipos, eventos } = params;
  const propios = eventos.filter((e) => e.equipo_uid === equipoUid);
  const resultado: SolapamientoStaff[] = [];
  for (const persona of [...miembrosStaff(staff)].sort()) {
    const otrosEquipos = new Set(
      equipos
        .filter(
          (e) =>
            e.uid !== equipoUid &&
            (e.entrenador_principal_uid === persona ||
              e.entrenadores_uids.includes(persona) ||
              e.ayudantes_uids.includes(persona)),
        )
        .map((e) => e.uid),
    );
    const ajenos = eventos.filter((e) => otrosEquipos.has(e.equipo_uid));
    for (const evento of propios) {
      for (const otro of ajenos) {
        if (solapan(evento, otro)) resultado.push({ persona_uid: persona, evento, otro });
      }
    }
  }
  return resultado;
}
