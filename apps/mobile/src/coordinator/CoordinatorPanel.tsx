import { StyleSheet, View } from 'react-native';

import { porcentaje } from '../domain/coordinador/kpis';
import { useI18n } from '../i18n';
import { ActivarPushCard } from '../shared/bandeja/PushPermiso';
import {
  AppText,
  Button,
  Card,
  Escudo,
  InlineNotification,
  KitIcon,
  KpiCard,
  LoadingState,
  Screen,
  type IconName,
} from '../ui/components';
import { spacing } from '../ui/tokens';
import { useDashboardViewModel, type AccesoRapido } from './useDashboardViewModel';

const ACCESOS: { key: AccesoRapido; icon: IconName }[] = [
  { key: 'equipos', icon: 'people-outline' },
  { key: 'calendario', icon: 'calendar-outline' },
  { key: 'personas', icon: 'person-outline' },
  { key: 'solicitudes', icon: 'mail-unread-outline' },
];

const valor = (n: number | null | undefined) => (n === null || n === undefined ? '—' : String(n));

/** Inicio del coordinador (§8.2, §8.9): dashboard del club. Se carga de forma diferida. */
export default function CoordinatorPanel() {
  const { t } = useI18n();
  const { state, actions } = useDashboardViewModel();
  const k = state.kpis;
  const asistencia = k ? porcentaje(k.asistencia30d) : null;

  return (
    <Screen testID="panel-coordinador" edges={['left', 'right']}>
      <AppText variant="title" accessibilityRole="header">
        {t('panels.title.coordinador')}
      </AppText>
      <ActivarPushCard />
      {state.error ? (
        <InlineNotification kind="error" message={t(state.error)} testID="dashboard-error" />
      ) : null}

      <Card title={t('panels.blocks.kpisClub')} testID="block-kpisClub">
        {state.loading && !k ? (
          <LoadingState label={t('common.loading')} />
        ) : (
          <View style={styles.grid}>
            <KpiCard
              testID="kpi-equipos"
              icon="shirt-outline"
              label={t('coordinador.dashboard.kpis.equipos')}
              value={valor(k?.equiposActivos)}
              onPress={() => actions.abrir('equipos')}
            />
            <KpiCard
              testID="kpi-divisiones"
              icon="trophy-outline"
              label={t('coordinador.dashboard.kpis.divisiones')}
              value={valor(k?.divisionesEnCurso)}
            />
            <KpiCard
              testID="kpi-jugadores"
              icon="people-outline"
              label={t('coordinador.dashboard.kpis.jugadores')}
              value={valor(k?.jugadoresActivos)}
              onPress={() => actions.abrir('personas')}
            />
            <KpiCard
              testID="kpi-asistencia"
              icon="checkmark-done-outline"
              label={t('coordinador.dashboard.kpis.asistencia')}
              value={asistencia === null ? '—' : `${asistencia} %`}
            />
            <KpiCard
              testID="kpi-lesiones"
              onPress={() => actions.abrir('salud')}
              icon="medkit-outline"
              label={t('coordinador.dashboard.kpis.lesiones')}
              value={valor(k?.lesionesActivas)}
            />
            <KpiCard
              testID="kpi-solicitudes"
              icon="mail-unread-outline"
              label={t('coordinador.dashboard.kpis.solicitudes')}
              value={valor(k?.solicitudesPendientes)}
              onPress={() => actions.abrir('solicitudes')}
            />
          </View>
        )}
        {state.temporadaNombre ? null : (
          <AppText variant="caption" tone="muted">
            {t('coordinador.dashboard.sinTemporada')}
          </AppText>
        )}
      </Card>

      <Card title={t('panels.blocks.accesosRapidos')} testID="block-accesosRapidos">
        {ACCESOS.map((a) => (
          <Button
            key={a.key}
            testID={`btn-acceso-${a.key}`}
            variant="secondary"
            icon={a.icon}
            label={t(`coordinador.dashboard.accesos.${a.key}`)}
            onPress={() => actions.abrir(a.key)}
          />
        ))}
      </Card>

      <Card title={t('panels.blocks.identidadClub')} testID="block-identidadClub">
        <View style={styles.identidad}>
          <Escudo
            testID="escudo-club"
            nombre={state.club.nombreCorto || state.club.nombre}
            colores={state.club.equipaciones.principal}
            logoUrl={state.club.logoUrl}
            accessibilityLabel={t('coordinador.club.escudoDe', { club: state.club.nombre })}
          />
          <View style={styles.kit}>
            <KitIcon
              colores={state.club.equipaciones.principal}
              accessibilityLabel={t('coordinador.club.principal')}
              testID="kit-principal"
            />
            <AppText variant="caption">{t('coordinador.club.principal')}</AppText>
          </View>
          <View style={styles.kit}>
            <KitIcon
              colores={state.club.equipaciones.secundaria}
              accessibilityLabel={t('coordinador.club.secundaria')}
              testID="kit-secundaria"
            />
            <AppText variant="caption">{t('coordinador.club.secundaria')}</AppText>
          </View>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  identidad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  kit: { alignItems: 'center', gap: 4 },
});
