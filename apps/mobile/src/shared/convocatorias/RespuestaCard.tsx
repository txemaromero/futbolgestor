import { StyleSheet, View } from 'react-native';

import { MOTIVOS_RECHAZO } from '../../domain/convocatorias/convocatoria';
import { formatDateTime, useI18n } from '../../i18n';
import {
  AppText,
  Button,
  ConfirmModal,
  FilterChips,
  InlineNotification,
  PendienteChip,
  TextField,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { radius, spacing } from '../../ui/tokens';
import { RespuestaChip } from './components';
import { useRespuestaViewModel } from './useRespuestaViewModel';

/**
 * Respuesta a una convocatoria (CU-03) para un jugador: dos botones grandes (60 px)
 * «✓ Confirmar» y «✗ No puedo», o «Ya respondiste el … · Cambiar respuesta». Se usa en el
 * detalle del evento, en Inicio y en «Mis convocatorias» (≤ 3 pasos, RNF-004).
 */
export function RespuestaCard({
  convId,
  jugadorUid,
  mostrarMensaje = true,
}: {
  convId: string | null | undefined;
  jugadorUid: string;
  mostrarMensaje?: boolean;
}) {
  const { t, language } = useI18n();
  const { palette } = useTheme();
  const { state, actions } = useRespuestaViewModel(convId, jugadorUid);
  if (state.cargando || !state.visible || !state.conv) return null;
  const id = `respuesta-${jugadorUid}`;
  const conv = state.conv;
  const r = state.respuesta;

  return (
    <View
      testID={id}
      style={[styles.caja, { borderColor: palette.border, backgroundColor: palette.surface }]}
    >
      <View style={styles.fila}>
        {state.mostrarNombre ? (
          <AppText variant="label" style={styles.flex}>
            {state.nombre}
          </AppText>
        ) : (
          <View style={styles.flex} />
        )}
        <RespuestaChip estado={state.estado} testID={`${id}-estado`} />
      </View>
      {state.pendienteSincronizar ? (
        <PendienteChip label={t('offline.pendiente')} testID={`${id}-pendiente`} />
      ) : null}
      {mostrarMensaje && conv.mensaje ? (
        <View>
          <AppText variant="caption" tone="muted">
            {t('convocatorias.respuesta.mensajeEntrenador')}
          </AppText>
          <AppText testID={`${id}-mensaje`}>{conv.mensaje}</AppText>
        </View>
      ) : null}
      {state.error ? (
        <InlineNotification kind="error" message={t(state.error)} testID={`${id}-error`} />
      ) : null}

      {state.cancelada ? (
        <AppText tone="muted">{t('convocatorias.respuesta.cancelada')}</AppText>
      ) : !state.abierta ? (
        <AppText tone="muted" testID={`${id}-cerrada`}>
          {t('convocatorias.respuesta.cerrada')}
        </AppText>
      ) : null}

      {r && r.estado !== 'pendiente' && r.respondido_en ? (
        <AppText variant="caption" tone="muted" testID={`${id}-respondida`}>
          {t('convocatorias.respuesta.yaRespondiste', {
            fecha: formatDateTime(language, r.respondido_en),
          })}
          {r.motivo ? ` · ${t(`asistencia.motivos.${r.motivo}`)}` : ''}
        </AppText>
      ) : null}

      {state.botones ? (
        <>
          {conv.cierre_respuestas_en ? (
            <AppText variant="caption" tone="muted">
              {t('convocatorias.respuesta.cierre', {
                fecha: formatDateTime(language, conv.cierre_respuestas_en),
              })}
            </AppText>
          ) : null}
          <View style={styles.botones}>
            <View style={styles.flex}>
              <Button
                testID={`${id}-confirmar`}
                variant="success"
                icon="checkmark"
                label={t('convocatorias.respuesta.confirmar')}
                onPress={actions.confirmar}
                loading={state.submitting}
                size="field"
              />
            </View>
            <View style={styles.flex}>
              <Button
                testID={`${id}-no-puedo`}
                variant="danger"
                icon="close"
                label={t('convocatorias.respuesta.noPuedo')}
                onPress={actions.noPuedo}
                disabled={state.submitting}
                size="field"
              />
            </View>
          </View>
        </>
      ) : null}
      {state.puedeCambiar ? (
        <Button
          testID={`${id}-cambiar`}
          variant="text"
          icon="swap-horizontal"
          label={t('convocatorias.respuesta.cambiar')}
          onPress={actions.cambiar}
        />
      ) : null}

      {state.bienestarPre ? (
        <Button
          testID={`${id}-bienestar`}
          variant="text"
          icon="clipboard-outline"
          label={t('bienestar.seccion.desdeRespuesta')}
          onPress={actions.abrirBienestar}
        />
      ) : null}

      <ConfirmModal
        testID={`${id}-modal`}
        visible={state.rechazo !== null}
        title={t('convocatorias.respuesta.motivoTitulo')}
        confirmLabel={t('convocatorias.respuesta.enviar')}
        cancelLabel={t('common.cancel')}
        onConfirm={actions.enviarRechazo}
        onCancel={actions.cerrarRechazo}
        loading={state.submitting}
      >
        <FilterChips
          testID={`${id}-motivo`}
          label={t('convocatorias.respuesta.motivo')}
          options={MOTIVOS_RECHAZO.map((m) => ({ value: m, label: t(`asistencia.motivos.${m}`) }))}
          selected={state.rechazo?.motivo ?? null}
          onSelect={actions.setMotivo}
        />
        {state.rechazo?.motivo === 'lesion' ? (
          <AppText variant="caption" tone="muted">
            {t('convocatorias.respuesta.lesionAviso')}
          </AppText>
        ) : null}
        <TextField
          testID={`${id}-comentario`}
          label={t('convocatorias.respuesta.comentario')}
          value={state.rechazo?.comentario ?? ''}
          onChangeText={actions.setComentario}
          maxLength={500}
        />
      </ConfirmModal>
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { borderWidth: 1, borderRadius: radius.md, padding: spacing.sm, gap: spacing.xs },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
  botones: { flexDirection: 'row', gap: spacing.sm },
});
