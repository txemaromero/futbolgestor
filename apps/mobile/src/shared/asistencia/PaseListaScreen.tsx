import { useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MOTIVOS_ASISTENCIA } from '../../domain/convocatorias/asistencia';
import { formatDateTime, useI18n } from '../../i18n';
import type { EstadoAsistencia, MotivoAusencia } from '../../models';
import {
  AppText,
  Avatar,
  Button,
  ConfirmModal,
  EmptyState,
  FilterChips,
  InlineNotification,
  LoadingState,
  PendienteChip,
  Screen,
  SelectList,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { radius, spacing, touchTarget } from '../../ui/tokens';
import { CancelarEventoModal } from '../calendario/components';
import type { EventoScreenProps } from '../calendario/navigation';
import { RespuestaChip, useDetalleJugador } from '../convocatorias/components';
import { usePaseListaViewModel } from './usePaseListaViewModel';

const ESTADOS: EstadoAsistencia[] = ['presente', 'ausente', 'justificado'];
/** Desplazamiento horizontal mínimo para pasar de jugador con un gesto (modo uno a uno). */
const SWIPE_PX = 60;

function EstadoBotones({
  uid,
  estado,
  onMarcar,
  disabled,
  grande,
}: {
  uid: string;
  estado: EstadoAsistencia;
  onMarcar: (estado: EstadoAsistencia) => void;
  disabled: boolean;
  grande?: boolean;
}) {
  const { t } = useI18n();
  const { palette } = useTheme();
  const color: Record<EstadoAsistencia, string> = {
    presente: palette.success,
    ausente: palette.error,
    justificado: palette.warning,
  };
  return (
    <View style={styles.estados}>
      {ESTADOS.map((e) => {
        const activo = estado === e;
        return (
          <Pressable
            key={e}
            testID={`fila-${uid}-${e}`}
            accessibilityRole="radio"
            accessibilityState={{ checked: activo, disabled }}
            accessibilityLabel={t(`asistencia.estados.${e}`)}
            disabled={disabled}
            onPress={() => onMarcar(e)}
            style={[
              styles.estado,
              grande && styles.estadoGrande,
              {
                borderColor: activo ? color[e] : palette.control,
                backgroundColor: activo ? color[e] : palette.surface,
              },
            ]}
          >
            <AppText
              variant="caption"
              style={{ color: activo ? palette.background : palette.text }}
            >
              {t(`asistencia.estados.${e}`)}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Pasar lista (CU-04) o validar la asistencia de un partido (§8.5). */
export function PaseListaScreen({ route }: EventoScreenProps<'PaseLista'>) {
  const { t, language } = useI18n();
  const { palette } = useTheme();
  const detalle = useDetalleJugador();
  const { state, actions } = usePaseListaViewModel(route.params);
  const inicioToque = useRef<number | null>(null);
  const testID = 'screen-pase-lista';

  if (state.cargando) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }
  if (state.sinPermiso || !state.disponible) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        <EmptyState
          icon="alert-circle-outline"
          title={t(state.sinPermiso ? 'asistencia.sinPermiso' : 'asistencia.noDisponible')}
          testID="pase-lista-bloqueado"
        />
      </Screen>
    );
  }
  const actual = state.filas[state.indice];
  const motivoTexto = (motivo?: MotivoAusencia) =>
    motivo ? t(`asistencia.motivos.${motivo}`) : null;

  return (
    <Screen
      testID={testID}
      edges={['left', 'right']}
      footer={
        <Button
          testID="btn-guardar-asistencia"
          label={t(state.esPartido ? 'asistencia.validar' : 'asistencia.guardar')}
          onPress={actions.guardar}
          loading={state.submitting}
          disabled={state.filas.length === 0}
          size="field"
        />
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t(state.esPartido ? 'asistencia.tituloPartido' : 'asistencia.titulo')}
      </AppText>
      {state.registradoEn ? (
        <AppText variant="caption" tone="muted" testID="pase-lista-registrado">
          {t('asistencia.registrado', {
            fecha: formatDateTime(language, state.registradoEn),
            nombre: state.registradoPor ?? '—',
          })}
        </AppText>
      ) : null}
      {state.validada ? (
        <AppText variant="caption" tone="muted" testID="pase-lista-validada">
          {t('asistencia.validada')}
        </AppText>
      ) : null}
      {state.pendienteSincronizar ? (
        <PendienteChip label={t('offline.pendiente')} testID="pase-lista-pendiente" />
      ) : null}
      {state.error ? (
        <InlineNotification kind="error" message={t(state.error)} testID="pase-lista-error" />
      ) : null}
      <AppText testID="pase-lista-resumen">{state.textoResumen}</AppText>
      <FilterChips
        testID="pase-lista-modo"
        label={t('eventos.calendario.vista')}
        options={[
          { value: 'lista', label: t('asistencia.modo.lista') },
          { value: 'uno', label: t('asistencia.modo.uno') },
        ]}
        selected={state.modo}
        onSelect={(m) => m && actions.setModo(m)}
      />

      {state.filas.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title={t('asistencia.sinJugadores')}
          testID="pase-lista-vacio"
        />
      ) : state.modo === 'lista' ? (
        <View testID="pase-lista-filas">
          <AppText variant="caption" tone="muted">
            {t('asistencia.tocarAlterna')}
          </AppText>
          {state.filas.map((f) => (
            <View
              key={f.jugador_uid}
              style={[styles.fila, { borderBottomColor: palette.border }]}
              testID={`fila-${f.jugador_uid}`}
            >
              <Pressable
                testID={`fila-${f.jugador_uid}-alternar`}
                accessibilityRole="button"
                accessibilityHint={t('asistencia.tocarAlterna')}
                accessibilityLabel={`${f.nombre}, ${t(`asistencia.estados.${f.estado}`)}`}
                disabled={state.submitting}
                onPress={() => actions.alternar(f.jugador_uid)}
                style={styles.jugador}
              >
                <Avatar
                  uri={f.persona?.foto_url}
                  name={f.nombre}
                  size={36}
                  accessibilityLabel={f.nombre}
                />
                <View style={styles.flex}>
                  <AppText variant="label">{f.nombre}</AppText>
                  <AppText variant="caption" tone="muted">
                    {[detalle(f.persona), motivoTexto(f.motivo)].filter(Boolean).join(' · ')}
                  </AppText>
                </View>
                {f.respuesta ? (
                  <RespuestaChip estado={f.respuesta} testID={`fila-${f.jugador_uid}-respuesta`} />
                ) : null}
              </Pressable>
              <EstadoBotones
                uid={f.jugador_uid}
                estado={f.estado}
                disabled={state.submitting}
                onMarcar={(e) => actions.marcar(f.jugador_uid, e)}
              />
            </View>
          ))}
        </View>
      ) : actual ? (
        <View
          testID="pase-lista-uno"
          style={[
            styles.tarjeta,
            { borderColor: palette.border, backgroundColor: palette.surface },
          ]}
          onTouchStart={(e) => {
            inicioToque.current = e.nativeEvent.pageX;
          }}
          onTouchEnd={(e) => {
            const inicio = inicioToque.current;
            inicioToque.current = null;
            if (inicio === null) return;
            const dx = e.nativeEvent.pageX - inicio;
            if (dx <= -SWIPE_PX) actions.siguiente();
            else if (dx >= SWIPE_PX) actions.anterior();
          }}
        >
          <AppText variant="caption" tone="muted" testID="pase-lista-posicion">
            {t('asistencia.posicion', { actual: state.indice + 1, total: state.filas.length })}
          </AppText>
          <Avatar
            uri={actual.persona?.foto_url}
            name={actual.nombre}
            size={72}
            accessibilityLabel={actual.nombre}
          />
          <AppText variant="subtitle" testID="pase-lista-jugador">
            {actual.nombre}
          </AppText>
          {actual.respuesta ? <RespuestaChip estado={actual.respuesta} /> : null}
          {motivoTexto(actual.motivo) ? (
            <AppText tone="muted">{motivoTexto(actual.motivo)}</AppText>
          ) : null}
          <EstadoBotones
            uid={actual.jugador_uid}
            estado={actual.estado}
            disabled={state.submitting}
            onMarcar={(e) => actions.marcar(actual.jugador_uid, e)}
            grande
          />
          <View style={styles.navegacion}>
            <View style={styles.flex}>
              <Button
                testID="btn-anterior"
                variant="secondary"
                icon="chevron-back"
                label={t('asistencia.anterior')}
                onPress={actions.anterior}
                disabled={state.indice === 0}
              />
            </View>
            <View style={styles.flex}>
              <Button
                testID="btn-siguiente"
                variant="secondary"
                icon="chevron-forward"
                label={t('asistencia.siguiente')}
                onPress={actions.siguiente}
                disabled={state.indice >= state.filas.length - 1}
              />
            </View>
          </View>
        </View>
      ) : null}

      <ConfirmModal
        testID="modal-motivo-asistencia"
        visible={state.selector !== null}
        title={t('asistencia.motivoTitulo')}
        confirmLabel={t('asistencia.sinMotivo')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => actions.elegirMotivo(null)}
        onCancel={actions.cerrarSelector}
      >
        <SelectList
          testID="lista-motivos"
          options={MOTIVOS_ASISTENCIA.map((m) => ({
            value: m,
            label: t(`asistencia.motivos.${m}`),
          }))}
          selected={null}
          onSelect={(m) => actions.elegirMotivo(m)}
        />
      </ConfirmModal>
      <ConfirmModal
        testID="modal-nadie-presente"
        visible={state.nadie}
        title={t('asistencia.nadie.titulo')}
        body={t('asistencia.nadie.cuerpo')}
        confirmLabel={t('asistencia.nadie.cancelar')}
        cancelLabel={t('asistencia.nadie.volver')}
        onConfirm={actions.pedirCancelar}
        onCancel={actions.volverALista}
        destructive
      />
      <CancelarEventoModal
        visible={state.cancelando}
        motivo={state.motivoCancelacion}
        onMotivo={actions.setMotivoCancelacion}
        error={state.errorMotivo}
        onConfirmar={() => void actions.confirmarCancelacion()}
        onCerrar={actions.cerrarCancelacion}
        loading={state.submitting}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fila: {
    paddingVertical: spacing.xs,
    gap: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  jugador: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget.min,
  },
  flex: { flex: 1 },
  estados: { flexDirection: 'row', gap: spacing.xs },
  estado: {
    flex: 1,
    minHeight: touchTarget.min,
    borderWidth: 1,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  estadoGrande: { minHeight: touchTarget.field },
  tarjeta: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    alignItems: 'center',
  },
  navegacion: { flexDirection: 'row', gap: spacing.xs, alignSelf: 'stretch' },
});
