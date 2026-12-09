/**
 * Mock ESTRICTO de `react-native` para Vitest (§15).
 *
 * Vitest no puede ejecutar el código Flow de React Native, así que `react-native` se
 * resuelve a este módulo por dos vías (ver ADR-0006):
 *  - `resolve.alias` de Vite, para el código de la app y los tests (transformado por Vite);
 *  - un hook de resolución de Node (`test/setup/register-rn-mock.ts`), para los `require()`
 *    de librerías externalizadas como @testing-library/react-native.
 *
 * Los componentes renderizan *host components* con los nombres que espera RNTL 14
 * (`View`, `Text`, `TextInput`, `Image`, `RCTSwitch`, `RCTScrollView`, `Modal`).
 * Los contenedores lanzan «Text must be within <Text>» si reciben texto crudo, igual que
 * un dispositivo real.
 *
 * Restricciones: solo sintaxis TypeScript «borrable» (Node lo carga con type stripping)
 * y sin JSX. No importa `vitest`: los tests espían con `vi.spyOn(Alert, 'alert')`, etc.
 */
import * as React from 'react';

type AnyProps = Record<string, unknown> & { children?: React.ReactNode };
type Listener = (...args: unknown[]) => void;
type ColorScheme = 'light' | 'dark';
type PlatformOS = 'ios' | 'android';

export const TEXT_OUTSIDE_TEXT_ERROR = 'Text must be within <Text>';

// --------------------------------------------------------------------------------------
// Estado controlable desde los tests
// --------------------------------------------------------------------------------------

const mockState = {
  colorScheme: 'light' as ColorScheme,
  window: { width: 390, height: 844, scale: 3, fontScale: 1 },
};

const subscription = () => ({ remove: () => undefined });

// --------------------------------------------------------------------------------------
// Validación de texto crudo
// --------------------------------------------------------------------------------------

function assertNoRawText(componentName: string, children: unknown): void {
  React.Children.forEach(children as React.ReactNode, (child) => {
    if (typeof child === 'string' || typeof child === 'number') {
      throw new Error(
        `${TEXT_OUTSIDE_TEXT_ERROR}: se encontró "${String(child)}" dentro de <${componentName}>`,
      );
    }
    if (React.isValidElement(child) && child.type === React.Fragment) {
      assertNoRawText(componentName, (child.props as AnyProps).children);
    }
  });
}

function createContainer(displayName: string, hostName: string = displayName) {
  function Container(props: AnyProps) {
    assertNoRawText(displayName, props.children);
    return React.createElement(hostName, props);
  }
  Container.displayName = displayName;
  return Container;
}

function createLeaf(displayName: string, hostName: string = displayName) {
  function Leaf(props: AnyProps) {
    return React.createElement(hostName, props);
  }
  Leaf.displayName = displayName;
  return Leaf;
}

// --------------------------------------------------------------------------------------
// Componentes
// --------------------------------------------------------------------------------------

export const View = createContainer('View');
export const SafeAreaView = createContainer('SafeAreaView', 'View');
export const KeyboardAvoidingView = createContainer('KeyboardAvoidingView', 'View');
export const ImageBackground = createContainer('ImageBackground', 'View');

export function Text(props: AnyProps) {
  return React.createElement('Text', props);
}

export const TextInput = createLeaf('TextInput');
export const Image = createLeaf('Image');
export const ActivityIndicator = createLeaf('ActivityIndicator');
export const Switch = createLeaf('Switch', 'RCTSwitch');
export const RefreshControl = createLeaf('RefreshControl');

export function ScrollView(props: AnyProps) {
  const { children, contentContainerStyle, ...rest } = props;
  assertNoRawText('ScrollView', children);
  return React.createElement(
    'RCTScrollView',
    rest,
    React.createElement('View', { style: contentContainerStyle }, children),
  );
}

interface PressState {
  pressed: boolean;
  hovered: boolean;
}

/** Pressable/Touchable*: host `View` con `onPress`; deshabilitado → no acepta el toque. */
function createPressable(displayName: string) {
  function PressableMock(props: AnyProps) {
    const { children, style, disabled, onPress, onLongPress, onPressIn, onPressOut, ...rest } =
      props;
    const state: PressState = { pressed: false, hovered: false };
    const resolvedChildren =
      typeof children === 'function'
        ? (children as (s: PressState) => React.ReactNode)(state)
        : children;
    const resolvedStyle =
      typeof style === 'function' ? (style as (s: PressState) => unknown)(state) : style;
    assertNoRawText(displayName, resolvedChildren);
    const isDisabled = disabled === true;
    const accessibilityState = {
      ...((rest.accessibilityState as Record<string, unknown> | undefined) ?? {}),
      disabled: isDisabled,
    };
    return React.createElement(
      'View',
      {
        accessible: true,
        ...rest,
        style: resolvedStyle,
        accessibilityState,
        onStartShouldSetResponder: () => !isDisabled,
        onPress: isDisabled ? undefined : onPress,
        onLongPress: isDisabled ? undefined : onLongPress,
        onPressIn: isDisabled ? undefined : onPressIn,
        onPressOut: isDisabled ? undefined : onPressOut,
      },
      resolvedChildren,
    );
  }
  PressableMock.displayName = displayName;
  return PressableMock;
}

export const Pressable = createPressable('Pressable');
export const TouchableOpacity = createPressable('TouchableOpacity');
export const TouchableHighlight = createPressable('TouchableHighlight');
export const TouchableWithoutFeedback = createPressable('TouchableWithoutFeedback');

export function Modal(props: AnyProps) {
  const { visible = true, children, ...rest } = props;
  if (visible === false) return null;
  assertNoRawText('Modal', children);
  return React.createElement('Modal', { ...rest, visible }, children);
}

type Slot = React.ComponentType | React.ReactElement | null | undefined;

function renderSlot(slot: unknown): React.ReactNode {
  if (slot == null) return null;
  if (React.isValidElement(slot)) return slot;
  return React.createElement(slot as React.ComponentType);
}

interface FlatListProps<T> extends AnyProps {
  data?: readonly T[] | null;
  renderItem?: (info: { item: T; index: number; separators: Record<string, Listener> }) => unknown;
  keyExtractor?: (item: T, index: number) => string;
  ListHeaderComponent?: Slot;
  ListFooterComponent?: Slot;
  ListEmptyComponent?: Slot;
  contentContainerStyle?: unknown;
}

const noopSeparators: Record<string, Listener> = {
  highlight: () => undefined,
  unhighlight: () => undefined,
  updateProps: () => undefined,
};

export function FlatList<T>(props: FlatListProps<T>) {
  const {
    data,
    renderItem,
    keyExtractor,
    ListHeaderComponent,
    ListFooterComponent,
    ListEmptyComponent,
    contentContainerStyle,
    ...rest
  } = props;
  const items = data ?? [];
  const rendered = items.map((item, index) =>
    React.createElement(
      React.Fragment,
      { key: keyExtractor ? keyExtractor(item, index) : String(index) },
      (renderItem?.({ item, index, separators: noopSeparators }) ?? null) as React.ReactNode,
    ),
  );
  return React.createElement(
    'RCTScrollView',
    rest,
    React.createElement(
      'View',
      { style: contentContainerStyle },
      renderSlot(ListHeaderComponent),
      items.length === 0 ? renderSlot(ListEmptyComponent) : rendered,
      renderSlot(ListFooterComponent),
    ),
  );
}

interface Section<T> {
  title?: string;
  data: readonly T[];
  key?: string;
}

interface SectionListProps<T> extends AnyProps {
  sections: readonly Section<T>[];
  renderItem?: (info: { item: T; index: number; section: Section<T> }) => unknown;
  renderSectionHeader?: (info: { section: Section<T> }) => unknown;
  keyExtractor?: (item: T, index: number) => string;
  ListEmptyComponent?: Slot;
}

export function SectionList<T>(props: SectionListProps<T>) {
  const { sections, renderItem, renderSectionHeader, keyExtractor, ListEmptyComponent, ...rest } =
    props;
  const content =
    sections.length === 0
      ? renderSlot(ListEmptyComponent)
      : sections.map((section, sectionIndex) =>
          React.createElement(
            React.Fragment,
            { key: section.key ?? section.title ?? String(sectionIndex) },
            (renderSectionHeader?.({ section }) ?? null) as React.ReactNode,
            section.data.map((item, index) =>
              React.createElement(
                React.Fragment,
                { key: keyExtractor ? keyExtractor(item, index) : String(index) },
                (renderItem?.({ item, index, section }) ?? null) as React.ReactNode,
              ),
            ),
          ),
        );
  return React.createElement('RCTScrollView', rest, React.createElement('View', null, content));
}

export function StatusBar(): null {
  return null;
}
StatusBar.setBarStyle = (_style: string) => undefined;
StatusBar.setHidden = (_hidden: boolean) => undefined;

// --------------------------------------------------------------------------------------
// APIs
// --------------------------------------------------------------------------------------

type StyleValue = Record<string, unknown> | readonly StyleValue[] | false | null | undefined;

function flatten(style: unknown): Record<string, unknown> | undefined {
  if (!style) return undefined;
  if (Array.isArray(style)) {
    return style.reduce<Record<string, unknown>>(
      (acc, item: StyleValue) => ({ ...acc, ...(flatten(item) ?? {}) }),
      {},
    );
  }
  if (typeof style === 'object') return style as Record<string, unknown>;
  return undefined;
}

const absoluteFill = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } as const;

export const StyleSheet = {
  create: <T,>(styles: T): T => styles,
  flatten,
  compose: (a: unknown, b: unknown) => (a && b ? [a, b] : (a ?? b)),
  hairlineWidth: 1,
  absoluteFill,
  absoluteFillObject: absoluteFill,
};

export const Platform = {
  OS: 'ios' as PlatformOS,
  Version: 18,
  isTesting: true,
  select<T>(spec: { ios?: T; android?: T; native?: T; default?: T }): T | undefined {
    const value = Platform.OS === 'ios' ? spec.ios : spec.android;
    return value ?? spec.native ?? spec.default;
  },
};

export const Dimensions = {
  get: (_dim: 'window' | 'screen') => ({ ...mockState.window }),
  addEventListener: (_type: string, _handler: Listener) => subscription(),
};

export function useWindowDimensions() {
  return { ...mockState.window };
}

export const PixelRatio = {
  get: () => mockState.window.scale,
  getFontScale: () => mockState.window.fontScale,
  getPixelSizeForLayoutSize: (size: number) => Math.round(size * mockState.window.scale),
  roundToNearestPixel: (size: number) => size,
};

export const Appearance = {
  getColorScheme: (): ColorScheme => mockState.colorScheme,
  setColorScheme: (scheme: ColorScheme | null | undefined) => {
    mockState.colorScheme = scheme ?? 'light';
  },
  addChangeListener: (_listener: Listener) => subscription(),
};

export function useColorScheme(): ColorScheme {
  return mockState.colorScheme;
}

export const Alert = {
  alert: (_title: string, _message?: string, _buttons?: unknown, _options?: unknown) => undefined,
  prompt: (_title: string, _message?: string, _buttons?: unknown) => undefined,
};

export const Linking = {
  openURL: async (_url: string) => true,
  canOpenURL: async (_url: string) => true,
  getInitialURL: async (): Promise<string | null> => null,
  openSettings: async () => undefined,
  addEventListener: (_type: string, _handler: Listener) => subscription(),
};

export const Keyboard = {
  dismiss: () => undefined,
  isVisible: () => false,
  addListener: (_event: string, _listener: Listener) => subscription(),
};

type EstadoApp = 'active' | 'background' | 'inactive';
const appStateListeners = new Set<(estado: EstadoApp) => void>();

export const AppState = {
  currentState: 'active' as EstadoApp,
  addEventListener: (_type: string, listener: (estado: EstadoApp) => void) => {
    appStateListeners.add(listener);
    return { remove: () => appStateListeners.delete(listener) };
  },
};

export const BackHandler = {
  addEventListener: (_type: string, _handler: () => boolean | null | undefined) => subscription(),
  exitApp: () => undefined,
};

export const I18nManager = {
  isRTL: false,
  doLeftAndRightSwapInRTL: true,
  allowRTL: (_allow: boolean) => undefined,
  forceRTL: (_force: boolean) => undefined,
  swapLeftAndRightInRTL: (_swap: boolean) => undefined,
  getConstants: () => ({ isRTL: false, doLeftAndRightSwapInRTL: true }),
};

export const AccessibilityInfo = {
  isScreenReaderEnabled: async () => false,
  isReduceMotionEnabled: async () => false,
  isBoldTextEnabled: async () => false,
  announceForAccessibility: (_message: string) => undefined,
  addEventListener: (_event: string, _handler: Listener) => subscription(),
};

export const Vibration = { vibrate: (_pattern?: unknown) => undefined, cancel: () => undefined };

export const Share = {
  share: async (_content: unknown, _options?: unknown) => ({ action: 'sharedAction' }),
  sharedAction: 'sharedAction' as const,
  dismissedAction: 'dismissedAction' as const,
};

export const LayoutAnimation = {
  configureNext: (_config: unknown) => undefined,
  Presets: { easeInEaseOut: {}, linear: {}, spring: {} },
};

export const Easing = {
  linear: (t: number) => t,
  ease: (t: number) => t,
  in: (fn: (t: number) => number) => fn,
  out: (fn: (t: number) => number) => fn,
  inOut: (fn: (t: number) => number) => fn,
  bezier: () => (t: number) => t,
};

class AnimatedValue {
  private value: number;
  constructor(value: number) {
    this.value = value;
  }
  setValue(value: number) {
    this.value = value;
  }
  getValue() {
    return this.value;
  }
  interpolate(_config: unknown) {
    return this;
  }
  addListener(_listener: Listener) {
    return 'listener';
  }
  removeAllListeners() {
    return undefined;
  }
}

const animation = (value?: AnimatedValue, toValue?: number) => ({
  start: (callback?: (result: { finished: boolean }) => void) => {
    if (value && typeof toValue === 'number') value.setValue(toValue);
    callback?.({ finished: true });
  },
  stop: () => undefined,
  reset: () => undefined,
});

export const Animated = {
  Value: AnimatedValue,
  View,
  Text,
  Image,
  ScrollView,
  FlatList,
  timing: (value: AnimatedValue, config: { toValue: number }) => animation(value, config.toValue),
  spring: (value: AnimatedValue, config: { toValue: number }) => animation(value, config.toValue),
  parallel: (_animations: unknown[]) => animation(),
  sequence: (_animations: unknown[]) => animation(),
  loop: (_animation: unknown) => animation(),
  event: (_mapping: unknown, _config?: unknown) => () => undefined,
  createAnimatedComponent: <C,>(component: C): C => component,
};

export function useAnimatedValue(initial: number) {
  return React.useRef(new AnimatedValue(initial)).current;
}

export const DeviceEventEmitter = {
  addListener: (_event: string, _listener: Listener) => subscription(),
  emit: (_event: string, ..._args: unknown[]) => undefined,
};

export class NativeEventEmitter {
  addListener(_event: string, _listener: Listener) {
    return subscription();
  }
  removeAllListeners(_event: string) {
    return undefined;
  }
}

export const NativeModules: Record<string, unknown> = {};

export const TurboModuleRegistry = {
  get: (_name: string) => null,
  getEnforcing: (name: string) => {
    throw new Error(`TurboModule "${name}" no disponible en tests: mockea el módulo que lo usa`);
  },
};

export const LogBox = {
  ignoreLogs: (_patterns: unknown[]) => undefined,
  ignoreAllLogs: () => undefined,
};

export const AppRegistry = {
  registerComponent: (_key: string, _provider: unknown) => undefined,
};

export const processColor = (color: unknown) => color;

// --------------------------------------------------------------------------------------
// Controles para los tests (no existen en react-native real)
// --------------------------------------------------------------------------------------

export const __mockControls = {
  setColorScheme(scheme: ColorScheme) {
    mockState.colorScheme = scheme;
  },
  setPlatformOS(os: PlatformOS) {
    Platform.OS = os;
  },
  setWindow(window: Partial<typeof mockState.window>) {
    mockState.window = { ...mockState.window, ...window };
  },
  /** Cambia el estado de la app (primer plano, segundo plano) y avisa a los listeners. */
  emitAppState(estado: EstadoApp) {
    AppState.currentState = estado;
    appStateListeners.forEach((l) => l(estado));
  },
  reset() {
    AppState.currentState = 'active';
    appStateListeners.clear();
    mockState.colorScheme = 'light';
    mockState.window = { width: 390, height: 844, scale: 3, fontScale: 1 };
    Platform.OS = 'ios';
  },
};
