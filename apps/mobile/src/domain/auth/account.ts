/**
 * Reglas para eliminar la cuenta (§8.1): se bloquea si el usuario es el único coordinador
 * activo de algún club.
 */
export interface ClubCoordination {
  clubId: string;
  clubNombre: string;
  /** El usuario es coordinador activo de este club. */
  esCoordinador: boolean;
  /** Coordinadores activos del club, incluido el usuario. */
  coordinadoresActivos: number;
}

/** Clubes en los que el usuario es el único coordinador activo. */
export function clubsWhereSoleCoordinator(clubs: readonly ClubCoordination[]): ClubCoordination[] {
  return clubs.filter((c) => c.esCoordinador && c.coordinadoresActivos <= 1);
}

export function canDeleteAccount(clubs: readonly ClubCoordination[]): boolean {
  return clubsWhereSoleCoordinator(clubs).length === 0;
}
