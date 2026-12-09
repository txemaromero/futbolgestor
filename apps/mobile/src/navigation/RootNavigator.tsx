import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  type Theme as NavTheme,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as Linking from 'expo-linking';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ClubOnboardingScreen } from '../auth/ClubOnboardingScreen';
import { CreateClubScreen } from '../auth/CreateClubScreen';
import { ForgotPasswordScreen } from '../auth/ForgotPasswordScreen';
import { JoinClubScreen } from '../auth/JoinClubScreen';
import { LockedProfileScreen } from '../auth/LockedProfileScreen';
import { LoginScreen } from '../auth/LoginScreen';
import { ProfileCompletionScreen } from '../auth/ProfileCompletionScreen';
import { RegisterScreen } from '../auth/RegisterScreen';
import { VerifyEmailScreen } from '../auth/VerifyEmailScreen';
import { useSessionGate } from '../contexts/ClubContext';
import { useNotifications } from '../contexts/NotificationContext';
import { usePush } from '../contexts/PushContext';
import type { SessionGate } from '../domain/auth/session';
import { parsearUrlNotificacion, type EnlaceNotificacion } from '../domain/bandeja';
import { useI18n } from '../i18n';
import { BandejaScreen } from '../shared/bandeja/BandejaScreen';
import { LegalScreen } from '../shared/legal/LegalScreen';
import { InlineNotification, LoadingState } from '../ui/components';
import { useTheme } from '../ui/theme';
import { spacing, type Palette } from '../ui/tokens';
import { SignedInPanel } from './SignedInPanel';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

const PREFIJOS = [Linking.createURL('/'), 'futbolgestor://'];

/**
 * Deep links (`futbolgestor://…`, §12). Los de una entidad (`futbolgestor://n/{club}/{tipo}/{uid}`,
 * los mismos que llevan los push) no se resuelven como ruta: pasan a `PushContext`, que los abre
 * cuando la sesión está lista, cambiando de club o de rol si hace falta (ADR-0062).
 */
export function crearLinking(abrirEnlace: (enlace: EnlaceNotificacion) => void) {
  const interceptar = (url: string | null) => {
    const enlace = url ? parsearUrlNotificacion(url) : null;
    if (enlace) abrirEnlace(enlace);
    return enlace !== null;
  };
  return {
    prefixes: PREFIJOS,
    async getInitialURL() {
      const url = await Linking.getInitialURL();
      return interceptar(url) ? null : url;
    },
    subscribe(listener: (url: string) => void) {
      const sub = Linking.addEventListener('url', ({ url }) => {
        if (!interceptar(url)) listener(url);
      });
      return () => sub.remove();
    },
  };
}

function SplashScreen() {
  const { t } = useI18n();
  return <LoadingState label={t('common.loading')} testID="screen-splash" />;
}

const LockedPending = () => <LockedProfileScreen kind="pendiente" />;
const LockedRejected = () => <LockedProfileScreen kind="rechazada" />;
const LockedBlocked = () => <LockedProfileScreen kind="bloqueado" />;

/** Pantallas disponibles en cada subestado de la sesión (§8.1). */
function screensFor(gate: SessionGate, t: ReturnType<typeof useI18n>['t'], palette: Palette) {
  const back = { headerShown: true, title: '', headerBackTitle: t('common.back') };
  switch (gate) {
    case 'restoring':
    case 'cargando':
      return <Stack.Screen name="Splash" component={SplashScreen} />;
    case 'signed_out':
    case 'signing_in':
      return (
        <>
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="Register" component={RegisterScreen} options={back} />
          <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} options={back} />
        </>
      );
    case 'email_no_verificado':
      return <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} />;
    case 'sin_club':
      return (
        <>
          <Stack.Screen name="ClubOnboarding" component={ClubOnboardingScreen} />
          <Stack.Screen name="CreateClub" component={CreateClubScreen} options={back} />
          <Stack.Screen name="JoinClub" component={JoinClubScreen} options={back} />
        </>
      );
    case 'pendiente_aprobacion':
      return <Stack.Screen name="Locked" component={LockedPending} />;
    case 'solicitud_rechazada':
      return <Stack.Screen name="Locked" component={LockedRejected} />;
    case 'bloqueado':
      return <Stack.Screen name="Locked" component={LockedBlocked} />;
    case 'perfil_incompleto':
      return (
        <>
          <Stack.Screen name="ProfileCompletion" component={ProfileCompletionScreen} />
          <Stack.Screen name="Legal" component={LegalScreen} options={back} />
        </>
      );
    case 'listo':
      return (
        <>
          <Stack.Screen name="Main" component={SignedInPanel} />
          <Stack.Screen
            name="Bandeja"
            component={BandejaScreen}
            options={{
              ...back,
              title: t('bandeja.titulo'),
              // Cabecera de marca, como la del panel: la barra de estado es clara en los dos temas.
              headerStyle: { backgroundColor: palette.brand },
              headerTintColor: palette.onBrand,
            }}
          />
          <Stack.Screen name="Legal" component={LegalScreen} options={back} />
        </>
      );
  }
}

/** Área de avisos inline (`activeNotification`, §12) superpuesta a todas las pantallas. */
function NotificationArea() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { activeNotification, dismissNotification } = useNotifications();
  if (!activeNotification) return null;
  return (
    <View pointerEvents="box-none" style={[styles.notification, { top: insets.top + spacing.xs }]}>
      <InlineNotification
        testID="active-notification"
        kind={activeNotification.kind}
        message={t(activeNotification.messageKey, activeNotification.params)}
        onDismiss={dismissNotification}
        dismissLabel={t('notifications.dismiss')}
      />
    </View>
  );
}

export function RootNavigator() {
  const { t } = useI18n();
  const gate = useSessionGate();
  const { palette, scheme } = useTheme();
  const { abrirEnlace } = usePush();
  const linking = useMemo(() => crearLinking(abrirEnlace), [abrirEnlace]);
  const navTheme = useMemo<NavTheme>(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: palette.primary,
        background: palette.background,
        card: palette.surface,
        text: palette.text,
        border: palette.border,
      },
    };
  }, [palette, scheme]);

  return (
    <View style={styles.fill}>
      <NavigationContainer theme={navTheme} linking={linking}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          {screensFor(gate, t, palette)}
        </Stack.Navigator>
      </NavigationContainer>
      <NotificationArea />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  notification: { position: 'absolute', left: spacing.sm, right: spacing.sm },
});
