import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import type { TabParamList } from '../coordinator/navigation';

/**
 * Rutas del stack raíz. Las pantallas disponibles dependen del subestado de la sesión
 * (§8.1): el navegador solo declara las del estado actual (patrón de flujo de auth de
 * React Navigation), así que no se puede «saltar» a una pantalla de otro estado.
 */
export type RootStackParamList = {
  Splash: undefined;
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
  VerifyEmail: undefined;
  ClubOnboarding: undefined;
  CreateClub: undefined;
  JoinClub: undefined;
  Locked: undefined;
  ProfileCompletion: undefined;
  Main: NavigatorScreenParams<TabParamList> | undefined;
  /** Bandeja de notificaciones (§12), sobre el panel. */
  Bandeja: undefined;
  /** Política de privacidad o términos de uso (§14): al completar el perfil y desde el Perfil. */
  Legal: { tipo: TipoLegal };
};

export type TipoLegal = 'privacidad' | 'terminos';

export type RootNavigation = NativeStackNavigationProp<RootStackParamList>;
