import { describe, expect, it } from 'vitest';

import { AppError } from '../domain/errors';
import {
  DEMO_PROJECT_ID,
  defaultEmulatorHost,
  readFirebaseConfig,
  type FirebaseEnv,
} from './config';

const real: FirebaseEnv = {
  apiKey: 'key',
  authDomain: 'club.firebaseapp.com',
  projectId: 'club-prod',
  storageBucket: 'club-prod.firebasestorage.app',
  messagingSenderId: '123',
  appId: '1:123:web:abc',
  useEmulator: 'false',
};

describe('readFirebaseConfig', () => {
  it('proyecto real: usa las variables tal cual y no conecta emuladores', () => {
    const config = readFirebaseConfig(real);
    expect(config.options).toEqual({
      apiKey: 'key',
      authDomain: 'club.firebaseapp.com',
      projectId: 'club-prod',
      storageBucket: 'club-prod.firebasestorage.app',
      messagingSenderId: '123',
      appId: '1:123:web:abc',
    });
    expect(config.emulator).toBeNull();
  });

  it('proyecto real sin variables obligatorias: error de configuración', () => {
    const run = () => readFirebaseConfig({ ...real, apiKey: '  ', appId: undefined });
    expect(run).toThrow(AppError);
    try {
      run();
    } catch (error) {
      expect((error as AppError).code).toBe('config');
      expect(String((error as AppError).cause)).toContain('apiKey, appId');
    }
  });

  it('emulador: todo es opcional y se usa el proyecto demo', () => {
    const config = readFirebaseConfig({ useEmulator: 'TRUE' });
    expect(config.options.projectId).toBe(DEMO_PROJECT_ID);
    expect(config.options.storageBucket).toBe(`${DEMO_PROJECT_ID}.appspot.com`);
    expect(config.emulator).toEqual({ host: null });
  });

  it('emulador con host de la LAN', () => {
    expect(
      readFirebaseConfig({ useEmulator: 'true', emulatorHost: ' 192.168.1.20 ' }).emulator,
    ).toEqual({ host: '192.168.1.20' });
  });
});

describe('defaultEmulatorHost', () => {
  it('Android emulador → 10.0.2.2; iOS → 127.0.0.1', () => {
    expect(defaultEmulatorHost('android')).toBe('10.0.2.2');
    expect(defaultEmulatorHost('ios')).toBe('127.0.0.1');
  });
});
