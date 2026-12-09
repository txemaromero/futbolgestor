import { existsSync } from 'node:fs';

import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Configuración de Expo (CNG). Los identificadores nativos son configurables por entorno
 * para poder publicar con IDs propios sin tocar el código (ver docs/DEPLOY.md).
 *
 * - Permisos de cámara, fotos y Face ID con textos ES/EN (`locales/`).
 * - Notificaciones push (Fase 9): `expo-notifications` con el canal por defecto, el sonido de
 *   urgencia y el color del icono; necesitan un development build (`expo-dev-client`, perfil
 *   `development` de eas.json) y el ID del proyecto de EAS (`EXPO_PUBLIC_EAS_PROJECT_ID`).
 * - Versiones mínimas (RNF-003, ADR-0011): Android 10 (API 29) con `expo-build-properties`;
 *   iOS, la que impone el SDK.
 * - EAS Update (Fase 12, DEPLOY.md): canal por perfil de eas.json y `runtimeVersion` por versión
 *   de la app; sin ID de proyecto de EAS no hay URL de actualizaciones.
 * - Sin copia de seguridad de Android (ADR-0066): la caché offline y la cola no salen del
 *   dispositivo.
 * - Caché y cola cifradas (BL-22, ADR-0075): la llave va en el almacén seguro del sistema
 *   (`expo-secure-store`, que la excluye también de la transferencia entre dispositivos).
 */
const ANDROID_PACKAGE = process.env.APP_ANDROID_PACKAGE ?? 'com.futbolgestor.app';
const IOS_BUNDLE_ID = process.env.APP_IOS_BUNDLE_ID ?? 'com.futbolgestor.app';
const EAS_PROJECT_ID = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
/** Texto por defecto (es) de Face ID; `locales/en.json` lo traduce en iOS. */
const FACE_ID = 'futbolgestor usa Face ID para desbloquear la app si activas el bloqueo.';
/**
 * `google-services.json` del proyecto de Firebase (FCM V1, necesario para el push en Android):
 * la variable de tipo fichero de EAS `GOOGLE_SERVICES_JSON` o el fichero en `apps/mobile/`.
 * Sin él, la app funciona igual, pero Android no obtiene token de push (DEPLOY.md).
 */
const GOOGLE_SERVICES =
  process.env.GOOGLE_SERVICES_JSON ??
  (existsSync('./google-services.json') ? './google-services.json' : undefined);

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'futbolgestor',
  slug: 'futbolgestor',
  scheme: 'futbolgestor',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  runtimeVersion: { policy: 'appVersion' },
  ...(EAS_PROJECT_ID ? { updates: { url: `https://u.expo.dev/${EAS_PROJECT_ID}` } } : {}),
  ios: {
    supportsTablet: false,
    bundleIdentifier: IOS_BUNDLE_ID,
  },
  android: {
    package: ANDROID_PACKAGE,
    allowBackup: false,
    ...(GOOGLE_SERVICES ? { googleServicesFile: GOOGLE_SERVICES } : {}),
    adaptiveIcon: {
      backgroundColor: '#0B2A4A',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    favicon: './assets/favicon.png',
  },
  plugins: [
    'expo-localization',
    // Android 10+ (API 29), RNF-003.
    ['expo-build-properties', { android: { minSdkVersion: 29 } }],
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 200,
        resizeMode: 'contain',
        backgroundColor: '#0B2A4A',
        dark: { image: './assets/splash-icon.png', backgroundColor: '#0B2A4A' },
      },
    ],
    ['expo-local-authentication', { faceIDPermission: FACE_ID }],
    // El mismo texto: los dos plugins escriben el permiso de Face ID de iOS.
    ['expo-secure-store', { faceIDPermission: FACE_ID }],
    // Selector de fecha nativo (estilos de Android); lo sugiere `npx expo install`.
    '@react-native-community/datetimepicker',
    [
      'expo-image-picker',
      {
        // Texto por defecto (es); `locales/en.json` lo traduce en iOS.
        photosPermission:
          'futbolgestor accede a tus fotos para elegir tu foto de perfil y adjuntar documentos médicos.',
        cameraPermission:
          'futbolgestor usa la cámara para hacer tu foto de perfil y fotografiar documentos médicos.',
        microphonePermission: false,
      },
    ],
    [
      'expo-notifications',
      {
        color: '#0B2A4A',
        defaultChannel: 'default',
        // Cambios de última hora (§12): canal `urgente` en Android y `sound` del push en iOS.
        sounds: ['./assets/sounds/urgente.wav'],
      },
    ],
  ],
  locales: {
    es: './locales/es.json',
    en: './locales/en.json',
  },
  extra: {
    ...(EAS_PROJECT_ID ? { eas: { projectId: EAS_PROJECT_ID } } : {}),
  },
});
