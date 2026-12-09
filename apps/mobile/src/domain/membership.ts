import type { Equipo, EstadoMiembro, Miembro, Persona } from '../models';

/** Campos de `miembros/{authUid}` que se derivan de la persona y de los equipos (§7.1). */
export type MembershipFields = Pick<
  Miembro,
  | 'persona_uid'
  | 'roles'
  | 'estado'
  | 'equipos_entrenador'
  | 'equipos_ayudante'
  | 'equipos_jugador'
  | 'jugadores_tutelados'
  | 'equipos_familiar'
>;

export type EquipoMembership = Pick<
  Equipo,
  | 'uid'
  | 'entrenador_principal_uid'
  | 'entrenadores_uids'
  | 'ayudantes_uids'
  | 'jugadores_uids'
  | 'es_activo'
> & { eliminado_en?: Date | null };

export interface MembershipInput {
  persona: Pick<Persona, 'uid' | 'roles' | 'estado' | 'bloqueado' | 'tutelados_uids'>;
  /** Equipos de la temporada activa. */
  equipos: readonly EquipoMembership[];
  /** Estado actual del miembro, si ya existe. */
  estadoActual?: EstadoMiembro | null;
}

const sortedUnique = (values: Iterable<string>): string[] => [...new Set(values)].sort();

function estadoDe(input: MembershipInput): EstadoMiembro {
  const { persona, estadoActual } = input;
  if (persona.bloqueado || persona.estado === 'baja') return 'bloqueado';
  return estadoActual === 'pendiente' ? 'pendiente' : 'activo';
}

/**
 * Recalcula los campos de autorización de un miembro (función pura, §7.1 paso 4).
 *
 * - Solo cuentan los equipos activos y no eliminados de la temporada activa.
 * - El entrenador principal cuenta como entrenador del equipo.
 * - `jugadores_tutelados` y `equipos_familiar` solo se rellenan si la persona es familiar.
 * - Bloqueada o dada de baja → `bloqueado`; si el miembro estaba `pendiente`, se mantiene.
 * - Las listas salen ordenadas y sin duplicados (escrituras deterministas).
 */
export function computeMembership(input: MembershipInput): MembershipFields {
  const { persona } = input;
  const p = persona.uid;
  const equipos = input.equipos.filter((e) => e.es_activo && !e.eliminado_en);
  const esFamiliar = persona.roles.includes('familiar');
  const tutelados = esFamiliar ? sortedUnique(persona.tutelados_uids) : [];

  return {
    persona_uid: p,
    roles: [...new Set(persona.roles)],
    estado: estadoDe(input),
    equipos_entrenador: sortedUnique(
      equipos
        .filter((e) => e.entrenador_principal_uid === p || e.entrenadores_uids.includes(p))
        .map((e) => e.uid),
    ),
    equipos_ayudante: sortedUnique(
      equipos.filter((e) => e.ayudantes_uids.includes(p)).map((e) => e.uid),
    ),
    equipos_jugador: sortedUnique(
      equipos.filter((e) => e.jugadores_uids.includes(p)).map((e) => e.uid),
    ),
    jugadores_tutelados: tutelados,
    equipos_familiar: sortedUnique(
      equipos.filter((e) => e.jugadores_uids.some((j) => tutelados.includes(j))).map((e) => e.uid),
    ),
  };
}

/** `true` si los campos calculados difieren de los guardados (evita escrituras inútiles). */
export function membershipChanged(
  actual: MembershipFields | null | undefined,
  nuevo: MembershipFields,
): boolean {
  if (!actual) return true;
  const keys = Object.keys(nuevo) as (keyof MembershipFields)[];
  return keys.some((k) => JSON.stringify(actual[k]) !== JSON.stringify(nuevo[k]));
}
