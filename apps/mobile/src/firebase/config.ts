import type { FirebaseOptions } from 'firebase/app';

import { AppError } from '../domain/errors';

/** Región de las Cloud Functions (ADR-0007). */
export const FUNCTIONS_REGION = 'europe-west1';

/** Puertos del Firebase Emulator Suite (firebase.json). */
export const EMULATOR_PORTS = {
  auth: 9099,
  firestore: 8080,
  storage: 9199,
  functions: 5001,
} as const;

/** Proyecto local por defecto: un ID `demo-*` funciona sin credenciales (ADR-0010). */
export const DEMO_PROJECT_ID = 'demo-futbolgestor';

/** Variables `EXPO_PUBLIC_*` relevantes (ver apps/mobile/.env.example). */
export interface FirebaseEnv {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  useEmulator?: string;
  emulatorHost?: string;
}

export interface FirebaseRuntimeConfig {
  options: FirebaseOptions & { projectId: string };
  /** `null` = proyecto real; si no, host de los emuladores (o `null` para el valor por plataforma). */
  emulator: { host: string | null } | null;
}

/**
 * Lee las variables de entorno. Expo solo incrusta en el bundle los accesos literales a
 * `process.env.EXPO_PUBLIC_*`, por eso se listan una a una.
 */
export function firebaseEnvFromProcess(): FirebaseEnv {
  return {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
    useEmulator: process.env.EXPO_PUBLIC_USE_EMULATOR,
    emulatorHost: process.env.EXPO_PUBLIC_EMULATOR_HOST,
  };
}

const REQUIRED_REAL: readonly (keyof FirebaseEnv)[] = [
  'apiKey',
  'authDomain',
  'projectId',
  'storageBucket',
  'messagingSenderId',
  'appId',
];

const clean = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/**
 * Valida y completa la configuración (función pura).
 * - Emulador: todo es opcional; se usa `demo-futbolgestor` y valores ficticios.
 * - Proyecto real: las seis variables de Firebase son obligatorias.
 */
export function readFirebaseConfig(env: FirebaseEnv): FirebaseRuntimeConfig {
  const useEmulator = clean(env.useEmulator)?.toLowerCase() === 'true';

  if (!useEmulator) {
    const missing = REQUIRED_REAL.filter((k) => !clean(env[k]));
    if (missing.length > 0) {
      throw new AppError(
        'config',
        'errors.config',
        new Error(`Faltan variables: ${missing.join(', ')}`),
      );
    }
  }

  const projectId = clean(env.projectId) ?? DEMO_PROJECT_ID;
  return {
    options: {
      apiKey: clean(env.apiKey) ?? 'demo-api-key',
      authDomain: clean(env.authDomain) ?? `${projectId}.firebaseapp.com`,
      projectId,
      storageBucket: clean(env.storageBucket) ?? `${projectId}.appspot.com`,
      messagingSenderId: clean(env.messagingSenderId) ?? '000000000000',
      appId: clean(env.appId) ?? `1:000000000000:web:${projectId}`,
    },
    emulator: useEmulator ? { host: clean(env.emulatorHost) ?? null } : null,
  };
}

/** Host por defecto de los emuladores: el emulador de Android ve el ordenador en 10.0.2.2. */
export function defaultEmulatorHost(platformOS: string): string {
  return platformOS === 'android' ? '10.0.2.2' : '127.0.0.1';
}
