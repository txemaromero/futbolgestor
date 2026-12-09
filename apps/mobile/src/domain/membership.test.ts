import { describe, expect, it } from 'vitest';

import {
  computeMembership,
  membershipChanged,
  type EquipoMembership,
  type MembershipInput,
} from './membership';

const equipo = (uid: string, o: Partial<EquipoMembership> = {}): EquipoMembership => ({
  uid,
  entrenadores_uids: [],
  ayudantes_uids: [],
  jugadores_uids: [],
  es_activo: true,
  ...o,
});

const persona = (o: Partial<MembershipInput['persona']> = {}): MembershipInput['persona'] => ({
  uid: 'p-1',
  roles: ['jugador'],
  estado: 'activo',
  bloqueado: false,
  tutelados_uids: [],
  ...o,
});

describe('computeMembership', () => {
  it('jugador: equipos donde figura en la plantilla', () => {
    const m = computeMembership({
      persona: persona(),
      equipos: [
        equipo('eq-2', { jugadores_uids: ['p-1'] }),
        equipo('eq-1', { jugadores_uids: ['p-9'] }),
      ],
    });
    expect(m).toEqual({
      persona_uid: 'p-1',
      roles: ['jugador'],
      estado: 'activo',
      equipos_entrenador: [],
      equipos_ayudante: [],
      equipos_jugador: ['eq-2'],
      jugadores_tutelados: [],
      equipos_familiar: [],
    });
  });

  it('entrenador: cuenta como entrenador principal y en la lista de entrenadores (sin duplicar)', () => {
    const m = computeMembership({
      persona: persona({ roles: ['entrenador'] }),
      equipos: [
        equipo('eq-b', { entrenador_principal_uid: 'p-1', entrenadores_uids: ['p-1'] }),
        equipo('eq-a', { entrenadores_uids: ['p-1'] }),
        equipo('eq-c', { ayudantes_uids: ['p-1'] }),
      ],
    });
    expect(m.equipos_entrenador).toEqual(['eq-a', 'eq-b']);
    expect(m.equipos_ayudante).toEqual(['eq-c']);
  });

  it('familiar: tutelados y equipos de los tutelados', () => {
    const m = computeMembership({
      persona: persona({ roles: ['familiar'], tutelados_uids: ['p-hijo', 'p-hija', 'p-hijo'] }),
      equipos: [
        equipo('eq-1', { jugadores_uids: ['p-hijo'] }),
        equipo('eq-2', { jugadores_uids: ['p-hija', 'p-otro'] }),
        equipo('eq-3', { jugadores_uids: ['p-otro'] }),
      ],
    });
    expect(m.jugadores_tutelados).toEqual(['p-hija', 'p-hijo']);
    expect(m.equipos_familiar).toEqual(['eq-1', 'eq-2']);
  });

  it('sin rol familiar no hay tutelados aunque la persona los tenga', () => {
    const m = computeMembership({
      persona: persona({ tutelados_uids: ['p-x'] }),
      equipos: [equipo('eq-1', { jugadores_uids: ['p-x'] })],
    });
    expect(m.jugadores_tutelados).toEqual([]);
    expect(m.equipos_familiar).toEqual([]);
  });

  it('ignora equipos inactivos o eliminados', () => {
    const m = computeMembership({
      persona: persona(),
      equipos: [
        equipo('eq-1', { jugadores_uids: ['p-1'], es_activo: false }),
        equipo('eq-2', { jugadores_uids: ['p-1'], eliminado_en: new Date() }),
        equipo('eq-3', { jugadores_uids: ['p-1'] }),
      ],
    });
    expect(m.equipos_jugador).toEqual(['eq-3']);
  });

  it('multirol: conserva todos los roles sin duplicados', () => {
    const m = computeMembership({
      persona: persona({ roles: ['coordinador', 'entrenador', 'coordinador'] }),
      equipos: [],
    });
    expect(m.roles).toEqual(['coordinador', 'entrenador']);
  });

  it.each([
    [{ bloqueado: true }, null, 'bloqueado'],
    [{ estado: 'baja' as const }, 'activo', 'bloqueado'],
    [{}, 'pendiente', 'pendiente'],
    [{}, 'bloqueado', 'activo'],
    [{ estado: 'inactivo' as const }, null, 'activo'],
  ])('estado: persona %o, actual %s → %s', (p, actual, esperado) => {
    const m = computeMembership({
      persona: persona(p),
      equipos: [],
      estadoActual: actual as MembershipInput['estadoActual'],
    });
    expect(m.estado).toBe(esperado);
  });
});

describe('membershipChanged', () => {
  const base = computeMembership({
    persona: persona(),
    equipos: [equipo('eq-1', { jugadores_uids: ['p-1'] })],
  });

  it('sin miembro previo siempre hay cambios', () => {
    expect(membershipChanged(null, base)).toBe(true);
  });

  it('detecta cambios y su ausencia', () => {
    expect(membershipChanged({ ...base }, base)).toBe(false);
    expect(membershipChanged({ ...base, equipos_jugador: [] }, base)).toBe(true);
    expect(membershipChanged({ ...base, estado: 'bloqueado' }, base)).toBe(true);
  });
});
