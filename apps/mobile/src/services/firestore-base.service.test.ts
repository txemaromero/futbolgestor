import {
  addDoc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  Timestamp,
  updateDoc as firestoreUpdateDoc,
  where,
} from 'firebase/firestore';
import { describe, expect, it, vi } from 'vitest';

import {
  createMockBatch,
  mockDocSnapshot,
  mockQuerySnapshot,
  SERVER_TIMESTAMP,
  type MockRef,
} from '../../test/mocks/firebase-firestore';
import type { Recurso } from '../models';
import {
  activeQuery,
  auditOnCreate,
  createDoc,
  docRef,
  getEntity,
  listEntities,
  restore,
  softDelete,
  subscribeEntities,
  subscribeEntity,
  updateDoc,
  writeCreate,
  writeUpdate,
} from './firestore-base.service';

const ACTOR = 'u-coord';
const recurso = { tipo: 'campo', nombre: 'Campo 1', es_activo: true } as const;
const permissionDenied = Object.assign(new Error('denied'), { code: 'permission-denied' });

describe('auditoría en las escrituras', () => {
  it('createDoc con ID determinista añade todos los campos de auditoría', async () => {
    const id = await createDoc<Recurso>('clubs/c/recursos', recurso, ACTOR, 'rec-1');

    expect(id).toBe('rec-1');
    const [ref, data] = vi.mocked(setDoc).mock.calls[0]!;
    expect((ref as unknown as MockRef).path).toBe('clubs/c/recursos/rec-1');
    expect(data).toEqual({
      ...recurso,
      creado_en: SERVER_TIMESTAMP,
      creado_por: ACTOR,
      actualizado_en: SERVER_TIMESTAMP,
      actualizado_por: ACTOR,
      eliminado_en: null,
      eliminado_por: null,
    });
  });

  it('createDoc sin ID usa addDoc y devuelve el ID generado', async () => {
    await expect(createDoc<Recurso>('clubs/c/recursos', recurso, ACTOR)).resolves.toBe('auto-id');
    expect(addDoc).toHaveBeenCalledTimes(1);
  });

  it('updateDoc convierte fechas y añade actualizado_en/por', async () => {
    await updateDoc<Recurso>('clubs/c/recursos/rec-1', { nombre: 'Campo 2' }, ACTOR);
    expect(vi.mocked(firestoreUpdateDoc).mock.calls[0]![1]).toEqual({
      nombre: 'Campo 2',
      actualizado_en: SERVER_TIMESTAMP,
      actualizado_por: ACTOR,
    });
  });

  it('softDelete marca eliminado_en/por y restore los limpia', async () => {
    await softDelete('clubs/c/recursos/rec-1', ACTOR);
    await restore('clubs/c/recursos/rec-1', ACTOR);
    const [[, borrado], [, restaurado]] = vi.mocked(firestoreUpdateDoc).mock.calls as unknown as [
      [unknown, object],
      [unknown, object],
    ];
    expect(borrado).toMatchObject({
      eliminado_en: SERVER_TIMESTAMP,
      eliminado_por: ACTOR,
      actualizado_por: ACTOR,
    });
    expect(restaurado).toMatchObject({
      eliminado_en: null,
      eliminado_por: null,
      actualizado_por: ACTOR,
    });
  });

  it('los errores de Firebase llegan como AppError', async () => {
    vi.mocked(setDoc).mockRejectedValueOnce(permissionDenied);
    await expect(createDoc<Recurso>('clubs/c/recursos', recurso, ACTOR, 'x')).rejects.toMatchObject(
      {
        name: 'AppError',
        code: 'permission-denied',
        messageKey: 'errors.permissionDenied',
      },
    );
  });

  it('writeCreate / writeUpdate añaden auditoría en batches y transacciones', () => {
    const batch = createMockBatch();
    const ref = docRef('clubs/c/equipos/eq-1') as never;
    writeCreate(batch, ref, { nombre: 'A', fecha: new Date(0) }, ACTOR);
    writeUpdate(batch, ref, { nombre: 'B' }, ACTOR);
    expect(batch.set.mock.calls[0]![1]).toEqual({
      nombre: 'A',
      fecha: Timestamp.fromMillis(0),
      ...auditOnCreate(ACTOR),
    });
    expect(batch.update.mock.calls[0]![1]).toEqual({
      nombre: 'B',
      actualizado_en: SERVER_TIMESTAMP,
      actualizado_por: ACTOR,
    });
  });
});

describe('lecturas: los eliminados se excluyen por defecto', () => {
  it('activeQuery añade where(eliminado_en == null) antes del resto de filtros', () => {
    const extra = where('es_activo', '==', true);
    activeQuery('clubs/c/recursos', [extra]);
    expect(where).toHaveBeenCalledWith('eliminado_en', '==', null);
    const constraints = vi.mocked(query).mock.calls[0]!.slice(1);
    expect(constraints).toEqual([
      { __type: 'where', field: 'eliminado_en', op: '==', value: null },
      extra,
    ]);
  });

  it('includeDeleted desactiva el filtro', () => {
    activeQuery('clubs/c/recursos', [], { includeDeleted: true });
    expect(vi.mocked(query).mock.calls[0]!.slice(1)).toEqual([]);
  });

  it('getEntity mapea el documento y oculta los eliminados', async () => {
    vi.mocked(getDoc).mockResolvedValueOnce(
      mockDocSnapshot('clubs/c/recursos/r1', { ...recurso, eliminado_en: null }) as never,
    );
    await expect(getEntity<Recurso>('clubs/c/recursos/r1')).resolves.toMatchObject({
      uid: 'r1',
      nombre: 'Campo 1',
    });

    const borrado = { ...recurso, eliminado_en: Timestamp.fromMillis(1) };
    vi.mocked(getDoc).mockResolvedValueOnce(
      mockDocSnapshot('clubs/c/recursos/r2', borrado) as never,
    );
    await expect(getEntity<Recurso>('clubs/c/recursos/r2')).resolves.toBeNull();

    vi.mocked(getDoc).mockResolvedValueOnce(
      mockDocSnapshot('clubs/c/recursos/r2', borrado) as never,
    );
    await expect(
      getEntity<Recurso>('clubs/c/recursos/r2', { includeDeleted: true }),
    ).resolves.toMatchObject({
      uid: 'r2',
      eliminado_en: new Date(1),
    });

    vi.mocked(getDoc).mockResolvedValueOnce(
      mockDocSnapshot('clubs/c/recursos/r3', undefined) as never,
    );
    await expect(getEntity<Recurso>('clubs/c/recursos/r3')).resolves.toBeNull();
  });

  it('listEntities devuelve entidades con uid', async () => {
    vi.mocked(getDocs).mockResolvedValueOnce(
      mockQuerySnapshot([
        { path: 'clubs/c/recursos/a', data: { nombre: 'A' } },
        { path: 'clubs/c/recursos/b', data: { nombre: 'B' } },
      ]) as never,
    );
    const list = await listEntities<Recurso>('clubs/c/recursos');
    expect(list.map((r) => `${r.uid}:${r.nombre}`)).toEqual(['a:A', 'b:B']);
  });
});

describe('suscripciones en tiempo real', () => {
  it('subscribeEntities entrega entidades mapeadas y errores tipados', () => {
    const onData = vi.fn();
    const onError = vi.fn();
    const unsubscribe = subscribeEntities<Recurso>('clubs/c/recursos', [], onData, onError);

    const [, next, fail] = vi.mocked(onSnapshot).mock.calls[0]! as unknown as [
      unknown,
      (s: unknown) => void,
      (e: unknown) => void,
    ];
    next(
      mockQuerySnapshot([
        { path: 'clubs/c/recursos/a', data: { nombre: 'A', creado_en: Timestamp.fromMillis(0) } },
      ]),
    );
    fail(permissionDenied);

    expect(onData).toHaveBeenCalledWith(
      [expect.objectContaining({ uid: 'a', creado_en: new Date(0) })],
      { fromCache: false },
    );
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'permission-denied' }));
    expect(typeof unsubscribe).toBe('function');
  });

  it('subscribeEntity entrega null si no existe o está eliminado', () => {
    const onData = vi.fn();
    subscribeEntity<Recurso>('clubs/c/recursos/a', onData, vi.fn());
    const next = vi.mocked(onSnapshot).mock.calls[0]![1] as (s: unknown) => void;

    next(mockDocSnapshot('clubs/c/recursos/a', { nombre: 'A', eliminado_en: null }));
    next(
      mockDocSnapshot('clubs/c/recursos/a', { nombre: 'A', eliminado_en: Timestamp.fromMillis(5) }),
    );
    next(mockDocSnapshot('clubs/c/recursos/a', undefined));

    expect(onData.mock.calls.map(([e]) => (e as Recurso | null)?.uid ?? null)).toEqual([
      'a',
      null,
      null,
    ]);
  });
});
