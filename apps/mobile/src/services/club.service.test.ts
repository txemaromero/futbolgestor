import { deleteDoc, getDoc, getDocs, updateDoc, where, writeBatch } from 'firebase/firestore';
import { describe, expect, it, vi } from 'vitest';

import {
  createMockBatch,
  mockDocSnapshot,
  mockQuerySnapshot,
  SERVER_TIMESTAMP,
  type MockRef,
} from '../../test/mocks/firebase-firestore';
import {
  countActiveCoordinators,
  createClub,
  findClubByInvitationCode,
  getClubName,
  leaveJoinRequest,
  requestToJoinClub,
} from './club.service';

const writes = (batch: ReturnType<typeof createMockBatch>) =>
  Object.fromEntries([
    ...batch.set.mock.calls.map(([ref, data]) => [`set:${(ref as MockRef).path}`, data]),
    ...batch.update.mock.calls.map(([ref, data]) => [`update:${(ref as MockRef).path}`, data]),
  ]);

describe('createClub (§7.1 paso 2)', () => {
  it('crea club, código, persona, miembro coordinador, auditoría y perfil en un solo batch', async () => {
    const batch = createMockBatch();
    vi.mocked(writeBatch).mockReturnValueOnce(batch as never);

    const clubId = await createClub(
      {
        uid: 'u-1',
        email: 'ana@test.local',
        clubNombre: ' CD Demo ',
        clubNombreCorto: 'Demo',
        nombre: ' Ana ',
        apellidos: 'García',
      },
      () => 0,
    );

    expect(clubId).toBe('clubs');
    expect(batch.commit).toHaveBeenCalledTimes(1);
    const w = writes(batch);
    expect(Object.keys(w).sort()).toEqual(
      [
        'set:clubs/clubs/auditoria',
        'set:clubs/clubs/miembros/u-1',
        'set:clubs/clubs/personas',
        'set:codigos_invitacion/AAAAAAAA',
        'set:clubs',
        'update:users/u-1',
      ].sort(),
    );
    expect(w['set:clubs']).toMatchObject({
      nombre: 'CD Demo',
      codigo_invitacion: 'AAAAAAAA',
      configuracion: { max_jugadores_equipo: 25 },
      creado_por: 'u-1',
      eliminado_en: null,
    });
    expect(w['set:codigos_invitacion/AAAAAAAA']).toEqual({
      club_uid: 'clubs',
      club_nombre: 'CD Demo',
      creado_por: 'u-1',
      creado_en: SERVER_TIMESTAMP,
    });
    expect(w['set:clubs/clubs/personas']).toMatchObject({
      user_uid: 'u-1',
      nombre: 'Ana',
      roles: ['coordinador'],
    });
    expect(w['set:clubs/clubs/miembros/u-1']).toMatchObject({
      roles: ['coordinador'],
      estado: 'activo',
      equipos_familiar: [],
    });
    expect(w['set:clubs/clubs/auditoria']).toMatchObject({ actor_uid: 'u-1', accion: 'alta_club' });
    expect(w['update:users/u-1']).toMatchObject({
      club_activo_uid: 'clubs',
      rol_activo: 'coordinador',
      nombre: 'Ana',
    });
  });

  it('si el código ya existe genera otro', async () => {
    vi.mocked(getDoc)
      .mockResolvedValueOnce(
        mockDocSnapshot('codigos_invitacion/AAAAAAAA', { club_uid: 'otro' }) as never,
      )
      .mockResolvedValueOnce(mockDocSnapshot('codigos_invitacion/BBBBBBBB', undefined) as never);
    const values = [0, 0, 0, 0, 0, 0, 0, 0, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04];
    await createClub(
      {
        uid: 'u-1',
        email: 'a@t.l',
        clubNombre: 'X',
        clubNombreCorto: 'X',
        nombre: 'A',
        apellidos: 'B',
      },
      () => values.shift() ?? 0,
    );
    expect(vi.mocked(getDoc).mock.calls.map(([ref]) => (ref as unknown as MockRef).path)).toEqual([
      'codigos_invitacion/AAAAAAAA',
      'codigos_invitacion/BBBBBBBB',
    ]);
  });

  it('tras varios códigos ocupados devuelve un conflicto', async () => {
    vi.mocked(getDoc).mockResolvedValue(
      mockDocSnapshot('codigos_invitacion/X', { club_uid: 'otro' }) as never,
    );
    await expect(
      createClub({
        uid: 'u-1',
        email: 'a@t.l',
        clubNombre: 'X',
        clubNombreCorto: 'X',
        nombre: 'A',
        apellidos: 'B',
      }),
    ).rejects.toMatchObject({ code: 'conflict' });
    vi.mocked(getDoc).mockReset();
  });
});

describe('unirse a un club (§7.1 paso 3)', () => {
  it('encuentra el club por su código', async () => {
    vi.mocked(getDoc).mockResolvedValueOnce(
      mockDocSnapshot('codigos_invitacion/ABCD1234', {
        club_uid: 'club-a',
        club_nombre: 'Club A',
      }) as never,
    );
    await expect(findClubByInvitationCode('ABCD1234')).resolves.toEqual({
      clubId: 'club-a',
      clubNombre: 'Club A',
    });
    await expect(findClubByInvitationCode('ZZZZ9999')).resolves.toBeNull();
  });

  it('la solicitud y el perfil se escriben en el mismo batch', async () => {
    const batch = createMockBatch();
    vi.mocked(writeBatch).mockReturnValueOnce(batch as never);
    await requestToJoinClub({
      clubId: 'club-a',
      uid: 'u-1',
      email: 'ana@test.local',
      nombre: ' Ana ',
      apellidos: 'García ',
    });
    const w = writes(batch);
    expect(w['set:clubs/club-a/solicitudes/u-1']).toMatchObject({
      email: 'ana@test.local',
      nombre: 'Ana García',
      estado: 'pendiente',
      creado_por: 'u-1',
    });
    expect(w['update:users/u-1']).toMatchObject({
      club_activo_uid: 'club-a',
      nombre: 'Ana',
      apellidos: 'García',
    });
  });

  it('abandonar: borra la solicitud si sigue pendiente y quita el club del perfil', async () => {
    await leaveJoinRequest('club-a', 'u-1', true);
    expect((vi.mocked(deleteDoc).mock.calls[0]![0] as unknown as MockRef).path).toBe(
      'clubs/club-a/solicitudes/u-1',
    );
    expect(vi.mocked(updateDoc).mock.calls[0]![1]).toMatchObject({ club_activo_uid: null });

    vi.mocked(deleteDoc).mockClear();
    await leaveJoinRequest('club-a', 'u-1', false);
    expect(deleteDoc).not.toHaveBeenCalled();
  });
});

describe('consultas auxiliares', () => {
  it('cuenta coordinadores activos no eliminados', async () => {
    vi.mocked(getDocs).mockResolvedValueOnce(
      mockQuerySnapshot([
        { path: 'clubs/c/miembros/a', data: {} },
        { path: 'clubs/c/miembros/b', data: {} },
      ]) as never,
    );
    await expect(countActiveCoordinators('c')).resolves.toBe(2);
    expect(where).toHaveBeenCalledWith('roles', 'array-contains', 'coordinador');
    expect(where).toHaveBeenCalledWith('estado', '==', 'activo');
    expect(where).toHaveBeenCalledWith('eliminado_en', '==', null);
  });

  it('el nombre del club es null si no se puede leer', async () => {
    vi.mocked(getDoc).mockResolvedValueOnce(
      mockDocSnapshot('clubs/c', { nombre: 'Club C', eliminado_en: null }) as never,
    );
    await expect(getClubName('c')).resolves.toBe('Club C');
    vi.mocked(getDoc).mockRejectedValueOnce(
      Object.assign(new Error('x'), { code: 'permission-denied' }),
    );
    await expect(getClubName('c')).resolves.toBeNull();
  });
});
