import { StyleSheet, View } from 'react-native';

import { formatDate, formatDateTime, formatTime, useI18n } from '../../i18n';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  Icon,
  InlineNotification,
  LoadingState,
  Screen,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { spacing } from '../../ui/tokens';
import { BienestarSeccion } from '../bienestar/BienestarSeccion';
import { AsistenciaSeccion, ConvocatoriaSeccion } from '../convocatorias/SeccionesEvento';
import { CancelarEventoModal, EstadoEvento, ICONO_TIPO, useTextosEvento } from './components';
import type { EventoScreenProps } from './navigation';
import { useEventoDetalleViewModel } from './useEventoDetalleViewModel';

function Fila({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View style={styles.fila} testID={testID}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText>{value}</AppText>
    </View>
  );
}

/** Detalle de un entrenamiento o partido (§8.3), con editar y cancelar si sigue programado. */
export function EventoDetalleScreen({ route }: EventoScreenProps<'EventoDetalle'>) {
  const { t, language } = useI18n();
  const { palette } = useTheme();
  const { tipo, uid } = route.params;
  const { state, actions } = useEventoDetalleViewModel(tipo, uid);
  const textos = useTextosEvento();
  const e = state.evento;

  if (state.loading) {
    return (
      <Screen testID="screen-evento-detalle" edges={['left', 'right']}>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }
  if (!e) {
    return (
      <Screen testID="screen-evento-detalle" edges={['left', 'right']}>
        <EmptyState
          icon="alert-circle-outline"
          title={t('eventos.detalle.noEncontrado')}
          testID="evento-no-encontrado"
        />
      </Screen>
    );
  }

  const p = state.partido;
  const en = state.entrenamiento;
  return (
    <Screen
      testID="screen-evento-detalle"
      edges={['left', 'right']}
      footer={
        state.gestionable ? (
          <View style={styles.acciones}>
            <View style={styles.flex}>
              <Button
                testID="btn-editar-evento"
                icon="create-outline"
                label={t('eventos.detalle.editar')}
                onPress={actions.editar}
                size="field"
              />
            </View>
            <View style={styles.flex}>
              <Button
                testID="btn-cancelar-evento"
                variant="danger"
                icon="close-circle-outline"
                label={t('eventos.detalle.cancelar')}
                onPress={actions.pedirCancelacion}
                size="field"
              />
            </View>
          </View>
        ) : undefined
      }
    >
      <View style={styles.cabecera}>
        <Icon name={ICONO_TIPO[e.tipo]} size={28} color={palette.link} />
        <View style={styles.flex}>
          <AppText variant="caption" tone="muted">
            {t(`eventos.tipos.${e.tipo}`)}
            {state.equipo ? ` · ${state.equipo}` : ''}
          </AppText>
          <AppText variant="title" accessibilityRole="header" testID="evento-titulo">
            {textos.titulo(e)}
          </AppText>
        </View>
      </View>
      <EstadoEvento evento={e} hoy={state.hoy} testID="detalle" />
      {e.cambio_importante_en ? (
        <InlineNotification
          kind="warning"
          testID="banner-cambio-ultima-hora"
          message={t('eventos.detalle.cambioUltimaHoraEn', {
            fecha: formatDateTime(language, e.cambio_importante_en),
          })}
        />
      ) : null}
      {state.error ? (
        <InlineNotification kind="error" message={t(state.error)} testID="detalle-error" />
      ) : null}
      {state.soloLectura ? (
        <InlineNotification
          kind="info"
          message={t('eventos.detalle.soloLectura')}
          testID="banner-solo-lectura"
        />
      ) : null}

      <Card>
        <Fila
          label={t('eventos.detalle.fecha')}
          value={formatDate(language, e.inicio, 'long')}
          testID="detalle-fecha"
        />
        <Fila
          label={t('eventos.detalle.horario')}
          value={textos.horario(e)}
          testID="detalle-horario"
        />
        {p?.hora_concentracion ? (
          <Fila
            label={t('eventos.detalle.concentracion')}
            value={formatTime(language, p.hora_concentracion)}
            testID="detalle-concentracion"
          />
        ) : null}
        <Fila label={t('eventos.detalle.lugar')} value={e.lugar} testID="detalle-lugar" />
        <Fila
          label={t('eventos.detalle.recursos')}
          value={
            state.recursos.length > 0 ? state.recursos.join(', ') : t('eventos.detalle.sinRecursos')
          }
          testID="detalle-recursos"
        />
        {p ? (
          <>
            <Fila
              label={t('eventos.detalle.competicion')}
              value={[
                t(`eventos.competiciones.${p.competicion}`),
                t(`eventos.condiciones.${p.condicion}`),
              ].join(' · ')}
              testID="detalle-competicion"
            />
            {p.jornada !== undefined && p.jornada !== null ? (
              <Fila label={t('eventos.detalle.jornada')} value={String(p.jornada)} />
            ) : null}
            <Fila
              label={t('eventos.detalle.partes')}
              value={t('eventos.detalle.partesValor', {
                partes: p.configuracion.partes,
                minutos: p.configuracion.minutos_por_parte,
              })}
              testID="detalle-partes"
            />
            {state.sistema ? (
              <Fila label={t('eventos.detalle.sistema')} value={state.sistema} />
            ) : null}
            {p.estado === 'finalizado' ? (
              <Fila
                label={t('eventos.detalle.resultado')}
                value={`${p.marcador.propio} – ${p.marcador.rival}`}
                testID="detalle-resultado"
              />
            ) : null}
          </>
        ) : null}
        {en?.descripcion ? (
          <Fila label={t('eventos.detalle.descripcion')} value={en.descripcion} />
        ) : null}
        {en?.objetivos ? (
          <Fila label={t('eventos.detalle.objetivos')} value={en.objetivos} />
        ) : null}
        {state.serie ? (
          <Fila
            label={t('eventos.detalle.serie')}
            value={t('eventos.detalle.serieValor', { count: state.serie.total })}
            testID="detalle-serie"
          />
        ) : null}
        {e.estado === 'cancelado' && e.motivo_cancelacion ? (
          <Fila
            label={t('eventos.detalle.motivoCancelacion')}
            value={e.motivo_cancelacion}
            testID="detalle-motivo"
          />
        ) : null}
      </Card>

      {state.accesoPartido ? (
        <Button
          testID="btn-partido-en-vivo"
          size="field"
          variant={state.accesoPartido === 'resumen' ? 'secondary' : 'primary'}
          icon={state.accesoPartido === 'vivo' ? 'radio-outline' : 'football-outline'}
          label={t(`partido.acceso.${state.accesoPartido}`)}
          onPress={actions.partidoEnVivo}
        />
      ) : null}
      <ConvocatoriaSeccion evento={e} />
      <BienestarSeccion evento={e} />
      {p ? <AsistenciaSeccion tipo="partido" doc={p} /> : null}
      {en ? <AsistenciaSeccion tipo="entrenamiento" doc={en} /> : null}

      <CancelarEventoModal
        visible={state.cancelando}
        motivo={state.motivo}
        onMotivo={actions.setMotivo}
        error={state.errorMotivo}
        onConfirmar={() => void actions.confirmarCancelacion()}
        onCerrar={actions.cerrarCancelacion}
        loading={state.submitting}
        serie={
          state.serie
            ? { total: state.serie.total, alcance: state.alcance, onAlcance: actions.setAlcance }
            : null
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  acciones: { flexDirection: 'row', gap: spacing.xs },
  fila: { gap: 2, paddingVertical: spacing.xs },
});
