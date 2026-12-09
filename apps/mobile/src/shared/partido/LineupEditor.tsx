import { Animated, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { FilaAlineacion, SeccionAlineacion } from '../../domain/partido/alineacion';
import { useI18n } from '../../i18n';
import {
  AppText,
  Button,
  FootballPitch,
  InlineNotification,
  SectionHeader,
  SelectField,
  TextField,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { radius, spacing, touchTarget } from '../../ui/tokens';
import { useLineupEditorViewModel, type LineupEditorParams } from './useLineupEditorViewModel';

type VM = ReturnType<typeof useLineupEditorViewModel>;

/** Ficha del banquillo que se arrastra al campo (reservas y disponibles). */
function FichaArrastrable({ fila, vm }: { fila: FilaAlineacion; vm: VM }) {
  const { t } = useI18n();
  const { palette } = useTheme();
  const { state, actions } = vm;
  const activa = state.arrastrando === fila.jugador_uid;
  const corto = fila.nombre.split(' ')[0] ?? fila.nombre;
  return (
    <Animated.View
      testID={`ficha-${fila.jugador_uid}`}
      accessibilityRole="button"
      accessibilityLabel={t('partido.alineacion.arrastrar', { nombre: fila.nombre })}
      onLayout={(e) => actions.layoutChip(fila.jugador_uid, e.nativeEvent.layout)}
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) =>
        actions.inicioArrastre(fila.jugador_uid, e.nativeEvent.pageX, e.nativeEvent.pageY)
      }
      onResponderMove={(e) => actions.moverArrastre(e.nativeEvent.pageX, e.nativeEvent.pageY)}
      onResponderRelease={(e) =>
        actions.soltar(fila.jugador_uid, e.nativeEvent.pageX, e.nativeEvent.pageY)
      }
      onResponderTerminate={actions.cancelarArrastre}
      style={[
        styles.ficha,
        {
          borderColor: fila.seccion === 'reservas' ? palette.primary : palette.border,
          backgroundColor: palette.surface,
        },
        activa
          ? {
              zIndex: 10,
              elevation: 4,
              transform: [
                { translateX: state.desplazamiento.dx },
                { translateY: state.desplazamiento.dy },
              ],
            }
          : null,
      ]}
    >
      <AppText variant="label">{fila.dorsal === null ? '–' : String(fila.dorsal)}</AppText>
      <AppText variant="caption" numberOfLines={1}>
        {corto}
      </AppText>
    </Animated.View>
  );
}

function Fila({ fila, vm }: { fila: FilaAlineacion; vm: VM }) {
  const { t } = useI18n();
  const { palette } = useTheme();
  const { actions } = vm;
  const u = fila.jugador_uid;
  const enAlineacion = fila.seccion !== 'disponibles';
  return (
    <View testID={`lineup-fila-${u}`} style={[styles.fila, { borderColor: palette.border }]}>
      <View style={styles.filaCabecera}>
        <AppText variant="label" style={styles.flex}>
          {fila.dorsal === null ? fila.nombre : `${fila.dorsal} · ${fila.nombre}`}
        </AppText>
        {fila.posicion ? (
          <AppText variant="caption" tone="muted">
            {t(`coordinador.posicionesCortas.${fila.posicion}`)}
          </AppText>
        ) : null}
      </View>
      {fila.ausente ? (
        <AppText variant="caption" tone="error" testID={`lineup-ausente-${u}`}>
          {t('partido.alineacion.ausente')}
        </AppText>
      ) : null}
      <View style={styles.filaAcciones}>
        {enAlineacion ? (
          <View style={styles.dorsal}>
            <TextField
              testID={`input-dorsal-${u}`}
              label={t('partido.alineacion.dorsal')}
              value={fila.dorsal ? String(fila.dorsal) : ''}
              onChangeText={(v) => actions.dorsal(u, v)}
              keyboardType="number-pad"
              maxLength={2}
            />
          </View>
        ) : null}
        {fila.seccion !== 'titulares' ? (
          <Button
            testID={`btn-titular-${u}`}
            variant="secondary"
            icon="football-outline"
            label={t('partido.alineacion.aTitular')}
            onPress={() => actions.titular(u)}
          />
        ) : null}
        {fila.seccion !== 'reservas' ? (
          <Button
            testID={`btn-reserva-${u}`}
            variant="secondary"
            icon="swap-vertical-outline"
            label={t('partido.alineacion.aReserva')}
            onPress={() => actions.reserva(u)}
          />
        ) : null}
        {enAlineacion ? (
          <Button
            testID={`btn-quitar-${u}`}
            variant="text"
            icon="close-outline"
            label={t('partido.alineacion.quitar')}
            onPress={() => actions.quitar(u)}
          />
        ) : null}
      </View>
    </View>
  );
}

const SECCIONES: readonly SeccionAlineacion[] = ['titulares', 'reservas', 'disponibles'];

/**
 * `LineupEditor` (§8.7): modal con el sistema, el campo SVG, el banquillo arrastrable y las
 * secciones ordenadas por dorsal. Solo se abre con el partido programado.
 */
export function LineupEditor(props: LineupEditorParams) {
  const { t } = useI18n();
  const { palette } = useTheme();
  const vm = useLineupEditorViewModel(props);
  const { state, actions } = vm;
  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={actions.cerrar}
      testID="lineup-editor-modal"
    >
      <SafeAreaView style={[styles.flex, { backgroundColor: palette.background }]}>
        <ScrollView
          testID="lineup-scroll"
          scrollEnabled={state.arrastrando === null && state.arrastrandoPuesto === null}
          contentContainerStyle={styles.contenido}
          keyboardShouldPersistTaps="handled"
        >
          <AppText variant="title" accessibilityRole="header">
            {t('partido.alineacion.titulo')}
          </AppText>
          <SelectField
            testID="lineup-sistema"
            label={t('partido.alineacion.sistema')}
            placeholder={t('coordinador.elegir')}
            value={state.sistemaUid}
            items={state.sistemas}
            onChange={actions.elegirSistema}
            searchPlaceholder={t('coordinador.buscar')}
            clearLabel={t('coordinador.limpiar')}
            closeLabel={t('common.close')}
            emptyLabel={t('coordinador.sinResultados')}
          />
          <AppText
            variant="subtitle"
            tone={state.completa ? 'success' : 'default'}
            testID="lineup-contador"
          >
            {state.contador}
          </AppText>
          <AppText variant="caption" tone="muted">
            {t('partido.alineacion.ayuda')}
          </AppText>
          <View style={styles.zona} onLayout={(e) => actions.layoutCampo(e.nativeEvent.layout)}>
            <FootballPitch
              testID="lineup-campo"
              accessibilityLabel={t('partido.alineacion.campo')}
              markers={state.marcadores}
              onPressMarker={actions.tocarPuesto}
              canDragMarker={actions.puedeArrastrarPuesto}
              onDragMarker={actions.arrastrePuesto}
              onDropMarker={actions.soltarPuesto}
            />
            <View
              style={styles.banquillo}
              testID="lineup-banquillo"
              onLayout={(e) => actions.layoutBanco(e.nativeEvent.layout)}
            >
              {state.banquillo.map((f) => (
                <FichaArrastrable key={f.jugador_uid} fila={f} vm={vm} />
              ))}
            </View>
          </View>
          {state.error ? (
            <InlineNotification
              kind="error"
              testID="lineup-error"
              message={t(`partido.alineacion.errores.${state.error}`)}
            />
          ) : null}
          {state.errorGuardar ? (
            <InlineNotification kind="error" message={t(state.errorGuardar)} />
          ) : null}
          {SECCIONES.map((s) => (
            <View key={s} style={styles.seccion} testID={`lineup-seccion-${s}`}>
              <SectionHeader
                title={t(`partido.alineacion.secciones.${s}`, {
                  count: state.secciones[s].length,
                })}
              />
              {state.secciones[s].length === 0 ? (
                <AppText variant="caption" tone="muted">
                  {t('partido.alineacion.vacia')}
                </AppText>
              ) : (
                state.secciones[s].map((f) => <Fila key={f.jugador_uid} fila={f} vm={vm} />)
              )}
            </View>
          ))}
        </ScrollView>
        <View style={[styles.pie, { borderColor: palette.border }]}>
          <View style={styles.flex}>
            <Button
              testID="btn-cancelar-alineacion"
              variant="secondary"
              label={t('common.cancel')}
              onPress={actions.cerrar}
              disabled={state.submitting}
            />
          </View>
          <View style={styles.flex}>
            <Button
              testID="btn-guardar-alineacion"
              icon="save-outline"
              label={t('common.save')}
              onPress={() => void actions.guardar()}
              loading={state.submitting}
            />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  contenido: { padding: spacing.md, gap: spacing.sm },
  zona: { position: 'relative', gap: spacing.sm },
  banquillo: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  ficha: {
    minWidth: touchTarget.field,
    minHeight: touchTarget.min,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seccion: { gap: spacing.xs },
  fila: { borderWidth: 1, borderRadius: radius.sm, padding: spacing.xs, gap: spacing.xs },
  filaCabecera: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  filaAcciones: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: spacing.xs },
  dorsal: { width: 96 },
  pie: { flexDirection: 'row', gap: spacing.xs, padding: spacing.md, borderTopWidth: 1 },
});
