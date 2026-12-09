import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { TipoRegistrable } from '../../domain/partido/incidencias';
import { useI18n } from '../../i18n';
import {
  AppText,
  Button,
  ConfirmModal,
  Icon,
  InlineNotification,
  StatusChip,
  Stepper,
  TextField,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { radius, spacing, touchTarget } from '../../ui/tokens';
import type { FilaTimeline, usePartidoEnVivoViewModel } from './usePartidoEnVivoViewModel';

type VM = ReturnType<typeof usePartidoEnVivoViewModel>;

/** Marcador: LOCAL a la izquierda y VISITANTE a la derecha, con estado, parte y reloj. */
export function Marcador({ state }: { state: VM['state'] }) {
  const { t } = useI18n();
  const { palette } = useTheme();
  const equipo = (nombre: string, goles: number, lado: 'local' | 'visitante') => (
    <View style={styles.equipo}>
      <AppText variant="caption" style={{ color: palette.onBrand }}>
        {t(`partido.${lado}`)}
      </AppText>
      <AppText
        variant="label"
        numberOfLines={2}
        style={[styles.centro, { color: palette.onBrand }]}
        testID={`marcador-nombre-${lado}`}
      >
        {nombre}
      </AppText>
      <AppText variant="display" style={{ color: palette.onBrand }} testID={`marcador-${lado}`}>
        {String(goles)}
      </AppText>
    </View>
  );
  return (
    <View
      style={[styles.marcador, { backgroundColor: palette.brand }]}
      accessible
      accessibilityLabel={t('partido.marcadorAccesible', {
        local: state.local,
        visitante: state.visitante,
        golesLocal: state.golesLocal,
        golesVisitante: state.golesVisitante,
      })}
      testID="partido-marcador"
    >
      {equipo(state.local, state.golesLocal, 'local')}
      <View style={styles.medio}>
        <StatusChip
          label={
            state.actaCerrada ? t('partido.acta.cerradaChip') : t(`eventos.estados.${state.estado}`)
          }
          tone={state.estado === 'en_curso' ? 'success' : 'neutral'}
          testID="partido-estado"
        />
        {state.parte > 0 && state.estado !== 'finalizado' ? (
          <AppText variant="caption" style={{ color: palette.onBrand }} testID="partido-parte">
            {t('partido.parte', { n: state.parte, total: state.partes })}
          </AppText>
        ) : null}
        {state.reloj ? (
          <AppText variant="title" style={{ color: palette.onBrand }} testID="partido-reloj">
            {state.reloj}
          </AppText>
        ) : null}
      </View>
      {equipo(state.visitante, state.golesVisitante, 'visitante')}
    </View>
  );
}

const TIPOS: readonly {
  tipo: TipoRegistrable;
  icono: 'football' | 'square' | 'swap-horizontal' | 'return-down-back';
}[] = [
  { tipo: 'gol', icono: 'football' },
  { tipo: 'gol_propia', icono: 'return-down-back' },
  { tipo: 'amarilla', icono: 'square' },
  { tipo: 'roja', icono: 'square' },
  { tipo: 'sustitucion', icono: 'swap-horizontal' },
];

/**
 * Botones de incidencias en dos columnas (local y visitante). Los del visitante van con
 * `row-reverse` para mantener la simetría (§8.7).
 */
export function BotonesIncidencias({ vm }: { vm: VM }) {
  const { t } = useI18n();
  const { palette } = useTheme();
  const { state, actions } = vm;
  const color = (tipo: TipoRegistrable) =>
    tipo === 'amarilla' ? palette.warning : tipo === 'roja' ? palette.error : palette.link;
  const columna = (equipo: 'propio' | 'rival', lado: 'local' | 'visitante') => (
    <View style={styles.columna} testID={`columna-${lado}`}>
      <AppText variant="caption" tone="muted" numberOfLines={1} style={styles.centro}>
        {lado === 'local' ? state.local : state.visitante}
      </AppText>
      {TIPOS.map(({ tipo, icono }) => (
        <Pressable
          key={tipo}
          testID={`btn-inc-${equipo}-${tipo}`}
          accessibilityRole="button"
          accessibilityLabel={t('partido.botonAccesible', {
            tipo: t(`partido.tipos.${tipo}`),
            equipo: lado === 'local' ? state.local : state.visitante,
          })}
          disabled={state.submitting}
          onPress={() => actions.abrirIncidencia(tipo, equipo)}
          style={({ pressed }) => [
            styles.botonInc,
            {
              flexDirection: lado === 'visitante' ? 'row-reverse' : 'row',
              borderColor: palette.border,
              backgroundColor: pressed ? palette.surfaceMuted : palette.surface,
            },
          ]}
        >
          <Icon name={icono} size={22} color={color(tipo)} />
          <AppText variant="label" style={styles.flex} numberOfLines={1}>
            {t(`partido.tipos.${tipo}`)}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
  const propioPrimero = state.propioLocal;
  return (
    <View style={styles.columnas}>
      {columna(propioPrimero ? 'propio' : 'rival', 'local')}
      {columna(propioPrimero ? 'rival' : 'propio', 'visitante')}
    </View>
  );
}

const TONO_ICONO = {
  gol: 'success',
  amarilla: 'warning',
  roja: 'error',
  neutro: 'textMuted',
} as const;

export function Timeline({
  filas,
  testID,
  vacio,
  onCorregir,
  onAnular,
}: {
  filas: readonly (FilaTimeline & { anulada?: boolean })[];
  testID: string;
  vacio: string;
  /** Las filas corregibles se pueden tocar para corregir su minuto (BL-17). */
  onCorregir?: (uid: string) => void;
  /** Las filas anulables (acta cerrada, coordinador) se pueden tocar para anularlas (BL-16). */
  onAnular?: (uid: string) => void;
}) {
  const { t } = useI18n();
  const { palette } = useTheme();
  if (filas.length === 0) {
    return (
      <AppText tone="muted" testID={`${testID}-vacio`}>
        {vacio}
      </AppText>
    );
  }
  return (
    <View style={styles.timeline} testID={testID}>
      {filas.map((f) => {
        const fila = {
          flexDirection: f.lado === 'visitante' ? 'row-reverse' : 'row',
          justifyContent: f.lado === 'neutro' ? 'center' : 'flex-start',
          opacity: f.anulada ? 0.5 : 1,
        } as const;
        const contenido = (
          <>
            <AppText variant="label" style={styles.minuto}>
              {f.minuto}
            </AppText>
            <Icon name={f.icono} size={18} color={palette[TONO_ICONO[f.tono]]} />
            <AppText style={[styles.flexTexto, f.lado === 'visitante' ? styles.derecha : null]}>
              {f.anulada ? `${f.texto} (${t('partido.timeline.anulada')})` : f.texto}
            </AppText>
          </>
        );
        const accion =
          f.corregible && onCorregir
            ? {
                fn: onCorregir,
                etiqueta: 'partido.corregir.fila' as const,
                icono: 'create-outline' as const,
              }
            : f.anulable && onAnular
              ? {
                  fn: onAnular,
                  etiqueta: 'partido.anularActa.fila' as const,
                  icono: 'close-circle-outline' as const,
                }
              : null;
        if (accion) {
          return (
            <Pressable
              key={f.uid}
              testID={`${testID}-${f.uid}`}
              accessibilityRole="button"
              accessibilityLabel={t(accion.etiqueta, { minuto: f.minuto, texto: f.texto })}
              onPress={() => accion.fn(f.uid)}
              style={({ pressed }) => [
                styles.filaTimeline,
                styles.filaCorregible,
                fila,
                { backgroundColor: pressed ? palette.surfaceMuted : palette.surface },
              ]}
            >
              {contenido}
              <Icon name={accion.icono} size={16} color={palette.textMuted} />
            </Pressable>
          );
        }
        return (
          <View key={f.uid} testID={`${testID}-${f.uid}`} style={[styles.filaTimeline, fila]}>
            {contenido}
          </View>
        );
      })}
    </View>
  );
}

/**
 * Anular una incidencia con el acta cerrada (coordinador, BL-16): se recalculan el resultado,
 * las estadísticas del partido y las sanciones. Si otra depende de ella, primero esa.
 */
export function AnulacionModal({ vm }: { vm: VM }) {
  const { t } = useI18n();
  const { state, actions } = vm;
  const a = state.anulacion;
  return (
    <ConfirmModal
      visible={a !== null}
      testID="modal-anular-acta"
      title={t('partido.anularActa.titulo')}
      body={a ? `${a.fila.minuto} ${a.fila.texto}` : undefined}
      confirmLabel={t('partido.anularActa.confirmar')}
      cancelLabel={t('common.cancel')}
      onConfirm={actions.confirmarAnulacion}
      onCancel={actions.cancelarAnulacion}
      loading={state.submitting}
      confirmDisabled={Boolean(a?.incoherente)}
      destructive
    >
      {a?.incoherente ? (
        <InlineNotification
          kind="error"
          message={t('partido.anularActa.incoherente', { incidencia: a.incoherente })}
          testID="anulacion-incoherente"
        />
      ) : a ? (
        <>
          <AppText testID="anulacion-efectos">{t('partido.anularActa.efectos')}</AppText>
          {state.error ? (
            <InlineNotification kind="error" message={t(state.error)} testID="anulacion-error" />
          ) : null}
        </>
      ) : null}
    </ConfirmModal>
  );
}

/** Corregir el minuto de una incidencia ya registrada (BL-17): la parte no cambia. */
export function CorreccionModal({ vm }: { vm: VM }) {
  const { t } = useI18n();
  const { state, actions } = vm;
  const c = state.correccion;
  return (
    <ConfirmModal
      visible={c !== null}
      testID="modal-corregir-minuto"
      title={t('partido.corregir.titulo')}
      body={c ? `${c.fila.minuto} ${c.fila.texto}` : undefined}
      confirmLabel={t('partido.corregir.guardar')}
      cancelLabel={t('common.cancel')}
      onConfirm={actions.guardarCorreccion}
      onCancel={actions.cancelarCorreccion}
      loading={state.submitting}
      confirmDisabled={Boolean(c?.incoherente)}
    >
      {c ? (
        <>
          <Stepper
            testID="input-minuto-correccion"
            label={t('partido.flujo.minuto')}
            value={c.minutoTotal}
            min={c.min}
            max={c.max}
            format={() => c.minutoTexto}
            onChange={actions.setMinutoCorreccion}
            decrementLabel={t('partido.flujo.minutoMenos')}
            incrementLabel={t('partido.flujo.minutoMas')}
            size="field"
          />
          {c.incoherente ? (
            <InlineNotification
              kind="error"
              message={t('partido.corregir.incoherente', { incidencia: c.incoherente })}
              testID="correccion-incoherente"
            />
          ) : state.error ? (
            <InlineNotification kind="error" message={t(state.error)} testID="correccion-error" />
          ) : null}
        </>
      ) : null}
    </ConfirmModal>
  );
}

/** Registro de una incidencia en un modal: jugador (o dorsal rival), minuto y confirmación. */
export function IncidenciaModal({ vm }: { vm: VM }) {
  const { t } = useI18n();
  const { palette } = useTheme();
  const { state, actions } = vm;
  const f = state.flujo;
  if (!f) return null;
  const equipoNombre =
    (f.equipo === 'propio') === state.propioLocal ? state.local : state.visitante;
  const tipoTexto = t(`partido.tipos.${f.tipoFinal ?? f.tipo}`);
  const pregunta =
    f.paso === 'sale'
      ? t('partido.flujo.sale')
      : f.paso === 'entra'
        ? t('partido.flujo.entra')
        : f.paso === 'jugador'
          ? t('partido.flujo.jugador')
          : null;
  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={actions.cancelarIncidencia}
      testID="modal-incidencia"
    >
      <View style={[styles.backdrop, { backgroundColor: palette.overlay }]}>
        <View style={[styles.sheet, { backgroundColor: palette.surface }]}>
          <AppText variant="subtitle" accessibilityRole="header" testID="incidencia-titulo">
            {`${tipoTexto} · ${equipoNombre}`}
          </AppText>
          <Stepper
            testID="input-minuto"
            label={t('partido.flujo.minuto')}
            value={f.minutoTotal}
            min={state.minutoMin}
            max={state.minutoMax}
            format={() => state.minutoFlujo}
            onChange={actions.setMinuto}
            decrementLabel={t('partido.flujo.minutoMenos')}
            incrementLabel={t('partido.flujo.minutoMas')}
            size="field"
          />
          <ScrollView style={styles.opciones} contentContainerStyle={styles.lista}>
            {pregunta ? (
              <>
                <AppText variant="label">{pregunta}</AppText>
                {state.opciones.length === 0 ? (
                  <AppText tone="muted" testID="incidencia-sin-opciones">
                    {t('partido.flujo.sinJugadores')}
                  </AppText>
                ) : (
                  state.opciones.map((o) => (
                    <Button
                      key={o.uid}
                      testID={`opcion-jugador-${o.uid}`}
                      variant="secondary"
                      size="field"
                      label={o.texto}
                      onPress={() => actions.elegir(o.uid)}
                      disabled={state.submitting}
                    />
                  ))
                )}
              </>
            ) : null}
            {f.paso === 'rival' ? (
              <TextField
                testID="input-dorsal-rival"
                label={t('partido.flujo.dorsalRival')}
                hint={t('common.optional')}
                value={f.dorsal}
                onChangeText={actions.setDorsalRival}
                keyboardType="number-pad"
                maxLength={2}
              />
            ) : null}
            {f.paso === 'confirmar' ? (
              <>
                <AppText testID="incidencia-resumen">
                  {f.tipoFinal === 'segunda_amarilla'
                    ? t('partido.flujo.segundaAmarilla')
                    : t('partido.flujo.confirmar', { tipo: tipoTexto })}
                </AppText>
                {state.opcionesAsistencia.length > 0 ? (
                  <>
                    <AppText variant="label">{t('partido.flujo.asistencia')}</AppText>
                    <View style={styles.chips}>
                      {state.opcionesAsistencia.map((o) => (
                        <Button
                          key={o.uid}
                          testID={`opcion-asistencia-${o.uid}`}
                          variant={f.asistencia_uid === o.uid ? 'primary' : 'secondary'}
                          label={o.texto}
                          onPress={() =>
                            actions.elegirAsistencia(f.asistencia_uid === o.uid ? null : o.uid)
                          }
                        />
                      ))}
                    </View>
                  </>
                ) : null}
              </>
            ) : null}
          </ScrollView>
          {f.error ? (
            <InlineNotification
              kind="error"
              testID="incidencia-error"
              message={t(`partido.errores.${f.error}`)}
            />
          ) : null}
          {state.error ? <InlineNotification kind="error" message={t(state.error)} /> : null}
          {f.paso === 'confirmar' || f.paso === 'rival' ? (
            <Button
              testID="btn-confirmar-incidencia"
              size="field"
              variant={
                f.tipo === 'roja' || f.tipoFinal === 'segunda_amarilla' ? 'danger' : 'primary'
              }
              label={t('partido.flujo.registrar')}
              onPress={actions.confirmarIncidencia}
              loading={state.submitting}
            />
          ) : null}
          <Button
            testID="btn-cancelar-incidencia"
            variant="text"
            label={t('common.cancel')}
            onPress={actions.cancelarIncidencia}
            disabled={state.submitting}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexTexto: { flex: 1, flexShrink: 1 },
  centro: { textAlign: 'center' },
  derecha: { textAlign: 'right' },
  marcador: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  equipo: { flex: 1, alignItems: 'center', gap: 2 },
  medio: { alignItems: 'center', gap: 4, minWidth: 96 },
  columnas: { flexDirection: 'row', gap: spacing.xs },
  columna: { flex: 1, gap: spacing.xs },
  botonInc: {
    minHeight: touchTarget.field,
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.sm,
  },
  timeline: { gap: spacing.xs },
  filaTimeline: { alignItems: 'center', gap: spacing.xs },
  filaCorregible: { minHeight: touchTarget.min, borderRadius: radius.sm },
  minuto: { minWidth: 56 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  opciones: { flexGrow: 0 },
  lista: { gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
