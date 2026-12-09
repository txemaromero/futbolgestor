import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useI18n } from '../../i18n';
import { PaseListaScreen } from '../asistencia/PaseListaScreen';
import { BienestarFormScreen } from '../bienestar/BienestarFormScreen';
import { BienestarResumenScreen } from '../bienestar/BienestarResumenScreen';
import { ConvocatoriaFormScreen } from '../convocatorias/ConvocatoriaFormScreen';
import { ConvocatoriaPanelScreen } from '../convocatorias/ConvocatoriaPanelScreen';
import { PartidoEnVivoScreen } from '../partido/PartidoEnVivoScreen';
import { CalendarScreen } from './CalendarScreen';
import { EventoDetalleScreen } from './EventoDetalleScreen';
import { EntrenamientoFormScreen, PartidoFormScreen } from './EventoFormScreens';
import { HistorialScreen } from './HistorialScreen';
import type { CalendarioStackParamList } from './navigation';

const Stack = createNativeStackNavigator<CalendarioStackParamList>();

/** Pestaña Calendario (§8.3) como pila: calendario, detalle, formularios e historial. */
export function CalendarioStack() {
  const { t } = useI18n();
  const secundaria = (title: string) => ({
    headerShown: true,
    headerBackTitle: t('common.back'),
    title,
  });
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="CalendarioHome" component={CalendarScreen} />
      <Stack.Screen
        name="EventoDetalle"
        component={EventoDetalleScreen}
        options={secundaria(t('calendar.title'))}
      />
      <Stack.Screen
        name="EntrenamientoForm"
        component={EntrenamientoFormScreen}
        options={secundaria(t('eventos.tipos.entrenamiento'))}
      />
      <Stack.Screen
        name="PartidoForm"
        component={PartidoFormScreen}
        options={secundaria(t('eventos.tipos.partido'))}
      />
      <Stack.Screen
        name="ConvocatoriaForm"
        component={ConvocatoriaFormScreen}
        options={secundaria(t('convocatorias.titulo'))}
      />
      <Stack.Screen
        name="ConvocatoriaPanel"
        component={ConvocatoriaPanelScreen}
        options={secundaria(t('convocatorias.titulo'))}
      />
      <Stack.Screen
        name="PaseLista"
        component={PaseListaScreen}
        options={secundaria(t('eventos.detalle.asistencia'))}
      />
      <Stack.Screen
        name="BienestarForm"
        component={BienestarFormScreen}
        options={secundaria(t('bienestar.titulo'))}
      />
      <Stack.Screen
        name="BienestarResumen"
        component={BienestarResumenScreen}
        options={secundaria(t('bienestar.titulo'))}
      />
      <Stack.Screen
        name="PartidoEnVivo"
        component={PartidoEnVivoScreen}
        options={secundaria(t('partido.titulo'))}
      />
      <Stack.Screen
        name="Historial"
        component={HistorialScreen}
        options={secundaria(t('eventos.calendario.historial'))}
      />
    </Stack.Navigator>
  );
}
