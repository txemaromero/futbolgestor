import type { Miembro, Rol } from '../models';
import { AppError } from './errors';

/**
 * Comprobaciones de permisos en cliente (§5): primera línea de defensa, alineada con
 * `firestore.rules` (segunda línea). Fallan pronto con un error tipado e i18n.
 */
export type MemberContext = Pick<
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

type MaybeMember = MemberContext | null | undefined;

export function isActive(m: MaybeMember): m is MemberContext {
  return m?.estado === 'activo';
}

/** Predicado interno: activo y con el rol (estrecha el tipo en cadenas `&&`). */
function activeWith(m: MaybeMember, rol: Rol): m is MemberContext {
  return isActive(m) && m.roles.includes(rol);
}

export function hasRole(m: MaybeMember, rol: Rol): boolean {
  return activeWith(m, rol);
}

export function isCoordinator(m: MaybeMember): boolean {
  return activeWith(m, 'coordinador');
}

export function isCoachOf(m: MaybeMember, equipoUid: string): boolean {
  return activeWith(m, 'entrenador') && m.equipos_entrenador.includes(equipoUid);
}

export function isAssistantOf(m: MaybeMember, equipoUid: string): boolean {
  return activeWith(m, 'ayudante') && m.equipos_ayudante.includes(equipoUid);
}

export function isStaffOf(m: MaybeMember, equipoUid: string): boolean {
  return isCoachOf(m, equipoUid) || isAssistantOf(m, equipoUid);
}

export function canReadTeam(m: MaybeMember, equipoUid: string): boolean {
  return (
    isCoordinator(m) ||
    isStaffOf(m, equipoUid) ||
    (activeWith(m, 'jugador') && m.equipos_jugador.includes(equipoUid)) ||
    (activeWith(m, 'familiar') && m.equipos_familiar.includes(equipoUid))
  );
}

export function isPlayerOrFamilyOf(m: MaybeMember, jugadorUid: string): boolean {
  return (
    (activeWith(m, 'jugador') && m.persona_uid === jugadorUid) ||
    (activeWith(m, 'familiar') && m.jugadores_tutelados.includes(jugadorUid))
  );
}

/**
 * Exige un miembro activo con alguno de los roles. Sin miembro activo → `permission-denied`;
 * activo pero sin el rol → `role-required`.
 */
export function ensureRole(m: MaybeMember, ...roles: [Rol, ...Rol[]]): asserts m is MemberContext {
  if (!isActive(m)) {
    throw new AppError('permission-denied', 'errors.permissionDenied');
  }
  if (!roles.some((rol) => m.roles.includes(rol))) {
    throw new AppError('role-required', 'errors.roleRequired');
  }
}

/** Operaciones privilegiadas del coordinador (estructura, personas, miembros…). */
export function ensureCoordinatorPermission(m: MaybeMember): asserts m is MemberContext {
  ensureRole(m, 'coordinador');
}
