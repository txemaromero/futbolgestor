import { describe, expect, it } from 'vitest';

import { AppError } from './errors';
import {
  canReadTeam,
  ensureCoordinatorPermission,
  ensureRole,
  hasRole,
  isAssistantOf,
  isCoachOf,
  isCoordinator,
  isPlayerOrFamilyOf,
  isStaffOf,
  type MemberContext,
} from './permissions';

const miembro = (o: Partial<MemberContext> = {}): MemberContext => ({
  persona_uid: 'p-1',
  roles: [],
  estado: 'activo',
  equipos_entrenador: [],
  equipos_ayudante: [],
  equipos_jugador: [],
  jugadores_tutelados: [],
  equipos_familiar: [],
  ...o,
});

describe('comprobaciones de rol y equipo (espejo de firestore.rules)', () => {
  const coach = miembro({ roles: ['entrenador'], equipos_entrenador: ['eq-1'] });
  const asist = miembro({ roles: ['ayudante'], equipos_ayudante: ['eq-1'] });
  const jug = miembro({ roles: ['jugador'], equipos_jugador: ['eq-1'] });
  const fam = miembro({
    persona_uid: 'p-fam',
    roles: ['familiar'],
    jugadores_tutelados: ['p-1'],
    equipos_familiar: ['eq-1'],
  });

  it('entrenador y ayudante solo de sus equipos', () => {
    expect(isCoachOf(coach, 'eq-1')).toBe(true);
    expect(isCoachOf(coach, 'eq-2')).toBe(false);
    expect(isAssistantOf(asist, 'eq-1')).toBe(true);
    expect(isStaffOf(asist, 'eq-1')).toBe(true);
    expect(isStaffOf(jug, 'eq-1')).toBe(false);
  });

  it('el equipo en la lista no basta sin el rol', () => {
    expect(isCoachOf(miembro({ equipos_entrenador: ['eq-1'] }), 'eq-1')).toBe(false);
  });

  it('lectura de equipo: coordinador, staff, jugadores y familias del equipo', () => {
    expect(canReadTeam(miembro({ roles: ['coordinador'] }), 'eq-9')).toBe(true);
    for (const m of [coach, asist, jug, fam]) expect(canReadTeam(m, 'eq-1')).toBe(true);
    for (const m of [coach, asist, jug, fam]) expect(canReadTeam(m, 'eq-2')).toBe(false);
  });

  it('jugador propio o tutelado', () => {
    expect(isPlayerOrFamilyOf(jug, 'p-1')).toBe(true);
    expect(isPlayerOrFamilyOf(fam, 'p-1')).toBe(true);
    expect(isPlayerOrFamilyOf(fam, 'p-2')).toBe(false);
  });

  it('un miembro bloqueado o inexistente no tiene ningún permiso', () => {
    const bloq = miembro({ roles: ['coordinador'], estado: 'bloqueado' });
    expect(isCoordinator(bloq)).toBe(false);
    expect(hasRole(null, 'jugador')).toBe(false);
    expect(canReadTeam(undefined, 'eq-1')).toBe(false);
  });
});

describe('ensureRole / ensureCoordinatorPermission', () => {
  it('no lanza si el miembro activo tiene alguno de los roles', () => {
    expect(() =>
      ensureRole(miembro({ roles: ['ayudante'] }), 'entrenador', 'ayudante'),
    ).not.toThrow();
    expect(() => ensureCoordinatorPermission(miembro({ roles: ['coordinador'] }))).not.toThrow();
  });

  it('sin el rol lanza role-required con su clave i18n', () => {
    try {
      ensureCoordinatorPermission(miembro({ roles: ['entrenador'] }));
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe('role-required');
      expect((error as AppError).messageKey).toBe('errors.roleRequired');
    }
  });

  it('sin miembro activo lanza permission-denied', () => {
    expect(() => ensureRole(null, 'jugador')).toThrow(AppError);
    expect(() =>
      ensureRole(miembro({ roles: ['jugador'], estado: 'pendiente' }), 'jugador'),
    ).toThrow('permission-denied');
  });
});
