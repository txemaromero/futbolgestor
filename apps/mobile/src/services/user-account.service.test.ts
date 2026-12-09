import { reauthenticateWithCredential, deleteUser } from 'firebase/auth';
import {
  deleteDoc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, uploadBytes } from 'firebase/storage';
import { describe, expect, it, vi } from 'vitest';

import {
  createMockBatch,
  mockDocSnapshot,
  mockQuerySnapshot,
  SERVER_TIMESTAMP,
  type MockRef,
} from '../../test/mocks/firebase-firestore';
import {
  imageManipulator,
  imagePicker,
  manipulatorContext,
  netInfo,
} from '../../test/mocks/libraries';
import { deleteAccount, getClubCoordination } from './account.service';
import { isOnline } from './connectivity.service';
import { compressAvatar, pickSquareImage } from './media.service';
import { subscribeUnreadCount } from './notifications.service';
import { deleteUserAvatar, uploadUserAvatar } from './storage.service';
import { ensureUserProfile, subscribeUserProfile, updateUserProfile } from './user.service';

const path = (ref: unknown) => (ref as MockRef).path;

describe('user.service', () => {
  it('crea users/{uid} con valores por defecto la primera vez', async () => {
    await ensureUserProfile({ uid: 'u-1', email: 'ana@test.local', emailVerified: false });
    const [ref, data] = vi.mocked(setDoc).mock.calls[0]!;
    expect(path(ref)).toBe('users/u-1');
    expect(data).toMatchObject({
      email: 'ana@test.local',
      idioma: null,
      tema: 'system',
      club_ids: [],
      perfil_completo: false,
      email_verificado: false,
      preferencias_notificacion: { convocatorias: true, recordatorios: true },
      creado_en: SERVER_TIMESTAMP,
    });
  });

  it('si existe, solo sincroniza email_verificado cuando cambia', async () => {
    vi.mocked(getDoc).mockResolvedValueOnce(
      mockDocSnapshot('users/u-1', { email_verificado: false }) as never,
    );
    await ensureUserProfile({ uid: 'u-1', email: 'a', emailVerified: true });
    expect(vi.mocked(updateDoc).mock.calls[0]![1]).toMatchObject({ email_verificado: true });

    vi.mocked(getDoc).mockResolvedValueOnce(
      mockDocSnapshot('users/u-1', { email_verificado: true }) as never,
    );
    vi.mocked(updateDoc).mockClear();
    await ensureUserProfile({ uid: 'u-1', email: 'a', emailVerified: true });
    expect(updateDoc).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
  });

  it('actualiza el perfil con actualizado_en y elimina undefined', async () => {
    await updateUserProfile('u-1', { tema: 'dark', telefono: undefined });
    expect(vi.mocked(updateDoc).mock.calls[0]![1]).toEqual({
      tema: 'dark',
      actualizado_en: SERVER_TIMESTAMP,
    });
  });

  it('se suscribe al perfil y mapea errores', () => {
    const onData = vi.fn();
    const onError = vi.fn();
    subscribeUserProfile('u-1', onData, onError);
    const [, next, fail] = vi.mocked(onSnapshot).mock.calls[0]! as unknown as [
      unknown,
      (s: unknown) => void,
      (e: unknown) => void,
    ];
    next(mockDocSnapshot('users/u-1', { email: 'ana@test.local' }));
    next(mockDocSnapshot('users/u-1', undefined));
    fail(Object.assign(new Error('x'), { code: 'permission-denied' }));
    expect(onData.mock.calls).toEqual([[{ uid: 'u-1', email: 'ana@test.local' }], [null]]);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'permission-denied' }));
  });
});

describe('media.service: foto cuadrada y comprimida (§8.1)', () => {
  it('galería: pide permiso, abre el selector cuadrado y devuelve la imagen', async () => {
    await expect(pickSquareImage('library')).resolves.toEqual({
      status: 'picked',
      uri: 'file:///galeria.jpg',
    });
    expect(imagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ allowsEditing: true, aspect: [1, 1], mediaTypes: ['images'] }),
    );
  });

  it('cámara: permiso denegado o cancelación', async () => {
    imagePicker.requestCameraPermissionsAsync.mockResolvedValueOnce({ granted: false });
    await expect(pickSquareImage('camera')).resolves.toEqual({ status: 'denied' });
    imagePicker.launchCameraAsync.mockResolvedValueOnce({ canceled: true, assets: [] } as never);
    await expect(pickSquareImage('camera')).resolves.toEqual({ status: 'cancelled' });
  });

  it('comprime a 512 px como máximo en JPEG', async () => {
    await expect(compressAvatar('file:///grande.jpg', 2000)).resolves.toBe(
      'file:///comprimida.jpg',
    );
    expect(imageManipulator.ImageManipulator.manipulate).toHaveBeenCalledWith('file:///grande.jpg');
    expect(manipulatorContext.resize).toHaveBeenCalledWith({ width: 512 });
    manipulatorContext.resize.mockClear();
    await compressAvatar('file:///pequena.jpg', 300);
    expect(manipulatorContext.resize).not.toHaveBeenCalled();
  });
});

describe('storage.service', () => {
  it('sube el avatar a users/{uid}/avatar.jpg y devuelve la URL', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ blob: async () => new Blob(['x']) })),
    );
    await expect(uploadUserAvatar('u-1', 'file:///a.jpg')).resolves.toBe(
      'https://storage.test/fichero',
    );
    const [ref, , meta] = vi.mocked(uploadBytes).mock.calls[0]! as unknown as [
      { fullPath: string },
      unknown,
      unknown,
    ];
    expect(ref.fullPath).toBe('users/u-1/avatar.jpg');
    expect(meta).toEqual({ contentType: 'image/jpeg' });
    expect(getDownloadURL).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('borrar un avatar inexistente no es un error', async () => {
    vi.mocked(deleteObject).mockRejectedValueOnce(
      Object.assign(new Error('x'), { code: 'storage/object-not-found' }),
    );
    await expect(deleteUserAvatar('u-1')).resolves.toBeUndefined();
    vi.mocked(deleteObject).mockRejectedValueOnce(
      Object.assign(new Error('x'), { code: 'storage/unauthorized' }),
    );
    await expect(deleteUserAvatar('u-1')).rejects.toMatchObject({ code: 'permission-denied' });
  });
});

describe('account.service: eliminar cuenta (§8.1)', () => {
  const miembroDoc = (roles: string[]) =>
    mockDocSnapshot('clubs/club-a/miembros/u-1', {
      persona_uid: 'p-1',
      roles,
      estado: 'activo',
      eliminado_en: null,
    });

  it('informa si es el único coordinador', async () => {
    vi.mocked(getDoc)
      .mockResolvedValueOnce(miembroDoc(['coordinador']) as never)
      .mockResolvedValueOnce(
        mockDocSnapshot('clubs/club-a', { nombre: 'Club A', eliminado_en: null }) as never,
      );
    vi.mocked(getDocs).mockResolvedValueOnce(
      mockQuerySnapshot([{ path: 'clubs/club-a/miembros/u-1', data: {} }]) as never,
    );
    await expect(getClubCoordination('u-1', ['club-a'])).resolves.toEqual([
      { clubId: 'club-a', clubNombre: 'Club A', esCoordinador: true, coordinadoresActivos: 1 },
    ]);
  });

  it('bloquea el borrado si es el único coordinador (tras reautenticar)', async () => {
    vi.mocked(getDoc)
      .mockResolvedValueOnce(miembroDoc(['coordinador']) as never)
      .mockResolvedValueOnce(
        mockDocSnapshot('clubs/club-a', { nombre: 'Club A', eliminado_en: null }) as never,
      );
    vi.mocked(getDocs).mockResolvedValueOnce(mockQuerySnapshot([{ path: 'x', data: {} }]) as never);
    await expect(
      deleteAccount({ uid: 'u-1', password: 'Clave12345', clubIds: ['club-a'] }),
    ).rejects.toMatchObject({
      messageKey: 'profile.deleteBlocked',
    });
    expect(reauthenticateWithCredential).toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('desvincula la persona, borra el miembro, el avatar, el perfil y la cuenta', async () => {
    const batch = createMockBatch();
    vi.mocked(writeBatch).mockReturnValueOnce(batch as never);
    vi.mocked(getDoc)
      .mockResolvedValueOnce(miembroDoc(['jugador']) as never) // coordinación
      .mockResolvedValueOnce(
        mockDocSnapshot('clubs/club-a', { nombre: 'Club A', eliminado_en: null }) as never,
      )
      .mockResolvedValueOnce(miembroDoc(['jugador']) as never); // borrado
    await deleteAccount({ uid: 'u-1', password: 'Clave12345', clubIds: ['club-a'] });

    const [personaRef, personaPatch] = batch.update.mock.calls[0]!;
    expect(path(personaRef)).toBe('clubs/club-a/personas/p-1');
    expect(personaPatch).toMatchObject({
      user_uid: null,
      eliminado_por: 'u-1',
      eliminado_en: SERVER_TIMESTAMP,
    });
    expect(path(batch.delete.mock.calls[0]![0])).toBe('clubs/club-a/miembros/u-1');
    expect(deleteObject).toHaveBeenCalled();
    expect(path(vi.mocked(deleteDoc).mock.calls.at(-1)![0])).toBe('users/u-1');
    expect(deleteUser).toHaveBeenCalled();
  });

  it('sin miembro, borra la solicitud pendiente', async () => {
    vi.mocked(getDoc)
      .mockResolvedValueOnce(mockDocSnapshot('clubs/club-a/miembros/u-1', undefined) as never)
      .mockResolvedValueOnce(mockDocSnapshot('clubs/club-a', undefined) as never)
      .mockResolvedValueOnce(mockDocSnapshot('clubs/club-a/miembros/u-1', undefined) as never)
      .mockResolvedValueOnce(
        mockDocSnapshot('clubs/club-a/solicitudes/u-1', {
          estado: 'pendiente',
          eliminado_en: null,
        }) as never,
      );
    await deleteAccount({ uid: 'u-1', password: 'Clave12345', clubIds: ['club-a'] });
    expect(vi.mocked(deleteDoc).mock.calls.map(([ref]) => path(ref))).toEqual([
      'clubs/club-a/solicitudes/u-1',
      'users/u-1',
    ]);
  });
});

describe('conectividad y bandeja', () => {
  it('sin conexión solo cuando NetInfo lo confirma', async () => {
    await expect(isOnline()).resolves.toBe(true);
    netInfo.default.fetch.mockResolvedValueOnce({ isConnected: false, isInternetReachable: false });
    await expect(isOnline()).resolves.toBe(false);
    netInfo.default.fetch.mockResolvedValueOnce({
      isConnected: true,
      isInternetReachable: null,
    } as never);
    await expect(isOnline()).resolves.toBe(true);
  });

  it('cuenta las notificaciones no leídas', () => {
    const onCount = vi.fn();
    subscribeUnreadCount('u-1', onCount, vi.fn());
    const next = vi.mocked(onSnapshot).mock.calls[0]![1] as (s: unknown) => void;
    next(mockQuerySnapshot([{ path: 'users/u-1/notificaciones/n1', data: {} }]));
    expect(onCount).toHaveBeenCalledWith(1);
  });
});
