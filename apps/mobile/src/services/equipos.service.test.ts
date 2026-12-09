import { addDoc, onSnapshot } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  nextTransaction,
  seeded,
  useStore,
  writesOf,
  type Store,
} from '../../test/utils/firestoreStore';
import { anadirJugador, estadoInicial, quitarJugador } from '../domain/coordinador/asignacion';
import { alternarStaff, staffDeEquipo } from '../domain/coordinador/staff';
import { AppError } from '../domain/errors';
import type { Equipo } from '../models';
import {
  actualizarEquipo,
  asignarJugadores,
  asignarStaff,
  crearEquipo,
  eliminarEquipo,
  subscribeEquipos,
} from './equipos.service';

const C = 'clubs/c';
const equipo1 = {
  temporada_uid: 't',
  categoria_uid: 'cat',
  nombre: 'Infantil A',
  entrenador_principal_uid: 'p-coach',
  entrenadores_uids: ['p-coach'],
  ayudantes_uids: [],
  jugadores_uids: ['p-1'],
  es_activo: true,
  ...seeded,
};
const miembro = (persona: string, extra: Record<string, unknown> = {}) => ({
  persona_uid: persona,
  roles: ['jugador'],
  estado: 'activo',
  equipos_entrenador: [],
  equipos_ayudante: [],
  equipos_jugador: [],
  jugadores_tutelados: [],
  equipos_familiar: [],
  ...seeded,
  ...extra,
});
const persona = (user: string | null, extra: Record<string, unknown> = {}) => ({
  user_uid: user,
  nombre: 'N',
  apellidos: 'A',
  roles: ['jugador'],
  estado: 'activo',
  bloqueado: false,
  familiares_uids: [],
  tutelados_uids: [],
  ...seeded,
  ...extra,
});

let store: Store;
beforeEach(() => {
  store = {
    [`${C}/equipos/eq-1`]: equipo1,
    [`${C}/equipos/eq-2`]: {
      ...equipo1,
      nombre: 'Infantil B',
      entrenador_principal_uid: undefined,
      entrenadores_uids: [],
      jugadores_uids: ['p-7'],
    },
    [`${C}/personas/p-1`]: persona('u-1', { equipo_uid: 'eq-1' }),
    [`${C}/personas/p-2`]: persona('u-2', { equipo_uid: null, familiares_uids: ['p-fam'] }),
    [`${C}/personas/p-3`]: persona(null),
    [`${C}/personas/p-fam`]: persona('u-fam', { roles: ['familiar'], tutelados_uids: ['p-2'] }),
    [`${C}/personas/p-coach`]: persona('u-coach', { roles: ['entrenador'] }),
    [`${C}/personas/p-asist`]: persona('u-asist', { roles: ['ayudante'] }),
    [`${C}/miembros/u-1`]: miembro('p-1', { equipos_jugador: ['eq-1'] }),
    [`${C}/miembros/u-2`]: miembro('p-2'),
    [`${C}/miembros/u-fam`]: miembro('p-fam', {
      roles: ['familiar'],
      jugadores_tutelados: ['p-2'],
    }),
    [`${C}/miembros/u-coach`]: miembro('p-coach', {
      roles: ['entrenador'],
      equipos_entrenador: ['eq-1'],
    }),
    [`${C}/miembros/u-asist`]: miembro('p-asist', { roles: ['ayudante'] }),
  };
  useStore(store);
});

const equipo = { uid: 'eq-1', temporada_uid: 't', nombre: 'Infantil A', jugadores_uids: ['p-1'] };
const ctxAlta = {
  limite: 25,
  categoria: { edad_min: 12, edad_max: 13, genero: 'femenino' as const },
  temporada: { fecha_inicio: new Date(2025, 6, 1) },
};
const jugador = (uid: string, anio: number) => ({
  persona_uid: uid,
  nombre: uid,
  fecha_nacimiento: new Date(anio, 0, 10),
  genero: 'masculino' as const,
  posicion: null,
  numero_camiseta: null,
  equipo_temporada_uid: null,
  equipo_anterior_uid: null,
});

function estadoConCambios() {
  let estado = estadoInicial(equipo);
  // Fuera de edad y de otro género (BL-08): las dos excepciones.
  estado = anadirJugador(estado, jugador('p-2', 2010), ctxAlta, { forzar: true }).estado;
  return quitarJugador(estado, 'p-1');
}

const base = { clubId: 'c', actorUid: 'u-coord', equipo, esTemporadaActiva: true };

describe('CU-06 asignarJugadores (transacción)', () => {
  it('guarda plantilla, persona.equipo_uid, miembros (con familiares) y auditoría', async () => {
    const tx = nextTransaction(store);
    const plan = await asignarJugadores({
      ...base,
      estado: estadoConCambios(),
      nombres: { 'p-1': 'Ana López', 'p-2': 'Luis Pérez' },
    });
    expect(plan).toMatchObject({
      anadidos: ['p-2'],
      quitados: ['p-1'],
      excepcionesEdad: ['p-2'],
      excepcionesGenero: ['p-2'],
    });
    const w = writesOf(tx);
    expect(w[`update:${C}/equipos/eq-1`]).toMatchObject({
      jugadores_uids: ['p-2'],
      actualizado_por: 'u-coord',
    });
    expect(w[`update:${C}/personas/p-2`]).toMatchObject({ equipo_uid: 'eq-1' });
    expect(w[`update:${C}/personas/p-1`]).toMatchObject({ equipo_uid: null });
    expect(w[`update:${C}/miembros/u-2`]).toMatchObject({ equipos_jugador: ['eq-1'] });
    expect(w[`update:${C}/miembros/u-1`]).toMatchObject({ equipos_jugador: [] });
    expect(w[`update:${C}/miembros/u-fam`]).toMatchObject({ equipos_familiar: ['eq-1'] });
    const auditoria = w[`set:${C}/auditoria[]`] as Record<string, unknown>[];
    expect(auditoria).toEqual([
      expect.objectContaining({
        accion: 'asignacion_jugadores',
        entidad_uid: 'eq-1',
        resumen: 'Infantil A: + Luis Pérez · − Ana López',
      }),
      expect.objectContaining({
        accion: 'excepcion_edad',
        entidad_uid: 'p-2',
        resumen: 'Infantil A: Luis Pérez',
      }),
      expect.objectContaining({
        accion: 'excepcion_genero',
        entidad: 'persona',
        entidad_uid: 'p-2',
        resumen: 'Infantil A: Luis Pérez',
      }),
    ]);
  });

  it('conflicto si otro coordinador asignó en paralelo al jugador a otro equipo', async () => {
    store[`${C}/equipos/eq-2`] = { ...store[`${C}/equipos/eq-2`], jugadores_uids: ['p-2'] };
    const tx = nextTransaction(store);
    await expect(
      asignarJugadores({ ...base, estado: estadoConCambios(), nombres: {} }),
    ).rejects.toMatchObject({
      code: 'conflict',
      messageKey: 'errors.conflict',
    });
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.set).not.toHaveBeenCalled();
  });

  it('conflicto si persona.equipo_uid ya apunta a otro equipo', async () => {
    store[`${C}/personas/p-2`] = { ...store[`${C}/personas/p-2`], equipo_uid: 'eq-9' };
    nextTransaction(store);
    await expect(
      asignarJugadores({ ...base, estado: estadoConCambios(), nombres: {} }),
    ).rejects.toBeInstanceOf(AppError);
  });

  it('conflicto si la plantilla cambió desde que se cargó', async () => {
    store[`${C}/equipos/eq-1`] = { ...equipo1, jugadores_uids: ['p-1', 'p-9'] };
    nextTransaction(store);
    await expect(
      asignarJugadores({ ...base, estado: estadoConCambios(), nombres: {} }),
    ).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('en una temporada no activa solo cambia el equipo y la auditoría', async () => {
    const tx = nextTransaction(store);
    await asignarJugadores({
      ...base,
      esTemporadaActiva: false,
      estado: estadoConCambios(),
      nombres: {},
    });
    const claves = Object.keys(writesOf(tx));
    expect(claves.filter((k) => k.includes('/miembros/') || k.includes('/personas/'))).toEqual([]);
    expect(claves).toContain(`update:${C}/equipos/eq-1`);
  });

  it('un equipo borrado es un conflicto', async () => {
    store[`${C}/equipos/eq-1`] = { ...equipo1, eliminado_en: new Date() };
    nextTransaction(store);
    await expect(
      asignarJugadores({ ...base, estado: estadoConCambios(), nombres: {} }),
    ).rejects.toMatchObject({
      code: 'conflict',
    });
  });
});

describe('asignarStaff', () => {
  const original = staffDeEquipo(equipo1 as unknown as Equipo);

  it('actualiza el staff y el miembro de quien entra', async () => {
    const tx = nextTransaction(store);
    await asignarStaff({
      ...base,
      original,
      actual: alternarStaff(original, 'ayudante', 'p-asist'),
      nombres: { 'p-asist': 'Marta' },
    });
    const w = writesOf(tx);
    expect(w[`update:${C}/equipos/eq-1`]).toMatchObject({
      entrenador_principal_uid: 'p-coach',
      ayudantes_uids: ['p-asist'],
    });
    expect(w[`update:${C}/miembros/u-asist`]).toMatchObject({ equipos_ayudante: ['eq-1'] });
    expect(w[`update:${C}/miembros/u-coach`]).toBeUndefined();
    expect(w[`set:${C}/auditoria`]).toMatchObject({
      accion: 'asignacion_staff',
      resumen: 'Infantil A: + Marta',
    });
  });

  it('quitar al principal guarda null y le retira el acceso', async () => {
    const tx = nextTransaction(store);
    await asignarStaff({
      ...base,
      original,
      actual: alternarStaff(original, 'entrenador', 'p-coach'),
      nombres: {},
    });
    const w = writesOf(tx);
    expect(w[`update:${C}/equipos/eq-1`]).toMatchObject({
      entrenador_principal_uid: null,
      entrenadores_uids: [],
    });
    expect(w[`update:${C}/miembros/u-coach`]).toMatchObject({ equipos_entrenador: [] });
  });

  it('conflicto si el staff cambió en paralelo', async () => {
    store[`${C}/equipos/eq-1`] = { ...equipo1, ayudantes_uids: ['p-otro'] };
    nextTransaction(store);
    await expect(
      asignarStaff({
        ...base,
        original,
        actual: alternarStaff(original, 'ayudante', 'p-asist'),
        nombres: {},
      }),
    ).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('alta, edición y baja de equipos', () => {
  it('crea el equipo vacío en la temporada', async () => {
    await crearEquipo(
      'c',
      't',
      { nombre: 'Cadete A', categoria_uid: 'cat-cad', es_activo: true },
      'u-coord',
    );
    expect(vi.mocked(addDoc).mock.calls[0]?.[1]).toMatchObject({
      nombre: 'Cadete A',
      temporada_uid: 't',
      jugadores_uids: [],
      entrenadores_uids: [],
      creado_por: 'u-coord',
    });
  });

  it('editar sin cambiar es_activo no toca membresías; vaciar opcionales guarda null', async () => {
    const tx = nextTransaction(store);
    await actualizarEquipo(base, { nombre: 'Infantil A1', categoria_uid: 'cat', es_activo: true });
    const w = writesOf(tx);
    expect(w[`update:${C}/equipos/eq-1`]).toMatchObject({
      nombre: 'Infantil A1',
      division_uid: null,
      sistema_juego_uid: null,
      max_jugadores: null,
    });
    expect(Object.keys(w).some((k) => k.includes('/miembros/'))).toBe(false);
  });

  it('desactivar el equipo libera a los jugadores y recalcula a todo su staff', async () => {
    const tx = nextTransaction(store);
    await actualizarEquipo(base, { nombre: 'Infantil A', categoria_uid: 'cat', es_activo: false });
    const w = writesOf(tx);
    expect(w[`update:${C}/personas/p-1`]).toMatchObject({ equipo_uid: null });
    expect(w[`update:${C}/miembros/u-1`]).toMatchObject({ equipos_jugador: [] });
    expect(w[`update:${C}/miembros/u-coach`]).toMatchObject({ equipos_entrenador: [] });
  });

  it('reactivarlo vuelve a asignar a sus jugadores', async () => {
    store[`${C}/equipos/eq-1`] = { ...equipo1, es_activo: false };
    store[`${C}/personas/p-1`] = { ...store[`${C}/personas/p-1`], equipo_uid: null };
    store[`${C}/miembros/u-1`] = miembro('p-1');
    const tx = nextTransaction(store);
    await actualizarEquipo(base, { nombre: 'Infantil A', categoria_uid: 'cat', es_activo: true });
    const w = writesOf(tx);
    expect(w[`update:${C}/personas/p-1`]).toMatchObject({ equipo_uid: 'eq-1' });
    expect(w[`update:${C}/miembros/u-1`]).toMatchObject({ equipos_jugador: ['eq-1'] });
  });

  it('la baja es lógica y deja libres a los jugadores', async () => {
    const tx = nextTransaction(store);
    await eliminarEquipo(base);
    const w = writesOf(tx);
    expect(w[`update:${C}/equipos/eq-1`]).toMatchObject({ eliminado_por: 'u-coord' });
    expect(w[`update:${C}/personas/p-1`]).toMatchObject({ equipo_uid: null });
    expect(w[`set:${C}/auditoria`]).toMatchObject({ accion: 'otro', resumen: 'Baja: Infantil A' });
  });

  it('se suscribe a los equipos de una temporada', () => {
    const onData = vi.fn();
    subscribeEquipos('c', 't', onData, vi.fn());
    const [, next] = vi.mocked(onSnapshot).mock.calls[0] as unknown as [
      unknown,
      (s: unknown) => void,
    ];
    next({ docs: [{ id: 'eq-1', data: () => equipo1 }] });
    expect(onData).toHaveBeenCalledWith([
      expect.objectContaining({ uid: 'eq-1', nombre: 'Infantil A' }),
    ]);
  });
});
