/** Mocks globales de `firebase/app`, `firebase/storage` y `firebase/functions` (§15). */
import { vi } from 'vitest';

export const app = {
  initializeApp: vi.fn((options: Record<string, unknown>) => ({ name: '[DEFAULT]', options })),
  getApps: vi.fn((): unknown[] => []),
  getApp: vi.fn(() => ({ name: '[DEFAULT]', options: {} })),
};

export const storage = {
  getStorage: vi.fn(() => ({ __type: 'storage' })),
  connectStorageEmulator: vi.fn(),
  ref: vi.fn((_storage: unknown, path?: string) => ({
    __type: 'storageRef',
    fullPath: path ?? '',
  })),
  uploadBytes: vi.fn(async () => ({ metadata: {} })),
  getBytes: vi.fn(async () => new ArrayBuffer(0)),
  getDownloadURL: vi.fn(async () => 'https://storage.test/fichero'),
  getMetadata: vi.fn(async (): Promise<Record<string, unknown>> => {
    throw Object.assign(new Error('object-not-found'), { code: 'storage/object-not-found' });
  }),
  deleteObject: vi.fn(async () => undefined),
};

export const functions = {
  getFunctions: vi.fn((_app: unknown, region?: string) => ({ __type: 'functions', region })),
  connectFunctionsEmulator: vi.fn(),
  httpsCallable: vi.fn(() => vi.fn(async () => ({ data: null }))),
};
