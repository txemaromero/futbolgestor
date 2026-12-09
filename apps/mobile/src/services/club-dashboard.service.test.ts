import { getDoc, onSnapshot, updateDoc } from 'firebase/firestore';
import { uploadBytes } from 'firebase/storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  mockDocSnapshot,
  SERVER_TIMESTAMP,
  type MockRef,
} from '../../test/mocks/firebase-firestore';
import { imageManipulator } from '../../test/mocks/libraries';
import { nextBatch, seeded, useStore, writesOf, type Store } from '../../test/utils/firestoreStore';
import { CONFIGURACION_CLUB_POR_DEFECTO } from '../models';
import { subscribeAuditoria, writeAudit } from './auditoria.service';
import { actualizarClub, actualizarEscudo, regenerarCodigo } from './club-admin.service';
import { cargarDatosDashboard, eventosEntre } from './dashboard.service';

const C = 'clubs/c';
const club = { uid: 'c', nombre: 'Club Demo', codigo_invitacion: 'ABCD2345' };
const cambios = {
  nombre: 'Club Demo',
  nombre_corto: 'Demo',
  nif: undefined,
  email: 'info@demo.es',
  telefono: undefined,
  direccion: undefined,
  configuracion: { ...CONFIGURACION_CLUB_POR_DEFECTO },
  equipaciones: {
    principal: { camiseta: '#0B2A4A', pantalon: '#FFFFFF', medias: '#0B2A4A' },
    secundaria: { camiseta: '#FFFFFF', pantalon: '#0B2A4A', medias: '#FFFFFF' },
  },
};

let store: Store;
beforeEach(() => {
  store = {};
  useStore(store);
});

describe('club-admin.service', () => {
  it('guarda los datos; vaciar opcionales los borra', async () => {
    const batch = nextBatch();
    await actualizarClub({ club, cambios, actorUid: 'u-coord' });
    const w = writesOf(batch);
    expect(w[`update:${C}`]).toMatchObject({
      nif: null,
      telefono: null,
      email: 'info@demo.es',
      actualizado_por: 'u-coord',
    });
    expect(w['update:codigos_invitacion/ABCD2345']).toBeUndefined();
  });

  it('al renombrar el club actualiza el nombre del código de invitación', async () => {
    const batch = nextBatch();
    await actualizarClub({
      club,
      cambios: { ...cambios, nombre: 'Club Demo Norte' },
      actorUid: 'u-coord',
    });
    expect(writesOf(batch)['update:codigos_invitacion/ABCD2345']).toEqual({
      club_nombre: 'Club Demo Norte',
    });
  });

  it('regenera el código: nuevo índice, club y borrado del anterior', async () => {
    const batch = nextBatch();
    await expect(regenerarCodigo({ club, actorUid: 'u-coord', random: () => 0 })).resolves.toBe(
      'AAAAAAAA',
    );
    const w = writesOf(batch);
    expect(w['set:codigos_invitacion/AAAAAAAA']).toEqual({
      club_uid: 'c',
      club_nombre: 'Club Demo',
      creado_por: 'u-coord',
      creado_en: SERVER_TIMESTAMP,
    });
    expect(w[`update:${C}`]).toMatchObject({ codigo_invitacion: 'AAAAAAAA' });
    expect(w['delete:codigos_invitacion/ABCD2345']).toBe(true);
    expect(w[`set:${C}/auditoria`]).toMatchObject({
      resumen: 'Código de invitación: ABCD2345 → AAAAAAAA',
    });
  });

  it('escudo: PNG comprimido en clubs/{c}/logo.png', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ blob: async () => new Blob(['x']) })),
    );
    await actualizarEscudo({ clubId: 'c', localUri: 'file:///escudo.png', actorUid: 'u-coord' });
    expect(imageManipulator.ImageManipulator.manipulate).toHaveBeenCalledWith('file:///escudo.png');
    const [ref, , meta] = vi.mocked(uploadBytes).mock.calls[0] as unknown as [
      { fullPath: string },
      unknown,
      unknown,
    ];
    expect(ref.fullPath).toBe('clubs/c/logo.png');
    expect(meta).toEqual({ contentType: 'image/png' });
    const [docRef, data] = vi.mocked(updateDoc).mock.calls[0] as unknown as [
      MockRef,
      Record<string, unknown>,
    ];
    expect(docRef.path).toBe(C);
    expect(data).toMatchObject({ logo_url: 'https://storage.test/fichero' });
  });

  it('si todos los códigos generados están ocupados, conflicto', async () => {
    vi.mocked(getDoc).mockImplementation((async (ref: MockRef) =>
      mockDocSnapshot(ref.path, {})) as never);
    await expect(
      regenerarCodigo({ club, actorUid: 'u-coord', random: () => 0 }),
    ).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('auditoria.service', () => {
  it('escribe el registro con el actor y la hora del servidor', () => {
    const batch = nextBatch();
    writeAudit(batch, 'c', 'u-coord', { accion: 'otro', entidad: 'club', entidad_uid: 'c' });
    expect(writesOf(batch)[`set:${C}/auditoria`]).toEqual({
      actor_uid: 'u-coord',
      accion: 'otro',
      entidad: 'club',
      entidad_uid: 'c',
      timestamp: SERVER_TIMESTAMP,
    });
  });

  it('lista los últimos registros', () => {
    const onData = vi.fn();
    subscribeAuditoria('c', onData, vi.fn());
    const [, next] = vi.mocked(onSnapshot).mock.calls[0] as unknown as [
      unknown,
      (s: unknown) => void,
    ];
    next({ docs: [{ id: 'a1', data: () => ({ accion: 'otro', actor_uid: 'u' }) }] });
    expect(onData).toHaveBeenCalledWith([{ uid: 'a1', accion: 'otro', actor_uid: 'u' }]);
  });
});

describe('dashboard.service', () => {
  it('reúne los datos de los KPIs, con la asistencia de los eventos con lista', async () => {
    Object.assign(store, {
      [`${C}/equipos/eq-1`]: { temporada_uid: 't', es_activo: true, ...seeded },
      [`${C}/divisiones/d-1`]: { temporada_uid: 't', es_activa: true, ...seeded },
      [`${C}/personas/p-1`]: { roles: ['jugador'], estado: 'activo', bloqueado: false, ...seeded },
      [`${C}/salud/s-1`]: { tipo: 'lesion', estado: 'activa', ...seeded },
      [`${C}/salud/s-2`]: { tipo: 'molestia', estado: 'activa', ...seeded },
      [`${C}/solicitudes/u-x`]: { estado: 'pendiente', ...seeded },
      [`${C}/entrenamientos/e-1`]: {
        temporada_uid: 't',
        asistencia_registrada_en: new Date(),
        ...seeded,
      },
      [`${C}/entrenamientos/e-2`]: { temporada_uid: 't', ...seeded },
      [`${C}/partidos/m-1`]: { temporada_uid: 't', asistencia_validada: true, ...seeded },
      [`${C}/entrenamientos/e-1/asistencia/p-1`]: { estado: 'presente' },
      [`${C}/entrenamientos/e-2/asistencia/p-1`]: { estado: 'ausente' },
      [`${C}/partidos/m-1/asistencia/p-1`]: { estado: 'ausente' },
    });
    const datos = await cargarDatosDashboard('c', 't', new Date(2025, 8, 30));
    expect(datos.equipos).toHaveLength(1);
    expect(datos.divisiones).toHaveLength(1);
    expect(datos.personas).toHaveLength(1);
    expect(datos.salud).toHaveLength(1);
    expect(datos.solicitudes).toHaveLength(1);
    expect(datos.asistencias.map((a) => a.estado).sort()).toEqual(['ausente', 'presente']);
  });

  it('sin temporada activa solo lee lo que no depende de ella', async () => {
    const datos = await cargarDatosDashboard('c', null, new Date());
    expect(datos).toMatchObject({ equipos: [], divisiones: [], asistencias: [] });
  });

  it('eventos de un rango de fechas', async () => {
    store[`${C}/partidos/m-1`] = { temporada_uid: 't', ...seeded };
    const { entrenamientos, partidos } = await eventosEntre(
      'c',
      't',
      new Date(2025, 8, 1),
      new Date(2025, 8, 8),
    );
    expect(entrenamientos).toEqual([]);
    expect(partidos.map((p) => p.uid)).toEqual(['m-1']);
  });
});
