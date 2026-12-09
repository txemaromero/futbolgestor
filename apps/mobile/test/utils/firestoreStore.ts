/**
 * «Base de datos» en memoria para los tests de servicios: `getDoc`, `getDocs` y las lecturas de
 * `runTransaction` leen de un objeto `ruta → datos`; las escrituras se capturan en mocks de
 * batch y transacción para comprobar qué se escribe y dónde.
 */
import { getDoc, getDocs, runTransaction, writeBatch } from 'firebase/firestore';
import { vi } from 'vitest';

import {
  createMockBatch,
  createMockTransaction,
  mockDocSnapshot,
  mockQuerySnapshot,
  type MockQuery,
  type MockRef,
} from '../mocks/firebase-firestore';

export type Store = Record<string, Record<string, unknown>>;

interface WhereConstraint {
  __type: 'where';
  field: string;
  op: string;
  value: unknown;
}

const parentOf = (path: string) => path.split('/').slice(0, -1).join('/');

function matches(data: Record<string, unknown>, constraints: readonly unknown[]): boolean {
  return constraints
    .filter((c): c is WhereConstraint => (c as WhereConstraint).__type === 'where')
    .every((c) => {
      const value = data[c.field] ?? null;
      switch (c.op) {
        case '==':
          return value === c.value;
        case 'array-contains':
          return Array.isArray(value) && value.includes(c.value);
        default:
          return true; // rangos: no se evalúan (los tests controlan los datos)
      }
    });
}

/**
 * `getDoc` y `getDocs` (con filtros `==` y `array-contains`) leen del store. `getDocs` admite
 * una consulta o una colección entera.
 */
export function useStore(store: Store): void {
  vi.mocked(getDoc).mockImplementation((async (ref: MockRef) =>
    mockDocSnapshot(ref.path, store[ref.path])) as never);
  vi.mocked(getDocs).mockImplementation((async (q: MockQuery | MockRef) => {
    const [ruta, filtros] = 'ref' in q ? [q.ref.path, q.constraints] : [q.path, []];
    return mockQuerySnapshot(
      Object.entries(store)
        .filter(([path, data]) => parentOf(path) === ruta && matches(data, filtros))
        .map(([path, data]) => ({ path, data })),
    );
  }) as never);
}

/** Próximo `runTransaction`: sus `get` leen del store. Devuelve la transacción para inspeccionarla. */
export function nextTransaction(store: Store) {
  const tx = createMockTransaction();
  tx.get.mockImplementation(async (ref: MockRef) => mockDocSnapshot(ref.path, store[ref.path]));
  vi.mocked(runTransaction).mockImplementationOnce((async (
    _db: unknown,
    fn: (t: typeof tx) => Promise<unknown>,
  ) => fn(tx)) as never);
  return tx;
}

/** Próximo `writeBatch`. */
export function nextBatch() {
  const batch = createMockBatch();
  vi.mocked(writeBatch).mockReturnValueOnce(batch as never);
  return batch;
}

type Writer = ReturnType<typeof createMockBatch> | ReturnType<typeof createMockTransaction>;

/**
 * Escrituras como `{ 'set:ruta': datos, 'update:ruta': datos }`. Las altas con ID automático
 * (ruta de colección) se acumulan en una lista: `'set:ruta[]'`.
 */
export function writesOf(writer: Writer): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [kind, calls] of [
    ['set', writer.set.mock.calls],
    ['update', writer.update.mock.calls],
  ] as const) {
    for (const [ref, data] of calls) {
      const key = `${kind}:${(ref as MockRef).path}`;
      if (key in out) {
        const prev = out[`${key}[]`] as unknown[] | undefined;
        out[`${key}[]`] = [...(prev ?? [out[key]]), data];
      }
      out[key] = data;
    }
  }
  for (const [ref] of writer.delete.mock.calls) out[`delete:${(ref as MockRef).path}`] = true;
  return out;
}

/** Datos de auditoría de un documento sembrado (Firestore → modelo). */
export const seeded = {
  creado_en: null,
  creado_por: 'seed',
  actualizado_en: null,
  actualizado_por: 'seed',
  eliminado_en: null,
  eliminado_por: null,
};
