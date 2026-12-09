import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useI18n } from '../../i18n';
import { AppText, Button, Icon, InlineNotification } from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { spacing } from '../../ui/tokens';
import { useBloqueoViewModel } from './useBloqueoViewModel';

/**
 * Pantalla de bloqueo (§14, ADR-0066): tapa la app (que sigue montada debajo, oculta también al
 * lector de pantalla) y pide la huella o la cara nada más aparecer.
 */
export function BloqueoPantalla() {
  const { t } = useI18n();
  const { palette } = useTheme();
  const { state, actions } = useBloqueoViewModel();
  const { desbloquear } = actions;

  useEffect(() => {
    void desbloquear();
  }, [desbloquear]);

  return (
    <SafeAreaView
      testID="screen-bloqueo"
      style={[StyleSheet.absoluteFill, styles.fondo, { backgroundColor: palette.brand }]}
      accessibilityViewIsModal
    >
      <View style={styles.centro}>
        <Icon name="lock-closed" size={56} color={palette.onBrand} />
        <AppText variant="title" tone="onBrand" center accessibilityRole="header">
          {t('bloqueo.titulo')}
        </AppText>
        <AppText tone="onBrandMuted" center>
          {t(`bloqueo.texto.${state.metodo}`)}
        </AppText>
        {state.error ? (
          <InlineNotification testID="bloqueo-error" kind="error" message={t(state.error)} />
        ) : null}
      </View>
      <View style={styles.acciones}>
        <Button
          testID="btn-desbloquear"
          size="field"
          icon={state.metodo === 'cara' ? 'scan-outline' : 'finger-print'}
          label={t('bloqueo.desbloquear')}
          loading={state.autenticando}
          onPress={() => void desbloquear()}
        />
        <Button
          testID="btn-bloqueo-cerrar-sesion"
          variant="onBrand"
          label={t('common.signOut')}
          onPress={() => void actions.cerrarSesion()}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fondo: { padding: spacing.md, justifyContent: 'space-between' },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  acciones: { gap: spacing.xs, paddingBottom: spacing.sm },
});
