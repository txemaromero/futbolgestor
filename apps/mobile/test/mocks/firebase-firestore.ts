/**
 * Mock global de `firebase/firestore` para los tests unitarios de la app (§15).
 * Las referencias son objetos planos con `path`, para que los tests comprueben qué se
 * escribe y dónde. Las reglas se prueban aparte, contra el emulador (tests/rules).
 */
import { vi } from 'vitest';

export class Timestamp {
  readonly seconds: number;
  readonly nanoseconds: number;

  constructor(seconds: number, nanoseconds: number) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }

  static fromMillis(ms: number): Timestamp {
    return new Timestamp(Math.floor(ms / 1000), (ms % 1000) * 1_000_000);
  }

  static fromDate(date: Date): Timestamp {
    return Timestamp.fromMillis(date.getTime());
  }

  static now(): Timestamp {
    return Timestamp.fromMillis(Date.now());
  }

  toMillis(): number {
    return this.seconds * 1000 + Math.floor(this.nanoseconds / 1_000_000);
  }

  toDate(): Date {
    return new Date(this.toMillis());
  }

  isEqual(other: Timestamp): boolean {
    return this.seconds === other.seconds && this.nanoseconds === other.nanoseconds;
  }
}

/** Como en el SDK real, los sentinels son instancias de clase (no objetos planos). */
export class MockFieldValue {
  readonly __type: string;
  readonly payload: unknown;

  constructor(type: string, payload?: unknown) {
    this.__type = type;
    this.payload = payload;
  }
}

export const SERVER_TIMESTAMP = new MockFieldValue('serverTimestamp');

export interface MockDb {
  __type: 'firestore';
}
export interface MockRef {
  __type: 'doc' | 'collection';
  path: string;
  id: string;
}
export interface MockQuery {
  __type: 'query';
  ref: MockRef;
  constraints: unknown[];
}

export const mockDb: MockDb = { __type: 'firestore' };

function buildPath(parent: unknown, segments: string[]): string {
  const base = (parent as Partial<MockRef>).path;
  return [base, ...segments].filter(Boolean).join('/');
}

function lastSegment(path: string): string {
  return path.split('/').pop() ?? '';
}

export const getFirestore = vi.fn((): MockDb => mockDb);
export const initializeFirestore = vi.fn((): MockDb => mockDb);
export const connectFirestoreEmulator = vi.fn();

export const doc = vi.fn((parent: unknown, ...segments: string[]): MockRef => {
  const path = buildPath(parent, segments);
  return { __type: 'doc', path, id: lastSegment(path) };
});

export const collection = vi.fn((parent: unknown, ...segments: string[]): MockRef => {
  const path = buildPath(parent, segments);
  return { __type: 'collection', path, id: lastSegment(path) };
});

export const where = vi.fn((field: string, op: string, value: unknown) => ({
  __type: 'where',
  field,
  op,
  value,
}));
export const orderBy = vi.fn((field: string, direction: 'asc' | 'desc' = 'asc') => ({
  __type: 'orderBy',
  field,
  direction,
}));
export const limit = vi.fn((n: number) => ({ __type: 'limit', n }));
export const query = vi.fn((ref: MockRef, ...constraints: unknown[]): MockQuery => ({
  __type: 'query',
  ref,
  constraints,
}));

export const serverTimestamp = vi.fn(() => SERVER_TIMESTAMP);
export const deleteField = vi.fn(() => new MockFieldValue('deleteField'));
export const arrayUnion = vi.fn((...values: unknown[]) => new MockFieldValue('arrayUnion', values));
export const arrayRemove = vi.fn(
  (...values: unknown[]) => new MockFieldValue('arrayRemove', values),
);
export const increment = vi.fn((n: number) => new MockFieldValue('increment', n));

export interface MockDocSnapshot {
  id: string;
  ref: MockRef;
  exists: () => boolean;
  data: () => Record<string, unknown> | undefined;
}

export function mockDocSnapshot(
  path: string,
  data: Record<string, unknown> | undefined,
): MockDocSnapshot {
  const id = lastSegment(path);
  return {
    id,
    ref: { __type: 'doc', path, id },
    exists: () => data !== undefined,
    data: () => data,
  };
}

export function mockQuerySnapshot(docs: { path: string; data: Record<string, unknown> }[]) {
  const snaps = docs.map((d) => mockDocSnapshot(d.path, d.data));
  return { docs: snaps, size: snaps.length, empty: snaps.length === 0 };
}

export const setDoc = vi.fn(async (_ref: MockRef, _data: unknown, _options?: unknown) => undefined);
export const updateDoc = vi.fn(async (_ref: MockRef, _data: unknown) => undefined);
export const deleteDoc = vi.fn(async (_ref: MockRef) => undefined);
export const addDoc = vi.fn(async (col: MockRef, _data: unknown): Promise<MockRef> => ({
  __type: 'doc',
  path: `${col.path}/auto-id`,
  id: 'auto-id',
}));
export const getDoc = vi.fn(async (ref: MockRef) => mockDocSnapshot(ref.path, undefined));
export const getDocFromServer = vi.fn(async (ref: MockRef) => mockDocSnapshot(ref.path, undefined));
export const getDocs = vi.fn(async (_q: unknown) => mockQuerySnapshot([]));
export const getCountFromServer = vi.fn(async (_q: unknown) => ({ data: () => ({ count: 0 }) }));
export const onSnapshot = vi.fn(
  (_target: unknown, _onNext: (snap: unknown) => void, _onError?: (error: unknown) => void) =>
    vi.fn(),
);

type WriteFn = (ref: unknown, data: Record<string, unknown>, options?: unknown) => void;

export function createMockBatch() {
  return {
    set: vi.fn<WriteFn>(),
    update: vi.fn<WriteFn>(),
    delete: vi.fn<(ref: unknown) => void>(),
    commit: vi.fn(async () => undefined),
  };
}

export function createMockTransaction() {
  return {
    get: vi.fn(async (ref: MockRef) => mockDocSnapshot(ref.path, undefined)),
    set: vi.fn<WriteFn>(),
    update: vi.fn<WriteFn>(),
    delete: vi.fn<(ref: unknown) => void>(),
  };
}

export const writeBatch = vi.fn((_db: unknown) => createMockBatch());
export const runTransaction = vi.fn(
  async <T>(_db: unknown, fn: (tx: ReturnType<typeof createMockTransaction>) => Promise<T>) =>
    fn(createMockTransaction()),
);
