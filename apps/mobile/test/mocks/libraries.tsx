/**
 * Mocks globales de librerías nativas o de navegación usadas por la app (§15). Se registran
 * en vitest.setup.ts. Los componentes renderizan *host components* simples para que RNTL
 * pueda consultarlos.
 */
import * as nodeCrypto from 'node:crypto';

import * as React from 'react';
import { vi } from 'vitest';

type AnyProps = Record<string, unknown> & { children?: React.ReactNode };

// ---------------------------------------------------------------------------------------
// @react-navigation/*
// ---------------------------------------------------------------------------------------

export const mockNavigation = {
  navigate: vi.fn(),
  goBack: vi.fn(),
  reset: vi.fn(),
  setOptions: vi.fn(),
  canGoBack: vi.fn(() => true),
};

const baseTheme = {
  dark: false,
  colors: { primary: '', background: '', card: '', text: '', border: '', notification: '' },
  fonts: {},
};

export const reactNavigationNative = {
  useNavigation: () => mockNavigation,
  useRoute: () => ({ key: 'route', name: 'route', params: undefined }),
  useFocusEffect: (effect: () => void | (() => void)) => React.useEffect(effect, [effect]),
  NavigationContainer: ({ children }: AnyProps) =>
    React.createElement(React.Fragment, null, children),
  DefaultTheme: baseTheme,
  DarkTheme: { ...baseTheme, dark: true },
};

/**
 * Navegadores simplificados: renderizan la primera pantalla declarada (la inicial). Basta
 * para comprobar qué pantallas ofrece cada subestado de la sesión.
 */
function createNavigatorMock() {
  function Screen(_props: AnyProps) {
    return null;
  }
  function Navigator({ children }: AnyProps) {
    const screens = React.Children.toArray(children).flatMap((child) =>
      React.isValidElement(child) && child.type === React.Fragment
        ? React.Children.toArray((child.props as AnyProps).children)
        : [child],
    );
    const first = screens.find(React.isValidElement) as React.ReactElement<AnyProps> | undefined;
    const Component = first?.props.component as React.ComponentType | undefined;
    return Component ? React.createElement(Component) : null;
  }
  return { Navigator, Screen };
}

export const nativeStack = { createNativeStackNavigator: createNavigatorMock };
export const bottomTabs = { createBottomTabNavigator: createNavigatorMock };

// ---------------------------------------------------------------------------------------
// Zona segura, iconos, fuentes, enlaces
// ---------------------------------------------------------------------------------------

export const safeAreaContext = {
  SafeAreaProvider: ({ children }: AnyProps) => React.createElement(React.Fragment, null, children),
  SafeAreaView: ({ children, edges: _edges, ...rest }: AnyProps) =>
    React.createElement('View', rest, children),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
};

export const vectorIcons = {
  Ionicons: ({ name, ...rest }: AnyProps) =>
    React.createElement('Icon', { ...rest, iconName: name }),
};

/** Fuentes: `expo-font` y los cuatro pesos de Inter que carga la app (sus `.ttf` no se importan). */
export const expoFont = { useFonts: () => [true, null] };
export const interPesos = {
  regular: { Inter_400Regular: 1 },
  medium: { Inter_500Medium: 2 },
  semibold: { Inter_600SemiBold: 3 },
  bold: { Inter_700Bold: 4 },
};

export const expoLinking = {
  createURL: (path: string) => `futbolgestor://${path.replace(/^\//, '')}`,
  getInitialURL: vi.fn(async (): Promise<string | null> => null),
  addEventListener: vi.fn((_type: string, _listener: (e: { url: string }) => void) => ({
    remove: vi.fn(),
  })),
  openSettings: vi.fn(async () => undefined),
};

// ---------------------------------------------------------------------------------------
// Push (Fase 9): expo-notifications, expo-task-manager, expo-constants y `expo`
// ---------------------------------------------------------------------------------------

/** Permiso concedido por defecto: los tests que no tratan del push no ven la explicación. */
export const permisoPush = (estado: 'granted' | 'undetermined' | 'denied', canAskAgain = true) => ({
  status: estado,
  granted: estado === 'granted',
  canAskAgain,
  expires: 'never' as const,
});

export const expoNotifications = {
  IosAuthorizationStatus: {
    NOT_DETERMINED: 0,
    DENIED: 1,
    AUTHORIZED: 2,
    PROVISIONAL: 3,
    EPHEMERAL: 4,
  },
  AndroidImportance: { DEFAULT: 5, HIGH: 6, MAX: 7 },
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  getPermissionsAsync: vi.fn(async () => permisoPush('granted')),
  requestPermissionsAsync: vi.fn(async (_permisos?: unknown) => permisoPush('granted')),
  getExpoPushTokenAsync: vi.fn(async (_opciones?: unknown) => ({
    type: 'expo',
    data: 'ExponentPushToken[test]',
  })),
  addPushTokenListener: vi.fn((_listener: (token: unknown) => void) => ({ remove: vi.fn() })),
  setNotificationChannelAsync: vi.fn(async (_id: string, _canal: unknown) => null),
  setNotificationCategoryAsync: vi.fn(
    async (_id: string, _acciones: unknown[], _opciones?: unknown) => ({}),
  ),
  setNotificationHandler: vi.fn((_manejador: unknown) => undefined),
  addNotificationResponseReceivedListener: vi.fn((_listener: (r: unknown) => void) => ({
    remove: vi.fn(),
  })),
  getLastNotificationResponse: vi.fn((): unknown => null),
  clearLastNotificationResponse: vi.fn(),
  dismissNotificationAsync: vi.fn(async (_id: string) => undefined),
  setBadgeCountAsync: vi.fn(async (_n: number) => true),
  scheduleNotificationAsync: vi.fn(async (_peticion: unknown) => 'local-1'),
  registerTaskAsync: vi.fn(async (_tarea: string) => null),
};

export const taskManager = {
  defineTask: vi.fn((_nombre: string, _tarea: unknown) => undefined),
};

/** `expoConfig.extra.eas.projectId`: los tests que registran el token lo rellenan. */
export const expoConstants = {
  default: {
    expoConfig: { extra: {} as Record<string, unknown> },
    easConfig: null as { projectId?: string } | null,
  },
};

export const expoRoot = {
  isRunningInExpoGo: vi.fn(() => false),
  registerRootComponent: vi.fn(),
};

/** Valores por defecto de los mocks del push (se restauran antes de cada test). */
export function resetPushMocks() {
  expoNotifications.getPermissionsAsync.mockImplementation(async () => permisoPush('granted'));
  expoNotifications.requestPermissionsAsync.mockImplementation(async () => permisoPush('granted'));
  expoNotifications.getExpoPushTokenAsync.mockImplementation(async () => ({
    type: 'expo',
    data: 'ExponentPushToken[test]',
  }));
  expoNotifications.getLastNotificationResponse.mockImplementation(() => null);
  expoRoot.isRunningInExpoGo.mockImplementation(() => false);
  expoConstants.default.expoConfig.extra = {};
  expoConstants.default.easConfig = null;
  expoLinking.getInitialURL.mockImplementation(async () => null);
}

// ---------------------------------------------------------------------------------------
// Almacenamiento, red y medios
// ---------------------------------------------------------------------------------------

export const memoryStorage = new Map<string, string>();
export const asyncStorage = {
  default: {
    getItem: vi.fn(async (key: string) => memoryStorage.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => void memoryStorage.set(key, value)),
    removeItem: vi.fn(async (key: string) => void memoryStorage.delete(key)),
    getAllKeys: vi.fn(async () => [...memoryStorage.keys()]),
    multiRemove: vi.fn(async (keys: readonly string[]) => {
      for (const k of keys) memoryStorage.delete(k);
    }),
  },
};

/** AsyncStorage vacío antes de cada test (la caché y la cola no pasan de un test a otro). */
export function resetAsyncStorage() {
  memoryStorage.clear();
}

// ---------------------------------------------------------------------------------------
// Cifrado de la caché y la cola (expo-crypto y expo-secure-store, BL-22)
// ---------------------------------------------------------------------------------------

type BinaryInput = string | Uint8Array | ArrayBuffer;
const aBuffer = (x: BinaryInput): Buffer =>
  typeof x === 'string'
    ? Buffer.from(x, 'base64')
    : Buffer.from(x instanceof ArrayBuffer ? new Uint8Array(x) : x);
const IV = 12;
const ETIQUETA = 16;

/** AES-GCM de verdad (`node:crypto`): nonce de 12 bytes, etiqueta de 16 y datos asociados. */
class AESEncryptionKeyMock {
  constructor(readonly bytesLlave: Buffer) {}
  get size() {
    return this.bytesLlave.length * 8;
  }
  static async generate(size = 256) {
    return new AESEncryptionKeyMock(nodeCrypto.randomBytes(size / 8));
  }
  static async import(entrada: string | Uint8Array, encoding?: 'hex' | 'base64') {
    const bytes =
      typeof entrada === 'string' ? Buffer.from(entrada, encoding) : Buffer.from(entrada);
    if (![16, 24, 32].includes(bytes.length)) throw new Error('Tamaño de llave no válido');
    return new AESEncryptionKeyMock(bytes);
  }
  async bytes() {
    return new Uint8Array(this.bytesLlave);
  }
  async encoded(encoding: 'hex' | 'base64') {
    return this.bytesLlave.toString(encoding);
  }
}

class AESSealedDataMock {
  constructor(readonly combinado: Buffer) {}
  static fromCombined(combinado: BinaryInput) {
    return new AESSealedDataMock(aBuffer(combinado));
  }
  async combined(encoding: 'bytes' | 'base64' = 'bytes') {
    return encoding === 'base64'
      ? this.combinado.toString('base64')
      : new Uint8Array(this.combinado);
  }
}

const algoritmo = (llave: AESEncryptionKeyMock) =>
  `aes-${llave.bytesLlave.length * 8}-gcm` as nodeCrypto.CipherGCMTypes;

export const expoCrypto = {
  AESKeySize: { AES128: 128, AES192: 192, AES256: 256 },
  AESEncryptionKey: AESEncryptionKeyMock,
  AESSealedData: AESSealedDataMock,
  aesEncryptAsync: vi.fn(
    async (
      texto: BinaryInput,
      llave: AESEncryptionKeyMock,
      opciones: { additionalData?: BinaryInput } = {},
    ) => {
      const iv = nodeCrypto.randomBytes(IV);
      const cifrador = nodeCrypto.createCipheriv(algoritmo(llave), llave.bytesLlave, iv);
      if (opciones.additionalData) cifrador.setAAD(aBuffer(opciones.additionalData));
      const cifrado = Buffer.concat([cifrador.update(aBuffer(texto)), cifrador.final()]);
      return new AESSealedDataMock(Buffer.concat([iv, cifrado, cifrador.getAuthTag()]));
    },
  ),
  aesDecryptAsync: vi.fn(
    async (
      sellado: AESSealedDataMock,
      llave: AESEncryptionKeyMock,
      opciones: { additionalData?: BinaryInput; output?: 'bytes' | 'base64' } = {},
    ) => {
      const datos = sellado.combinado;
      const descifrador = nodeCrypto.createDecipheriv(
        algoritmo(llave),
        llave.bytesLlave,
        datos.subarray(0, IV),
      );
      descifrador.setAuthTag(datos.subarray(datos.length - ETIQUETA));
      if (opciones.additionalData) descifrador.setAAD(aBuffer(opciones.additionalData));
      const claro = Buffer.concat([
        descifrador.update(datos.subarray(IV, datos.length - ETIQUETA)),
        descifrador.final(),
      ]);
      return opciones.output === 'base64' ? claro.toString('base64') : new Uint8Array(claro);
    },
  ),
};

/** Almacén seguro del sistema (Keystore / llavero) en memoria. */
export const memorySecureStore = new Map<string, string>();
export const secureStore = {
  AFTER_FIRST_UNLOCK: 0,
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  WHEN_UNLOCKED: 5,
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  getItemAsync: vi.fn(
    async (key: string, _opciones?: unknown) => memorySecureStore.get(key) ?? null,
  ),
  setItemAsync: vi.fn(
    async (key: string, value: string, _opciones?: unknown) =>
      void memorySecureStore.set(key, value),
  ),
  deleteItemAsync: vi.fn(async (key: string) => void memorySecureStore.delete(key)),
};

/** Almacén seguro vacío antes de cada test (`vitest.setup.ts` olvida también la llave en memoria). */
export function resetSecureStore() {
  memorySecureStore.clear();
}

export const netInfo = {
  default: {
    fetch: vi.fn(async () => ({ isConnected: true, isInternetReachable: true })),
    addEventListener: vi.fn(() => () => undefined),
  },
};

export const imagePicker = {
  requestCameraPermissionsAsync: vi.fn(async () => ({ granted: true })),
  requestMediaLibraryPermissionsAsync: vi.fn(async () => ({ granted: true })),
  launchCameraAsync: vi.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file:///camara.jpg' }],
  })),
  launchImageLibraryAsync: vi.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file:///galeria.jpg' }],
  })),
};

export const manipulatorContext = {
  resize: vi.fn(),
  renderAsync: vi.fn(async () => ({
    saveAsync: vi.fn(async () => ({ uri: 'file:///comprimida.jpg' })),
  })),
};
manipulatorContext.resize.mockImplementation(() => manipulatorContext);

export const imageManipulator = {
  ImageManipulator: { manipulate: vi.fn(() => manipulatorContext) },
  SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
};

// ---------------------------------------------------------------------------------------
// react-native-svg y selector de fecha
// ---------------------------------------------------------------------------------------

function svgElement(name: string) {
  function SvgElement({ children, ...rest }: AnyProps) {
    return React.createElement(name, rest, children);
  }
  SvgElement.displayName = name;
  return SvgElement;
}

export const reactNativeSvg = {
  default: svgElement('Svg'),
  Svg: svgElement('Svg'),
  G: svgElement('G'),
  Path: svgElement('Path'),
  Rect: svgElement('Rect'),
  Circle: svgElement('Circle'),
  Line: svgElement('Line'),
  // test-renderer solo admite texto dentro de un host `Text`.
  Text: ({ children, ...rest }: AnyProps) =>
    React.createElement('Text', { ...rest, svgText: true }, children),
};

// ---------------------------------------------------------------------------------------
// Gráficas (react-native-gifted-charts) y compartir (view-shot, expo-sharing, expo-print)
// ---------------------------------------------------------------------------------------

/** Cada gráfica es un host con sus datos en props, para comprobar qué se pinta. */
function chartMock(name: string) {
  function Chart(props: AnyProps) {
    return React.createElement(name, { chartData: props.data });
  }
  Chart.displayName = name;
  return Chart;
}

export const giftedCharts = {
  BarChart: chartMock('BarChart'),
  LineChart: chartMock('LineChart'),
  PieChart: chartMock('PieChart'),
};

export const viewShot = {
  captureRef: vi.fn(async () => 'file:///cache/estadisticas.png'),
};

export const expoSharing = {
  isAvailableAsync: vi.fn(async () => true),
  shareAsync: vi.fn(async () => undefined),
};

export const expoPrint = {
  printToFileAsync: vi.fn(async () => ({
    uri: 'file:///cache/estadisticas.pdf',
    numberOfPages: 1,
  })),
};

// ---------------------------------------------------------------------------------------
// expo-file-system (documentos médicos, Fase 10): ficheros en memoria
// ---------------------------------------------------------------------------------------

type ParteRuta = string | { uri: string };
const unirRuta = (partes: readonly ParteRuta[]) =>
  partes
    .map((p, i) => {
      const s = typeof p === 'string' ? p : p.uri;
      return i === 0 ? s.replace(/\/+$/, '') : s.replace(/^\/+|\/+$/g, '');
    })
    .join('/');

/** Estado de los ficheros simulados; `resetFileSystemMocks` lo restaura antes de cada test. */
export const fileSystemMock = {
  tamanos: new Map<string, number>(),
  carpetas: new Set<string>(),
  carpetasBorradas: [] as string[],
  bytes: vi.fn(async (_uri: string) => new Uint8Array([1, 2, 3])),
  /** Contenido escrito con `File.write`, por URI. */
  escritos: new Map<string, string>(),
  canPreview: vi.fn(async (_uri: string, _opciones?: unknown) => true),
  preview: vi.fn(async (_uri: string, _opciones?: unknown) => undefined),
};

class MockFile {
  readonly uri: string;
  constructor(...partes: ParteRuta[]) {
    this.uri = unirRuta(partes);
  }
  get name() {
    return decodeURIComponent(this.uri.split('/').pop() ?? '');
  }
  get size() {
    return fileSystemMock.tamanos.get(this.uri) ?? 1024;
  }
  get type() {
    return this.uri.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg';
  }
  get exists() {
    return true;
  }
  bytes() {
    return fileSystemMock.bytes(this.uri);
  }
  create(_opciones?: unknown) {
    fileSystemMock.escritos.set(this.uri, '');
  }
  async write(contenido: string) {
    fileSystemMock.escritos.set(this.uri, contenido);
  }
  canPreview(opciones?: unknown) {
    return fileSystemMock.canPreview(this.uri, opciones);
  }
  preview(opciones?: unknown) {
    return fileSystemMock.preview(this.uri, opciones);
  }
  static downloadFileAsync = vi.fn(async (_url: string, destino: MockFile) => destino);
  static pickFileAsync = vi.fn(
    async (): Promise<
      { canceled: false; result: MockFile } | { canceled: true; result: null }
    > => ({
      canceled: false,
      result: new MockFile('file:///docs/informe_medico.pdf'),
    }),
  );
}

class MockDirectory {
  readonly uri: string;
  constructor(...partes: ParteRuta[]) {
    this.uri = unirRuta(partes);
  }
  get exists() {
    return fileSystemMock.carpetas.has(this.uri);
  }
  create() {
    fileSystemMock.carpetas.add(this.uri);
  }
  delete() {
    fileSystemMock.carpetas.delete(this.uri);
    fileSystemMock.carpetasBorradas.push(this.uri);
  }
}

export const expoFileSystem = {
  File: MockFile,
  Directory: MockDirectory,
  Paths: {
    get cache() {
      return new MockDirectory('file:///cache');
    },
  },
};

export function resetFileSystemMocks() {
  fileSystemMock.tamanos.clear();
  fileSystemMock.escritos.clear();
  fileSystemMock.carpetas.clear();
  fileSystemMock.carpetasBorradas.length = 0;
  fileSystemMock.bytes.mockReset().mockImplementation(async () => new Uint8Array([1, 2, 3]));
  fileSystemMock.canPreview.mockReset().mockImplementation(async () => true);
  fileSystemMock.preview.mockReset().mockImplementation(async () => undefined);
  MockFile.downloadFileAsync
    .mockReset()
    .mockImplementation(async (_url: string, destino: MockFile) => destino);
  MockFile.pickFileAsync.mockReset().mockImplementation(async () => ({
    canceled: false,
    result: new MockFile('file:///docs/informe_medico.pdf'),
  }));
}

export const dateTimePickerAndroid = { open: vi.fn(), dismiss: vi.fn() };

export const dateTimePicker = {
  default: ({ testID, ...rest }: AnyProps) =>
    React.createElement('DateTimePicker', { testID, ...rest }),
  DateTimePickerAndroid: dateTimePickerAndroid,
};

// ---------------------------------------------------------------------------------------
// react-native-calendars: un host por día marcado (pulsable) y botones de mes
// ---------------------------------------------------------------------------------------

function dateData(clave: string) {
  const [year = 0, month = 1, day = 1] = clave.split('-').map(Number);
  return { year, month, day, dateString: clave, timestamp: Date.UTC(year, month - 1, day) };
}

function mesSiguiente(clave: string, delta: number): string {
  const [year = 2026, month = 1] = clave.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

function calendarMock(name: string) {
  function CalendarMock({
    testID,
    markedDates,
    onDayPress,
    onMonthChange,
    current,
    ...rest
  }: AnyProps) {
    const marcados = (markedDates ?? {}) as Record<string, unknown>;
    const pulsar = onDayPress as ((d: ReturnType<typeof dateData>) => void) | undefined;
    const cambiarMes = onMonthChange as ((d: ReturnType<typeof dateData>) => void) | undefined;
    const actual = typeof current === 'string' ? current : '2026-01-01';
    return React.createElement(
      name,
      { testID, markedDates, current, ...rest },
      ...Object.keys(marcados).map((clave) =>
        React.createElement('CalendarDay', {
          key: clave,
          testID: `dia-${clave}`,
          marking: marcados[clave],
          onPress: () => pulsar?.(dateData(clave)),
        }),
      ),
      React.createElement('CalendarArrow', {
        key: 'siguiente',
        testID: `${String(testID)}-mes-siguiente`,
        onPress: () => cambiarMes?.(dateData(mesSiguiente(actual, 1))),
      }),
    );
  }
  CalendarMock.displayName = name;
  return CalendarMock;
}

export const reactNativeCalendars = {
  Calendar: calendarMock('Calendar'),
  WeekCalendar: calendarMock('WeekCalendar'),
  CalendarProvider: ({ children, ...rest }: AnyProps) =>
    React.createElement('CalendarProvider', { testID: 'calendar-provider', ...rest }, children),
  LocaleConfig: { locales: {} as Record<string, unknown>, defaultLocale: '' },
};

// ---------------------------------------------------------------------------------------
// firebase/auth
// ---------------------------------------------------------------------------------------

export const mockCurrentUser = {
  uid: 'u-1',
  email: 'ana@test.local',
  emailVerified: true,
  getIdToken: vi.fn(async () => 'token'),
};

export const mockAuth: {
  currentUser: typeof mockCurrentUser | null;
  /** Idioma de los correos de Firebase Auth (`null` = el de la consola). */
  languageCode: string | null;
  authStateReady: () => Promise<void>;
} = {
  currentUser: mockCurrentUser,
  languageCode: null,
  authStateReady: async () => undefined,
};

export const firebaseAuth = {
  initializeAuth: vi.fn(() => mockAuth),
  getReactNativePersistence: vi.fn(() => ({ type: 'LOCAL' })),
  connectAuthEmulator: vi.fn(),
  onAuthStateChanged: vi.fn(() => vi.fn()),
  signInWithEmailAndPassword: vi.fn(async () => ({ user: mockCurrentUser })),
  createUserWithEmailAndPassword: vi.fn(async () => ({ user: mockCurrentUser })),
  sendEmailVerification: vi.fn(async () => undefined),
  sendPasswordResetEmail: vi.fn(async () => undefined),
  signOut: vi.fn(async () => undefined),
  reload: vi.fn(async () => undefined),
  updatePassword: vi.fn(async () => undefined),
  deleteUser: vi.fn(async () => undefined),
  reauthenticateWithCredential: vi.fn(async () => undefined),
  EmailAuthProvider: {
    credential: vi.fn((email: string, password: string) => ({ email, password })),
  },
};

// ---------------------------------------------------------------------------------------
// Biometría (expo-local-authentication, Fase 12)
// ---------------------------------------------------------------------------------------

/** Estado simulado del sensor; `resetLocalAuthMocks` lo restaura antes de cada test. */
export const localAuthMock = {
  hasHardware: vi.fn(async () => true),
  enrolled: vi.fn(async () => true),
  tipos: vi.fn(async (): Promise<number[]> => [1]),
  authenticate: vi.fn(
    async (
      _opciones?: unknown,
    ): Promise<{ success: true } | { success: false; error: string }> => ({ success: true }),
  ),
};

export const localAuthentication = {
  AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2, IRIS: 3 },
  hasHardwareAsync: () => localAuthMock.hasHardware(),
  isEnrolledAsync: () => localAuthMock.enrolled(),
  supportedAuthenticationTypesAsync: () => localAuthMock.tipos(),
  authenticateAsync: (opciones?: unknown) => localAuthMock.authenticate(opciones),
};

export function resetLocalAuthMocks() {
  localAuthMock.hasHardware.mockReset().mockImplementation(async () => true);
  localAuthMock.enrolled.mockReset().mockImplementation(async () => true);
  localAuthMock.tipos.mockReset().mockImplementation(async () => [1]);
  localAuthMock.authenticate.mockReset().mockImplementation(async () => ({ success: true }));
}
