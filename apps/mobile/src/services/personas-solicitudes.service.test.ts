import { getDoc, onSnapshot, updateDoc, writeBatch } from 'firebase/firestore';
import { uploadBytes } from 'firebase/storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { MockRef } from '../../test/mocks/firebase-firestore';
import { nextBatch, seeded, useStore, writesOf, type Store } from '../../test/utils/firestoreStore';
import { AppError } from '../domain/errors';
import type { Persona, Solicitud } from '../models';
import {
  actualizarFotoPersona,
  actualizarPersona,
  bloquearPersona,
  crearPersona,
  datosParaAsignar,
  getDatosPrivados,
  subscribePersonas,
  vincularFamiliar,
} from './personas.service';
import {
  aprobarSolicitud,
  rechazarSolicitud,
  subscribeSolicitudesPendientes,
} from './solicitudes.service';

const C = 'clubs/c';
const persona = (uid: string, extra: Partial<Persona> = {}): Persona => ({
  uid,
  user_uid: null,
  nombre: 'Ana',
  apellidos: 'García',
  roles: ['jugador'],
  estado: 'activo',
  bloqueado: false,
  familiares_uids: [],
  tutelados_uids: [],
  ...seeded,
  ...extra,
});
const miembro = (personaUid: string, extra: Record<string, unknown> = {}) => ({
  persona_uid: personaUid,
  roles: ['jugador'],
  estado: 'activo',
  equipos_entrenador: [],
  equipos_ayudante: [],
  equipos_jugador: ['eq-1'],
  jugadores_tutelados: [],
  equipos_familiar: [],
  ...seeded,
  ...extra,
});
const equiposActivos = [
  {
    uid: 'eq-1',
    entrenadores_uids: [],
    ayudantes_uids: [],
    jugadores_uids: ['p-1'],
    es_activo: true,
  },
];
const basicos = {
  nombre: 'Ana',
  apellidos: 'García',
  email: undefined,
  roles: ['jugador' as const, 'entrenador' as const],
  estado: 'activo' as const,
  numero_camiseta: undefined,
  posicion_habitual: undefined,
  pie_dominante: undefined,
};

let store: Store;
beforeEach(() => {
  store = {
    [`${C}/miembros/u-1`]: miembro('p-1'),
    [`${C}/miembros/u-fam`]: miembro('p-fam', { roles: ['familiar'], equipos_jugador: [] }),
    [`${C}/personas/p-1/privado/datos`]: {
      fecha_nacimiento: new Date(2013, 0, 1),
      genero: 'femenino',
      ...seeded,
    },
  };
  useStore(store);
});

describe('personas.service', () => {
  it('alta de persona sin cuenta con datos privados en un batch', async () => {
    const batch = nextBatch();
    await crearPersona({
      clubId: 'c',
      actorUid: 'u-coord',
      basicos,
      privado: { fecha_nacimiento: new Date(2013, 0, 1) },
    });
    const w = writesOf(batch);
    expect(w[`set:${C}/personas`]).toMatchObject({
      user_uid: null,
      bloqueado: false,
      familiares_uids: [],
      roles: ['jugador', 'entrenador'],
    });
    expect(w[`set:${C}/personas/personas/privado/datos`]).toMatchObject({ creado_por: 'u-coord' });
    const sinPrivado = nextBatch();
    await crearPersona({ clubId: 'c', actorUid: 'u-coord', basicos, privado: null });
    expect(sinPrivado.set).toHaveBeenCalledTimes(1);
  });

  it('editar: cambio de roles recalcula el miembro y se audita; los opcionales vacíos se borran', async () => {
    const batch = nextBatch();
    await actualizarPersona({
      clubId: 'c',
      actorUid: 'u-coord',
      persona: persona('p-1', { user_uid: 'u-1', numero_camiseta: 7 }),
      basicos,
      privado: { fecha_nacimiento: new Date(2013, 0, 1) },
      privadoExiste: true,
      equiposActivos,
    });
    const w = writesOf(batch);
    expect(w[`update:${C}/personas/p-1`]).toMatchObject({
      numero_camiseta: null,
      email: null,
      roles: ['jugador', 'entrenador'],
    });
    expect(w[`update:${C}/personas/p-1/privado/datos`]).toMatchObject({
      telefono: null,
      consentimiento: null,
    });
    expect(w[`update:${C}/miembros/u-1`]).toMatchObject({ roles: ['jugador', 'entrenador'] });
    expect(w[`set:${C}/auditoria`]).toMatchObject({
      accion: 'cambio_roles',
      resumen: 'Ana García: jugador → entrenador,jugador',
    });
  });

  it('editar sin cuenta ni cambio de roles: sin miembro ni auditoría; privado nuevo se crea', async () => {
    const batch = nextBatch();
    await actualizarPersona({
      clubId: 'c',
      actorUid: 'u-coord',
      persona: persona('p-2', { roles: ['jugador', 'entrenador'] }),
      basicos,
      privado: { fecha_nacimiento: new Date(2013, 0, 1) },
      privadoExiste: false,
      equiposActivos,
    });
    const w = writesOf(batch);
    expect(Object.keys(w).sort()).toEqual([
      `set:${C}/personas/p-2/privado/datos`,
      `update:${C}/personas/p-2`,
    ]);
  });

  it('bloquear: miembro bloqueado y auditoría', async () => {
    const batch = nextBatch();
    await bloquearPersona({
      clubId: 'c',
      actorUid: 'u-coord',
      persona: persona('p-1', { user_uid: 'u-1' }),
      bloqueado: true,
      equiposActivos,
    });
    const w = writesOf(batch);
    expect(w[`update:${C}/personas/p-1`]).toMatchObject({ bloqueado: true });
    expect(w[`update:${C}/miembros/u-1`]).toMatchObject({ estado: 'bloqueado' });
    expect(w[`set:${C}/auditoria`]).toMatchObject({
      accion: 'bloqueo_persona',
      resumen: 'Ana García 🔒',
    });
  });

  it('vincular familiar ↔ jugador en ambos sentidos y recalcular al familiar', async () => {
    const batch = nextBatch();
    await vincularFamiliar({
      clubId: 'c',
      actorUid: 'u-coord',
      familiar: persona('p-fam', { user_uid: 'u-fam', roles: ['familiar'], nombre: 'Luis' }),
      jugador: persona('p-1'),
      vincular: true,
      equiposActivos,
    });
    const w = writesOf(batch);
    expect(w[`update:${C}/personas/p-fam`]).toMatchObject({ tutelados_uids: ['p-1'] });
    expect(w[`update:${C}/personas/p-1`]).toMatchObject({ familiares_uids: ['p-fam'] });
    expect(w[`update:${C}/miembros/u-fam`]).toMatchObject({
      jugadores_tutelados: ['p-1'],
      equipos_familiar: ['eq-1'],
    });
    expect(w[`set:${C}/auditoria`]).toMatchObject({ resumen: '+ Luis García ↔ Ana García' });
  });

  it('un vínculo inválido no escribe nada', async () => {
    await expect(
      vincularFamiliar({
        clubId: 'c',
        actorUid: 'u',
        familiar: persona('p-1'),
        jugador: persona('p-2'),
        vincular: true,
        equiposActivos,
      }),
    ).rejects.toBeInstanceOf(AppError);
    expect(writeBatch).not.toHaveBeenCalled();
  });

  it('lee datos privados, fechas de nacimiento y género (los ilegibles quedan en null)', async () => {
    await expect(getDatosPrivados('c', 'p-1')).resolves.toMatchObject({ uid: 'datos' });
    vi.mocked(getDoc).mockRejectedValueOnce({ code: 'permission-denied' });
    const datos = await datosParaAsignar('c', ['p-x', 'p-1', 'p-2']);
    const nada = { fecha_nacimiento: null, genero: null };
    expect(datos).toEqual({
      'p-x': nada,
      'p-1': { fecha_nacimiento: new Date(2013, 0, 1), genero: 'femenino' },
      'p-2': nada,
    });
  });

  it('foto: sube a Storage y guarda la URL', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ blob: async () => new Blob(['x']) })),
    );
    await expect(
      actualizarFotoPersona({
        clubId: 'c',
        actorUid: 'u-coord',
        personaUid: 'p-1',
        localUri: 'file:///f.jpg',
      }),
    ).resolves.toBe('https://storage.test/fichero');
    const [ref] = vi.mocked(uploadBytes).mock.calls[0] as unknown as [{ fullPath: string }];
    expect(ref.fullPath).toBe('clubs/c/personas/p-1/avatar.jpg');
    const [docRef, data] = vi.mocked(updateDoc).mock.calls[0] as unknown as [
      MockRef,
      Record<string, unknown>,
    ];
    expect(docRef.path).toBe(`${C}/personas/p-1`);
    expect(data).toMatchObject({ foto_url: 'https://storage.test/fichero' });
  });

  it('suscripción', () => {
    subscribePersonas('c', vi.fn(), vi.fn());
    subscribeSolicitudesPendientes('c', vi.fn(), vi.fn());
    expect(onSnapshot).toHaveBeenCalledTimes(2);
  });
});

describe('solicitudes.service', () => {
  const solicitud: Solicitud = {
    uid: 'u-new',
    email: 'nuevo@club.es',
    nombre: 'Nuevo Socio',
    estado: 'pendiente',
    ...seeded,
  };

  it('aprobar vinculando una persona existente', async () => {
    const batch = nextBatch();
    await expect(
      aprobarSolicitud({
        clubId: 'c',
        actorUid: 'u-coord',
        solicitud,
        aprobacion: { tipo: 'existente', persona: persona('p-1') },
        equiposActivos,
      }),
    ).resolves.toBe('p-1');
    const w = writesOf(batch);
    expect(w[`update:${C}/personas/p-1`]).toMatchObject({
      user_uid: 'u-new',
      email: 'nuevo@club.es',
    });
    expect(w[`set:${C}/miembros/u-new`]).toMatchObject({
      persona_uid: 'p-1',
      roles: ['jugador'],
      estado: 'activo',
      equipos_jugador: ['eq-1'],
      creado_por: 'u-coord',
    });
    expect(w[`update:${C}/solicitudes/u-new`]).toMatchObject({
      estado: 'aprobada',
      persona_sugerida_uid: 'p-1',
    });
    expect(w[`set:${C}/auditoria`]).toMatchObject({
      accion: 'aprobacion_solicitud',
      resumen: 'nuevo@club.es → Ana García',
    });
  });

  it('aprobar creando una persona nueva con sus roles', async () => {
    const batch = nextBatch();
    await aprobarSolicitud({
      clubId: 'c',
      actorUid: 'u-coord',
      solicitud,
      aprobacion: { tipo: 'nueva', nombre: ' Nuevo ', apellidos: 'Socio ', roles: ['familiar'] },
      equiposActivos,
    });
    const w = writesOf(batch);
    expect(w[`set:${C}/personas`]).toMatchObject({
      user_uid: 'u-new',
      email: 'nuevo@club.es',
      nombre: 'Nuevo',
      apellidos: 'Socio',
      roles: ['familiar'],
    });
    expect(w[`set:${C}/miembros/u-new`]).toMatchObject({
      roles: ['familiar'],
      persona_uid: 'personas',
    });
  });

  it('rechazar', async () => {
    const batch = nextBatch();
    await rechazarSolicitud({ clubId: 'c', actorUid: 'u-coord', solicitud });
    const w = writesOf(batch);
    expect(w[`update:${C}/solicitudes/u-new`]).toMatchObject({ estado: 'rechazada' });
    expect(w[`set:${C}/auditoria`]).toMatchObject({
      accion: 'rechazo_solicitud',
      resumen: 'nuevo@club.es',
    });
  });
});
