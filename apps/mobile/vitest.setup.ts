/**
 * Setup global de Vitest para la app (§15). Se ejecuta antes de cada fichero de test,
 * después de `test/setup/register-rn-mock.ts`.
 *
 * - react-native → mock estricto (`test/mocks/react-native.mts`) vía alias + hook de Node.
 * - Expo y librerías nativas: mocks en `test/mocks/libraries.tsx` (navegación, zona segura,
 *   iconos, fuentes, AsyncStorage, NetInfo, selector y manipulador de imágenes, SVG, selector
 *   de fecha, gráficas, compartir como imagen o PDF, push (expo-notifications,
 *   expo-task-manager, expo-constants y `expo`), ficheros locales (expo-file-system),
 *   biometría (expo-local-authentication) y el cifrado de la caché y la cola (expo-crypto con
 *   AES-GCM de `node:crypto` y expo-secure-store en memoria).
 * - i18n: se usa la implementación real (pura); el idioma es determinista porque
 *   expo-localization devuelve `es-ES` salvo que el test lo cambie.
 * - firebase/*: mocks globales (`test/mocks/firebase-*.ts` y `firebaseAuth`). Ningún test
 *   unitario habla con Firebase; las reglas se prueban contra el emulador (tests/rules).
 * - RNTL registra solo sus matchers y el cleanup automático porque `globals: true`.
 */
import { appendFileSync } from 'node:fs';

import { screen } from '@testing-library/react-native';
import { afterEach, beforeEach, expect, vi } from 'vitest';

import {
  mockAuth,
  mockCurrentUser,
  resetAsyncStorage,
  resetFileSystemMocks,
  resetLocalAuthMocks,
  resetPushMocks,
  resetSecureStore,
} from './test/mocks/libraries';
import { olvidarLlave } from './src/services/almacen-seguro.service';
import { __mockControls } from './test/mocks/react-native.mjs';
import { auditarAccesibilidad } from './test/utils/accesibilidad';

vi.mock('firebase/firestore', () => import('./test/mocks/firebase-firestore'));
vi.mock('firebase/app', async () => (await import('./test/mocks/firebase-misc')).app);
vi.mock('firebase/storage', async () => (await import('./test/mocks/firebase-misc')).storage);
vi.mock('firebase/functions', async () => (await import('./test/mocks/firebase-misc')).functions);
vi.mock('firebase/auth', async () => (await import('./test/mocks/libraries')).firebaseAuth);

vi.mock(
  '@react-navigation/native',
  async () => (await import('./test/mocks/libraries')).reactNavigationNative,
);
vi.mock(
  '@react-navigation/native-stack',
  async () => (await import('./test/mocks/libraries')).nativeStack,
);
vi.mock(
  '@react-navigation/bottom-tabs',
  async () => (await import('./test/mocks/libraries')).bottomTabs,
);
vi.mock(
  'react-native-safe-area-context',
  async () => (await import('./test/mocks/libraries')).safeAreaContext,
);
vi.mock('@expo/vector-icons/Ionicons', async () => ({
  default: (await import('./test/mocks/libraries')).vectorIcons.Ionicons,
}));
vi.mock('expo-font', async () => (await import('./test/mocks/libraries')).expoFont);
vi.mock(
  '@expo-google-fonts/inter/400Regular',
  async () => (await import('./test/mocks/libraries')).interPesos.regular,
);
vi.mock(
  '@expo-google-fonts/inter/500Medium',
  async () => (await import('./test/mocks/libraries')).interPesos.medium,
);
vi.mock(
  '@expo-google-fonts/inter/600SemiBold',
  async () => (await import('./test/mocks/libraries')).interPesos.semibold,
);
vi.mock(
  '@expo-google-fonts/inter/700Bold',
  async () => (await import('./test/mocks/libraries')).interPesos.bold,
);
vi.mock('expo-linking', async () => (await import('./test/mocks/libraries')).expoLinking);
vi.mock(
  '@react-native-async-storage/async-storage',
  async () => (await import('./test/mocks/libraries')).asyncStorage,
);
vi.mock('expo-crypto', async () => (await import('./test/mocks/libraries')).expoCrypto);
vi.mock('expo-secure-store', async () => (await import('./test/mocks/libraries')).secureStore);
vi.mock(
  '@react-native-community/netinfo',
  async () => (await import('./test/mocks/libraries')).netInfo,
);
vi.mock('expo-image-picker', async () => (await import('./test/mocks/libraries')).imagePicker);
vi.mock(
  'expo-image-manipulator',
  async () => (await import('./test/mocks/libraries')).imageManipulator,
);

vi.mock('react-native-svg', async () => (await import('./test/mocks/libraries')).reactNativeSvg);
vi.mock(
  'react-native-calendars',
  async () => (await import('./test/mocks/libraries')).reactNativeCalendars,
);
vi.mock(
  '@react-native-community/datetimepicker',
  async () => (await import('./test/mocks/libraries')).dateTimePicker,
);

vi.mock(
  'react-native-gifted-charts',
  async () => (await import('./test/mocks/libraries')).giftedCharts,
);
vi.mock('react-native-view-shot', async () => (await import('./test/mocks/libraries')).viewShot);
vi.mock('expo-sharing', async () => (await import('./test/mocks/libraries')).expoSharing);
vi.mock('expo-print', async () => (await import('./test/mocks/libraries')).expoPrint);
vi.mock('expo-file-system', async () => (await import('./test/mocks/libraries')).expoFileSystem);
vi.mock(
  'expo-local-authentication',
  async () => (await import('./test/mocks/libraries')).localAuthentication,
);

vi.mock('expo-localization', () => import('./test/mocks/expo-localization'));

vi.mock(
  'expo-notifications',
  async () => (await import('./test/mocks/libraries')).expoNotifications,
);
vi.mock('expo-task-manager', async () => (await import('./test/mocks/libraries')).taskManager);
vi.mock('expo-constants', async () => (await import('./test/mocks/libraries')).expoConstants);
vi.mock('expo', async () => (await import('./test/mocks/libraries')).expoRoot);

vi.mock('expo-status-bar', () => ({
  StatusBar: () => null,
  setStatusBarStyle: () => undefined,
  setStatusBarHidden: () => undefined,
}));

// Los tests usan la configuración de emulador (proyecto demo, sin credenciales).
process.env.EXPO_PUBLIC_USE_EMULATOR = 'true';

const globals = globalThis as typeof globalThis & {
  __DEV__?: boolean;
  IS_REACT_ACT_ENVIRONMENT?: boolean;
};
globals.__DEV__ = true;
globals.IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(async () => {
  __mockControls.reset();
  mockAuth.currentUser = mockCurrentUser;
  mockAuth.languageCode = null;
  mockCurrentUser.emailVerified = true;
  resetPushMocks();
  resetFileSystemMocks();
  resetLocalAuthMocks();
  resetAsyncStorage();
  resetSecureStore();
  olvidarLlave();
  const localization = await import('./test/mocks/expo-localization');
  localization.__resetDeviceLocales();
});

/**
 * Auditoría de accesibilidad (Fase 12) de lo que quede montado al final de cada test. RNTL se
 * importa arriba para que su limpieza automática se registre antes y se ejecute después que
 * esta comprobación (los `afterEach` van en orden inverso).
 */
afterEach((contexto) => {
  // El test del propio mock monta pulsables sin estilo a propósito.
  if (contexto.task.file?.name.endsWith('react-native-mock.test.tsx')) return;
  let raiz: Parameters<typeof auditarAccesibilidad>[0] | undefined;
  try {
    raiz = screen.container as unknown as Parameters<typeof auditarAccesibilidad>[0];
  } catch {
    return;
  }
  if (!raiz || screen.isDetached) return;
  const infracciones = auditarAccesibilidad(raiz);
  if (infracciones.length === 0) return;
  const informe = process.env.AUDITORIA_A11Y_INFORME;
  if (informe) {
    appendFileSync(
      informe,
      `${JSON.stringify({ test: contexto.task.file?.name ?? '', infracciones })}
`,
    );
    return;
  }
  expect.fail(
    `Accesibilidad: ${infracciones.map((i) => `${i.elemento} → ${i.problema}`).join('; ')}`,
  );
});
