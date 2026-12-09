import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getReactNativePersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions';
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage';
import { Platform } from 'react-native';

import {
  defaultEmulatorHost,
  EMULATOR_PORTS,
  firebaseEnvFromProcess,
  FUNCTIONS_REGION,
  readFirebaseConfig,
  type FirebaseRuntimeConfig,
} from './config';
import { almacenSesion } from './sesion';

/**
 * Inicialización única de Firebase (§17). Solo la usan los servicios: las Views nunca
 * importan este módulo (regla de ESLint, §19).
 *
 * Auth persiste la sesión en AsyncStorage (`getReactNativePersistence`, ADR-0020), cifrada
 * (`almacenSesion`, BL-26): al reabrir la app, `onAuthStateChanged` restaura al usuario
 * también sin conexión (§8.1).
 * La caché offline de Firestore se decide en la Fase 11 (§13).
 */
export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
  functions: Functions;
  config: FirebaseRuntimeConfig;
  /** Host de los emuladores en uso, o `null` con proyecto real. */
  emulatorHost: string | null;
}

let services: FirebaseServices | null = null;

export function getFirebase(): FirebaseServices {
  if (services) return services;

  const config = readFirebaseConfig(firebaseEnvFromProcess());
  const app = getApps().length > 0 ? getApp() : initializeApp(config.options);
  const auth = initializeAuth(app, {
    persistence: getReactNativePersistence(almacenSesion),
  });
  const db = getFirestore(app);
  const storage = getStorage(app);
  const functions = getFunctions(app, FUNCTIONS_REGION);

  let emulatorHost: string | null = null;
  if (config.emulator) {
    emulatorHost = config.emulator.host ?? defaultEmulatorHost(Platform.OS);
    connectAuthEmulator(auth, `http://${emulatorHost}:${EMULATOR_PORTS.auth}`, {
      disableWarnings: true,
    });
    connectFirestoreEmulator(db, emulatorHost, EMULATOR_PORTS.firestore);
    connectStorageEmulator(storage, emulatorHost, EMULATOR_PORTS.storage);
    connectFunctionsEmulator(functions, emulatorHost, EMULATOR_PORTS.functions);
  }

  services = { app, auth, db, storage, functions, config, emulatorHost };
  return services;
}

export const getDb = (): Firestore => getFirebase().db;
export const getAuthInstance = (): Auth => getFirebase().auth;
export const getStorageInstance = (): FirebaseStorage => getFirebase().storage;

/** Solo para tests: fuerza una nueva inicialización. */
export function __resetFirebaseForTests(): void {
  services = null;
}
