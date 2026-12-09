// En React Native, Metro resuelve `firebase/auth` al build de React Native (condición
// `react-native` de @firebase/auth), que exporta `getReactNativePersistence`. Los tipos
// públicos de `firebase/auth` no lo declaran, así que se añade aquí (ADR-0020).
import type { Persistence, ReactNativeAsyncStorage } from 'firebase/auth';

declare module 'firebase/auth' {
  export function getReactNativePersistence(storage: ReactNativeAsyncStorage): Persistence;
}
