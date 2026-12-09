import { StyleSheet, View } from 'react-native';

import { useI18n } from '../../i18n';
import { AppText, Button, Card } from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { usePushPermisoViewModel } from './usePushPermisoViewModel';

/**
 * Explicación previa al permiso del sistema (§12): en el Inicio, mientras el permiso esté sin
 * pedir. «Ahora no» la oculta hasta el próximo arranque.
 */
export function ActivarPushCard() {
  const { t } = useI18n();
  const { state, actions } = usePushPermisoViewModel();
  if (!state.mostrarExplicacion) return null;
  return (
    <Card title={t('avisosPush.permiso.titulo')} testID="card-activar-push">
      <AppText>{t('avisosPush.permiso.texto')}</AppText>
      <View style={styles.acciones}>
        <Button
          testID="btn-activar-push"
          label={t('avisosPush.permiso.activar')}
          loading={state.pidiendo}
          disabled={state.pidiendo}
          onPress={() => void actions.activar()}
        />
        <Button
          testID="btn-posponer-push"
          label={t('avisosPush.permiso.ahoraNo')}
          variant="secondary"
          onPress={actions.posponer}
        />
      </View>
    </Card>
  );
}

/** Estado del push en este dispositivo (Perfil): activar o abrir los ajustes del sistema. */
export function EstadoPush() {
  const { t } = useI18n();
  const { state, actions } = usePushPermisoViewModel();
  if (!state.permiso) return null;
  return (
    <View testID="estado-push" style={styles.estado}>
      <AppText variant="label">{t('avisosPush.estado.titulo')}</AppText>
      <AppText tone="muted" testID={`estado-push-${state.permiso}`}>
        {t(`avisosPush.estado.${state.permiso}`)}
      </AppText>
      {state.permiso === 'pendiente' ? (
        <Button
          testID="btn-perfil-activar-push"
          label={t('avisosPush.estado.activar')}
          variant="secondary"
          loading={state.pidiendo}
          disabled={state.pidiendo}
          onPress={() => void actions.activar()}
        />
      ) : null}
      {state.permiso === 'denegado' ? (
        <Button
          testID="btn-ajustes-push"
          label={t('avisosPush.estado.ajustes')}
          variant="secondary"
          onPress={actions.abrirAjustes}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  acciones: { gap: spacing.xs },
  estado: { gap: spacing.xs, paddingBottom: spacing.sm },
});
