import { initializeApp } from 'firebase/app';
import { connectFirestoreEmulator } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
import { connectStorageEmulator } from 'firebase/storage';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __mockControls } from '../../test/mocks/react-native.mjs';
import { __resetFirebaseForTests, getDb, getFirebase } from './index';

const KEYS = ['EXPO_PUBLIC_USE_EMULATOR', 'EXPO_PUBLIC_EMULATOR_HOST'] as const;
const saved: Partial<Record<(typeof KEYS)[number], string | undefined>> = {};

beforeEach(() => {
  for (const k of KEYS) saved[k] = process.env[k];
  __resetFirebaseForTests();
});

afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  __resetFirebaseForTests();
});

describe('getFirebase', () => {
  it('con emulador conecta Firestore, Storage y Functions al host indicado', () => {
    process.env.EXPO_PUBLIC_USE_EMULATOR = 'true';
    process.env.EXPO_PUBLIC_EMULATOR_HOST = '192.168.1.20';

    const fb = getFirebase();

    expect(initializeApp).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'demo-futbolgestor' }),
    );
    expect(getFunctions).toHaveBeenCalledWith(expect.anything(), 'europe-west1');
    expect(connectFirestoreEmulator).toHaveBeenCalledWith(fb.db, '192.168.1.20', 8080);
    expect(connectStorageEmulator).toHaveBeenCalledWith(fb.storage, '192.168.1.20', 9199);
    expect(connectFunctionsEmulator).toHaveBeenCalledWith(fb.functions, '192.168.1.20', 5001);
    expect(fb.emulatorHost).toBe('192.168.1.20');
  });

  it('sin host usa el de la plataforma (Android → 10.0.2.2)', () => {
    process.env.EXPO_PUBLIC_USE_EMULATOR = 'true';
    delete process.env.EXPO_PUBLIC_EMULATOR_HOST;
    __mockControls.setPlatformOS('android');

    expect(getFirebase().emulatorHost).toBe('10.0.2.2');
  });

  it('inicializa una sola vez', () => {
    process.env.EXPO_PUBLIC_USE_EMULATOR = 'true';
    const first = getFirebase();
    expect(getFirebase()).toBe(first);
    expect(getDb()).toBe(first.db);
    expect(connectFirestoreEmulator).toHaveBeenCalledTimes(1);
  });
});
