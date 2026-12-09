import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { View } from 'react-native';

import { GestionStack } from '../coordinator/GestionStack';
import type { TabParamList } from '../coordinator/navigation';
import { useIntroduccion } from '../contexts/IntroduccionContext';
import { useRole } from '../contexts/RoleContext';
import { TABS, type TabKey } from '../domain/roles';
import { EquipoActivoProvider } from '../entrenador/EquipoActivo';
import { useI18n } from '../i18n';
import { useDestinoNotificaciones } from '../shared/bandeja/useDestinoNotificaciones';
import { CalendarioStack } from '../shared/calendario/CalendarioStack';
import { IntroduccionScreen } from '../shared/introduccion/IntroduccionScreen';
import { ProfileScreen } from '../shared/perfil/ProfileScreen';
import { InicioTab } from '../shared/shell/InicioTab';
import { OfflineAviso } from '../shared/shell/OfflineAviso';
import { ShellHeader } from '../shared/shell/ShellHeader';
import { Icon, type IconName } from '../ui/components';
import { useTheme } from '../ui/theme';
import { fontFamily, touchTarget } from '../ui/tokens';

const Tab = createBottomTabNavigator<TabParamList>();

const TAB_ICON: Record<TabKey, IconName> = {
  inicio: 'home-outline',
  calendario: 'calendar-outline',
  gestion: 'grid-outline',
  perfil: 'person-circle-outline',
};

const TAB_SCREEN: Record<TabKey, () => React.JSX.Element> = {
  inicio: InicioTab,
  calendario: CalendarioStack,
  gestion: GestionStack,
  perfil: ProfileScreen,
};

/**
 * Panel con sesión iniciada (§8.9): barra inferior común Inicio · Calendario · Gestión ·
 * Perfil; el contenido depende del rol activo. Cambiar de rol remonta el panel (`key`) sin
 * cerrar sesión. Desde aquí se abren las notificaciones pendientes (`useDestinoNotificaciones`).
 * La primera vez con cada rol en el dispositivo, antes enseña la introducción (§10).
 */
export function SignedInPanel() {
  const { t } = useI18n();
  const { palette } = useTheme();
  const { activeRole } = useRole();
  const introduccion = useIntroduccion();

  if (introduccion.pendiente === null) {
    return <View style={{ flex: 1, backgroundColor: palette.brand }} testID="signed-in-cargando" />;
  }
  if (introduccion.pendiente && activeRole) return <IntroduccionScreen rol={activeRole} />;

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }} testID="signed-in-panel">
      <DestinoNotificaciones />
      <ShellHeader />
      <OfflineAviso />
      <EquipoActivoProvider>
        <Tab.Navigator
          key={activeRole ?? 'sin-rol'}
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarActiveTintColor: palette.onBrand,
            tabBarInactiveTintColor: palette.tabInactive,
            tabBarStyle: { backgroundColor: palette.brand, minHeight: touchTarget.field },
            tabBarLabelStyle: { fontFamily: fontFamily.semibold, fontSize: 12 },
            tabBarAccessibilityLabel: t(`shell.tabs.${route.name}`),
            tabBarButtonTestID: `tab-${route.name}`,
            tabBarIcon: ({ color, size }) => (
              <Icon name={TAB_ICON[route.name]} color={color} size={size} />
            ),
          })}
        >
          {TABS.map((tab) => (
            <Tab.Screen
              key={tab}
              name={tab}
              component={TAB_SCREEN[tab]}
              options={{ title: t(`shell.tabs.${tab}`) }}
            />
          ))}
        </Tab.Navigator>
      </EquipoActivoProvider>
    </View>
  );
}

/**
 * Notificaciones y deep links pendientes de abrir (§12): solo con el panel montado, así que
 * durante la introducción esperan en `PushContext`.
 */
function DestinoNotificaciones() {
  useDestinoNotificaciones();
  return null;
}
