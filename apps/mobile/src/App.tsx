// Solo los cuatro pesos que usa el tema (RNF-001): el índice del paquete arrastra los 18 (~6 MB).
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from './contexts/AuthContext';
import { BloqueoProvider, useBloqueo } from './contexts/BloqueoContext';
import { ClubProvider, useSessionGate } from './contexts/ClubContext';
import { ConnectivityProvider } from './contexts/ConnectivityContext';
import { IntroduccionProvider } from './contexts/IntroduccionContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { PushProvider } from './contexts/PushContext';
import { RoleProvider } from './contexts/RoleContext';
import { I18nProvider, useI18n } from './i18n';
import { RootNavigator } from './navigation/RootNavigator';
import { BloqueoPantalla } from './shared/seguridad/BloqueoPantalla';
import { LoadingState } from './ui/components';
import { estiloBarraEstado, ThemeProvider, useTheme } from './ui/theme';

/**
 * Raíz de la app (§4): proveedores y máquina de estados de la sesión. Orden:
 * zona segura → i18n → Auth → club → rol → tema (preferencia del usuario) → notificaciones →
 * conectividad y cola offline (§13) → bloqueo con biometría (§14) → introducción de primer uso
 * (§10) → push (permiso, token y respuestas, §12) → navegador raíz, que decide la pantalla
 * según el subestado de la sesión. La pantalla de bloqueo tapa todo lo demás.
 */
export default function App() {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <AuthProvider>
          <ClubProvider>
            <RoleProvider>
              <UserPreferences>
                <NotificationProvider>
                  <ConnectivityProvider>
                    <BloqueoProvider>
                      <IntroduccionProvider>
                        <PushProvider>
                          <AppContent />
                        </PushProvider>
                      </IntroduccionProvider>
                    </BloqueoProvider>
                  </ConnectivityProvider>
                </NotificationProvider>
              </UserPreferences>
            </RoleProvider>
          </ClubProvider>
        </AuthProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}

/** Aplica el idioma y el tema elegidos en el perfil (`users.idioma`, `users.tema`). */
function UserPreferences({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const { setPreference } = useI18n();
  const idioma = profile ? profile.idioma : undefined;
  useEffect(() => {
    if (idioma !== undefined) setPreference(idioma);
  }, [idioma, setPreference]);
  return <ThemeProvider preference={profile?.tema ?? 'system'}>{children}</ThemeProvider>;
}

function AppContent() {
  const { t } = useI18n();
  const gate = useSessionGate();
  const { scheme } = useTheme();
  const { bloqueada } = useBloqueo();
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });
  return (
    <>
      {/* Con la app bloqueada, lo de debajo sigue montado pero oculto al lector de pantalla. */}
      <View
        style={styles.fill}
        importantForAccessibility={bloqueada ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={bloqueada}
      >
        {fontsLoaded ? <RootNavigator /> : <LoadingState label={t('common.loading')} />}
      </View>
      {bloqueada && fontsLoaded ? <BloqueoPantalla /> : null}
      <StatusBar style={estiloBarraEstado(gate === 'listo' || bloqueada, scheme)} />
    </>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
