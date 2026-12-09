import { StyleSheet, View } from 'react-native';

import { useI18n } from '../../i18n';
import {
  AppText,
  Button,
  Card,
  ConfirmModal,
  EmptyState,
  InlineNotification,
  LoadingState,
  Screen,
  StatusChip,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import type { EventoScreenProps } from '../calendario/navigation';
import { useConvocatoriaPanelViewModel } from './useConvocatoriaPanelViewModel';

/** Panel de respuestas de una convocatoria (§8.4). */
export function ConvocatoriaPanelScreen({ route }: EventoScreenProps<'ConvocatoriaPanel'>) {
  const { t } = useI18n();
  const { state, actions } = useConvocatoriaPanelViewModel(route.params);

  if (state.cargando) {
    return (
      <Screen testID="screen-convocatoria-panel" edges={['left', 'right']}>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }
  if (!state.conv || state.sinPermiso) {
    return (
      <Screen testID="screen-convocatoria-panel" edges={['left', 'right']}>
        <EmptyState
          icon="alert-circle-outline"
          title={t(
            state.sinPermiso
              ? 'convocatorias.form.sinPermiso'
              : 'convocatorias.panel.sinConvocatoria',
          )}
          testID="panel-bloqueado"
        />
      </Screen>
    );
  }
  const r = state.resumen;

  return (
    <Screen testID="screen-convocatoria-panel" edges={['left', 'right']}>
      <AppText variant="title" accessibilityRole="header">
        {state.titulo}
      </AppText>
      <View style={styles.fila}>
        <AppText tone="muted" style={styles.flex}>
          {state.cuando}
        </AppText>
        {state.estado ? (
          <StatusChip label={t(`convocatorias.estados.${state.estado}`)} testID="panel-estado" />
        ) : null}
      </View>
      {state.error ? (
        <InlineNotification kind="error" message={t(state.error)} testID="panel-error" />
      ) : null}
      {state.notificacionFallida.length > 0 ? (
        <InlineNotification
          kind="warning"
          testID="panel-notificacion-fallida"
          message={t('convocatorias.panel.notificacionFallida', {
            count: state.notificacionFallida.length,
            nombres: state.notificacionFallida.join(', '),
          })}
        />
      ) : null}
      {state.estado === 'cerrada' ? (
        <InlineNotification
          kind="info"
          message={t('convocatorias.panel.cerradaAviso')}
          testID="panel-cerrada"
        />
      ) : null}

      <AppText variant="subtitle" testID="panel-porcentaje">
        {t('convocatorias.panel.porcentaje', { porcentaje: state.porcentaje })}
      </AppText>
      {state.cargandoRespuestas ? <LoadingState label={t('common.loading')} /> : null}

      <Card
        title={t('convocatorias.panel.confirmados', { count: r.confirmados.length })}
        testID="panel-confirmados"
      >
        {r.confirmados.length === 0 ? (
          <AppText tone="muted">{t('convocatorias.panel.vacio')}</AppText>
        ) : (
          r.confirmados.map((uid) => (
            <AppText key={uid} testID={`confirmado-${uid}`}>
              ✓ {state.nombre(uid)}
            </AppText>
          ))
        )}
      </Card>
      <Card
        title={t('convocatorias.panel.rechazados', { count: r.rechazados.length })}
        testID="panel-rechazados"
      >
        {r.rechazados.length === 0 ? (
          <AppText tone="muted">{t('convocatorias.panel.vacio')}</AppText>
        ) : (
          r.rechazados.map((x) => (
            <View key={x.uid} testID={`rechazado-${x.uid}`}>
              <AppText>
                ✗ {state.nombre(x.uid)}
                {x.motivo ? ` · ${t(`asistencia.motivos.${x.motivo}`)}` : ''}
              </AppText>
              {x.comentario ? (
                <AppText variant="caption" tone="muted">
                  {x.comentario}
                </AppText>
              ) : null}
            </View>
          ))
        )}
      </Card>
      <Card
        title={t('convocatorias.panel.pendientes', { count: r.pendientes.length })}
        testID="panel-pendientes"
      >
        {r.pendientes.length === 0 ? (
          <AppText tone="muted">{t('convocatorias.panel.vacio')}</AppText>
        ) : (
          r.pendientes.map((uid) => (
            <AppText key={uid} testID={`pendiente-${uid}`}>
              … {state.nombre(uid)}
              {state.estado === 'cerrada' ? ` · ${t('convocatorias.panel.sinRespuesta')}` : ''}
            </AppText>
          ))
        )}
      </Card>

      <View style={styles.botones}>
        {state.puedeRecordar ? (
          <>
            <Button
              testID="btn-recordar"
              icon="notifications-outline"
              label={t('convocatorias.panel.recordar')}
              loading={state.submitting}
              disabled={state.submitting}
              onPress={actions.recordar}
            />
            <Button
              testID="btn-compartir-recordatorio"
              variant="secondary"
              icon="share-social-outline"
              label={t('convocatorias.panel.compartirRecordatorio')}
              onPress={actions.compartirRecordatorio}
            />
          </>
        ) : null}
        {state.puedeEditar ? (
          <Button
            testID="btn-editar-convocatoria"
            variant="secondary"
            icon="create-outline"
            label={t('convocatorias.seccion.editar')}
            onPress={actions.editar}
          />
        ) : null}
        {state.puedeCerrar ? (
          <Button
            testID="btn-cerrar-respuestas"
            variant="secondary"
            icon="lock-closed-outline"
            label={t('convocatorias.panel.cerrarRespuestas')}
            onPress={actions.pedirCerrar}
          />
        ) : null}
        {state.puedeCancelar ? (
          <Button
            testID="btn-cancelar-convocatoria"
            variant="danger"
            icon="close-circle-outline"
            label={t('convocatorias.panel.cancelar')}
            onPress={actions.pedirCancelar}
          />
        ) : null}
      </View>

      <ConfirmModal
        testID="modal-confirmar-panel"
        visible={state.confirmar !== null}
        title={t(
          state.confirmar === 'cerrar'
            ? 'convocatorias.panel.cerrarRespuestas'
            : 'convocatorias.panel.cancelar',
        )}
        body={t(
          state.confirmar === 'cerrar'
            ? 'convocatorias.panel.cerrarCuerpo'
            : 'convocatorias.panel.cancelarCuerpo',
        )}
        confirmLabel={t(
          state.confirmar === 'cerrar'
            ? 'convocatorias.panel.cerrarRespuestas'
            : 'convocatorias.panel.cancelar',
        )}
        cancelLabel={t('convocatorias.panel.volver')}
        onConfirm={actions.confirmarAccion}
        onCancel={actions.cerrarConfirmacion}
        loading={state.submitting}
        destructive={state.confirmar === 'cancelar'}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
  botones: { gap: spacing.xs },
});
