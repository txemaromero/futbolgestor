import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useI18n } from '../../i18n';
import type { Rol } from '../../models';
import { AppText, Button, Icon, type IconName } from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { spacing } from '../../ui/tokens';
import { useIntroduccionViewModel } from './useIntroduccionViewModel';

const ICONOS: Record<Rol, readonly [IconName, IconName, IconName]> = {
  coordinador: ['business-outline', 'person-add-outline', 'stats-chart-outline'],
  entrenador: ['calendar-outline', 'megaphone-outline', 'football-outline'],
  ayudante: ['people-outline', 'checkmark-done-outline', 'stopwatch-outline'],
  jugador: ['checkmark-circle-outline', 'heart-outline', 'trending-up-outline'],
  familiar: ['people-circle-outline', 'chatbubble-ellipses-outline', 'shield-checkmark-outline'],
};

/** Introducción de primer uso del rol activo (§10, ADR-0067): tres pantallas, «Saltar» siempre. */
export function IntroduccionScreen({ rol }: { rol: Rol }) {
  const { t } = useI18n();
  const { palette } = useTheme();
  const { state, actions } = useIntroduccionViewModel(rol);
  const n = (state.paso + 1) as 1 | 2 | 3;
  const base = `introduccion.${rol}.${n}` as const;

  return (
    <SafeAreaView
      testID="screen-introduccion"
      style={[styles.fondo, { backgroundColor: palette.brand }]}
    >
      <View style={styles.cabecera}>
        <Button
          testID="btn-introduccion-saltar"
          variant="onBrand"
          label={t('introduccion.saltar')}
          onPress={() => void actions.terminar()}
        />
      </View>
      <View style={styles.centro} testID={`introduccion-paso-${n}`}>
        <Icon
          name={ICONOS[rol][state.paso] ?? 'information-circle-outline'}
          size={72}
          color={palette.onBrand}
        />
        <AppText variant="title" tone="onBrand" center accessibilityRole="header">
          {t(`${base}.titulo`)}
        </AppText>
        <AppText tone="onBrandMuted" center>
          {t(`${base}.texto`)}
        </AppText>
      </View>
      <View style={styles.pie}>
        <View
          style={styles.puntos}
          accessible
          accessibilityLabel={t('introduccion.paso', { n, total: state.total })}
        >
          {Array.from({ length: state.total }, (_, i) => (
            <View
              key={i}
              style={[
                styles.punto,
                { backgroundColor: i === state.paso ? palette.onBrand : palette.tabInactive },
              ]}
            />
          ))}
        </View>
        <View style={styles.botones}>
          {state.paso > 0 ? (
            <View style={styles.flex}>
              <Button
                testID="btn-introduccion-anterior"
                variant="onBrand"
                label={t('common.back')}
                onPress={actions.anterior}
              />
            </View>
          ) : null}
          <View style={styles.flex}>
            {state.ultimo ? (
              <Button
                testID="btn-introduccion-empezar"
                label={t('introduccion.empezar')}
                onPress={() => void actions.terminar()}
              />
            ) : (
              <Button
                testID="btn-introduccion-siguiente"
                label={t('introduccion.siguiente')}
                onPress={actions.siguiente}
              />
            )}
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, padding: spacing.md },
  cabecera: { alignItems: 'flex-end' },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  pie: { gap: spacing.sm, paddingBottom: spacing.sm },
  puntos: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xs },
  punto: { width: 8, height: 8, borderRadius: 4 },
  botones: { flexDirection: 'row', gap: spacing.xs },
  flex: { flex: 1 },
});
