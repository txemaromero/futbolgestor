import { describe, expect, it } from 'vitest';

import {
  alternarStaff,
  cambiosStaff,
  fijarPrincipal,
  hayCambiosStaff,
  MAX_STAFF_POR_LISTA,
  solapamientosStaff,
  staffDeEquipo,
  validarStaff,
  type EventoDeEquipo,
} from './staff';

const base = staffDeEquipo({
  entrenador_principal_uid: 'p-coach',
  entrenadores_uids: ['p-coach'],
  ayudantes_uids: ['p-asist'],
});

describe('staff del equipo', () => {
  it('alterna entrenadores y ayudantes sin repetir a la persona en ambas listas', () => {
    const conAyudante = alternarStaff(base, 'ayudante', 'p-coach');
    expect(conAyudante).toEqual({
      entrenador_principal_uid: null,
      entrenadores_uids: [],
      ayudantes_uids: ['p-asist', 'p-coach'],
    });
    const conEntrenador = alternarStaff(base, 'entrenador', 'p-asist');
    expect(conEntrenador.ayudantes_uids).toEqual([]);
    expect(conEntrenador.entrenadores_uids).toEqual(['p-coach', 'p-asist']);
    expect(alternarStaff(base, 'entrenador', 'p-coach').entrenador_principal_uid).toBeNull();
    expect(alternarStaff(base, 'ayudante', 'p-asist').ayudantes_uids).toEqual([]);
  });

  it('el principal siempre es entrenador', () => {
    const s = fijarPrincipal(base, 'p-asist');
    expect(s).toEqual({
      entrenador_principal_uid: 'p-asist',
      entrenadores_uids: ['p-coach', 'p-asist'],
      ayudantes_uids: [],
    });
    expect(fijarPrincipal(s, 'p-asist').entrenadores_uids).toEqual(['p-coach', 'p-asist']);
    expect(fijarPrincipal(base, null).entrenador_principal_uid).toBeNull();
  });

  it('valida el máximo por lista', () => {
    const muchos = Array.from({ length: MAX_STAFF_POR_LISTA + 1 }, (_, i) => `p-${i}`);
    expect(validarStaff(base)).toBeNull();
    expect(validarStaff({ ...base, entrenadores_uids: muchos })).toBe('demasiados_entrenadores');
    expect(validarStaff({ ...base, ayudantes_uids: muchos })).toBe('demasiados_ayudantes');
  });

  it('calcula a quién hay que recalcular la membresía', () => {
    const nuevo = alternarStaff(alternarStaff(base, 'entrenador', 'p-asist'), 'ayudante', 'p-new');
    expect(cambiosStaff(base, nuevo)).toEqual({
      anadidos: ['p-new'],
      quitados: [],
      afectados: ['p-asist', 'p-new'],
    });
    expect(hayCambiosStaff(base, base)).toBe(false);
    expect(cambiosStaff(base, fijarPrincipal(base, null)).afectados).toEqual(['p-coach']);
    expect(cambiosStaff(base, alternarStaff(base, 'ayudante', 'p-asist')).quitados).toEqual([
      'p-asist',
    ]);
  });
});

describe('solapamientos del staff (aviso no bloqueante)', () => {
  const ev = (uid: string, equipo: string, h1: number, h2: number): EventoDeEquipo => ({
    uid,
    equipo_uid: equipo,
    titulo: uid,
    inicio: new Date(2025, 8, 1, h1),
    fin: new Date(2025, 8, 1, h2),
  });
  const equipos = [
    {
      uid: 'eq-1',
      entrenador_principal_uid: 'p-coach',
      entrenadores_uids: ['p-coach'],
      ayudantes_uids: [],
    },
    { uid: 'eq-2', entrenadores_uids: [], ayudantes_uids: ['p-coach'] },
    { uid: 'eq-3', entrenadores_uids: ['p-otro'], ayudantes_uids: [] },
  ];

  it('lista los eventos solapados de otros equipos del mismo miembro del staff', () => {
    const eventos = [
      ev('e1', 'eq-1', 18, 20),
      ev('e2', 'eq-2', 19, 21),
      ev('e3', 'eq-2', 20, 22), // empieza justo al acabar e1: no se solapa
      ev('e4', 'eq-3', 18, 20), // otro staff
    ];
    const res = solapamientosStaff({ equipoUid: 'eq-1', staff: base, equipos, eventos });
    expect(res.map((s) => [s.persona_uid, s.evento.uid, s.otro.uid])).toEqual([
      ['p-coach', 'e1', 'e2'],
    ]);
  });
});
