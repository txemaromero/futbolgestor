import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useI18n } from '../../i18n';
import {
  AppText,
  Button,
  Card,
  ConfirmModal,
  DateField,
  EmptyState,
  InlineNotification,
  LoadingState,
  Screen,
  SearchableSelectModal,
  SectionHeader,
  TextField,
  TimeField,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { ConflictosModal, useSelectTexts, useTextosEvento } from '../calendario/components';
import type { EventoScreenProps } from '../calendario/navigation';
import { Indicadores, JugadorConvocable } from './components';
import { useConvocatoriaFormViewModel } from './useConvocatoriaFormViewModel';

/** Crear o editar la convocatoria de un evento (§8.4, CU-02). */
export function ConvocatoriaFormScreen({ route }: EventoScreenProps<'ConvocatoriaForm'>) {
  const { t, language } = useI18n();
  const select = useSelectTexts();
  const textos = useTextosEvento();
  const { state, actions } = useConvocatoriaFormViewModel(route.params);
  const [buscandoExterno, setBuscandoExterno] = useState(false);
  const err = (k: keyof typeof state.errors) => {
    const key = state.errors[k];
    return key ? t(key) : undefined;
  };

  if (state.cargando) {
    return (
      <Screen testID="screen-convocatoria-form" edges={['left', 'right']}>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }
  if (!state.evento || !state.editable) {
    const mensaje = state.noEncontrado
      ? 'eventos.detalle.noEncontrado'
      : state.sinPermiso
        ? 'convocatorias.form.sinPermiso'
        : state.evento?.estado !== 'programado'
          ? 'convocatorias.form.soloProgramados'
          : 'convocatorias.form.noEditable';
    return (
      <Screen testID="screen-convocatoria-form" edges={['left', 'right']}>
        <EmptyState
          icon="alert-circle-outline"
          title={t(mensaje)}
          testID="convocatoria-bloqueada"
        />
      </Screen>
    );
  }
  const ev = state.evento;
  const f = state.form;

  return (
    <Screen
      testID="screen-convocatoria-form"
      edges={['left', 'right']}
      footer={
        state.publicada ? (
          <Button
            testID="btn-guardar-convocatoria"
            label={t('convocatorias.form.guardarCambios')}
            onPress={() => void actions.publicar()}
            loading={state.submitting}
            size="field"
          />
        ) : (
          <View style={styles.acciones}>
            <View style={styles.flex}>
              <Button
                testID="btn-borrador-convocatoria"
                variant="secondary"
                label={t('convocatorias.form.guardarBorrador')}
                onPress={() => void actions.guardarBorrador()}
                disabled={state.submitting}
                size="field"
              />
            </View>
            <View style={styles.flex}>
              <Button
                testID="btn-publicar-convocatoria"
                icon="send-outline"
                label={t('convocatorias.form.publicar')}
                onPress={() => void actions.publicar()}
                loading={state.submitting}
                size="field"
              />
            </View>
          </View>
        )
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t(state.conv ? 'convocatorias.form.tituloEditar' : 'convocatorias.form.tituloNuevo')}
      </AppText>
      <AppText tone="muted" testID="convocatoria-evento">
        {[textos.titulo(ev), textos.cuando(ev), ev.lugar].join(' · ')}
      </AppText>
      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="form-error" />
      ) : null}

      <SectionHeader title={t('convocatorias.form.jugadoresEquipo')} />
      <View style={styles.fila}>
        <AppText variant="caption" testID="num-convocados" style={styles.flex}>
          {t('convocatorias.form.seleccionados', { count: state.numConvocados })}
        </AppText>
        <Button
          testID="btn-marcar-todos"
          variant="text"
          label={t('convocatorias.form.todos')}
          onPress={actions.marcarTodos}
        />
        <Button
          testID="btn-desmarcar-todos"
          variant="text"
          label={t('convocatorias.form.ninguno')}
          onPress={actions.desmarcarTodos}
        />
      </View>
      {err('jugadores_uids') ? (
        <AppText variant="caption" tone="error" testID="jugadores-error">
          {err('jugadores_uids')}
        </AppText>
      ) : null}
      <AppText variant="caption" tone="muted">
        {t('convocatorias.indicadores.leyenda')}
      </AppText>
      {state.sinMarcar.length > 0 ? (
        <AppText variant="caption" testID="propuesta-sin-marcar">
          {t('convocatorias.form.sinMarcar', { nombres: state.sinMarcar.join(', ') })}
        </AppText>
      ) : null}
      <Card>
        {state.plantilla.map((j) => (
          <JugadorConvocable
            key={j.uid}
            testID={`jugador-${j.uid}`}
            nombre={j.nombre}
            persona={j.persona}
            seleccionado={j.seleccionado}
            indicadores={j.indicadores}
            onToggle={() => actions.alternarJugador(j.uid)}
          />
        ))}
      </Card>

      <SectionHeader title={t('convocatorias.form.externos')} />
      {state.externos.map((x) => (
        <View key={x.uid} style={styles.fila} testID={`externo-${x.uid}`}>
          <View style={styles.flex}>
            <AppText variant="label">{x.nombre}</AppText>
            <Indicadores indicadores={x.indicadores} />
          </View>
          <Button
            testID={`btn-quitar-externo-${x.uid}`}
            variant="text"
            icon="close"
            label={t('convocatorias.form.quitarExterno', { nombre: x.nombre })}
            onPress={() => actions.quitarExterno(x.uid)}
          />
        </View>
      ))}
      <Button
        testID="btn-anadir-externos"
        variant="secondary"
        icon="person-add-outline"
        label={t('convocatorias.form.anadirExternos')}
        onPress={() => setBuscandoExterno(true)}
        disabled={state.externosDisponibles.length === 0}
      />
      <SearchableSelectModal
        testID="modal-externos"
        visible={buscandoExterno}
        title={t('convocatorias.form.anadirExternos')}
        items={state.externosDisponibles.map((x) => ({
          value: x.value,
          label: x.label,
          sublabel: x.lesion
            ? `${x.sublabel} · ● ${t('convocatorias.indicadores.lesion')}`
            : x.sublabel,
        }))}
        selected={[]}
        onSelect={(uid) => {
          actions.anadirExterno(uid);
          setBuscandoExterno(false);
        }}
        onClose={() => setBuscandoExterno(false)}
        {...select}
      />

      <TextField
        testID="input-mensaje-convocatoria"
        label={t('convocatorias.form.mensaje')}
        value={f.mensaje}
        onChangeText={actions.setMensaje}
        error={err('mensaje')}
        maxLength={1000}
      />
      <View style={styles.fila}>
        <View style={styles.flex}>
          <DateField
            testID="input-cierre-dia"
            label={t('convocatorias.form.cierre')}
            value={f.cierre_respuestas_en}
            onChange={actions.setCierreDia}
            placeholder="—"
            doneLabel={t('common.confirm')}
            language={language}
            error={err('cierre_respuestas_en')}
            maximumDate={ev.inicio}
          />
        </View>
        <View style={styles.flex}>
          <TimeField
            testID="input-cierre-hora"
            label={t('convocatorias.form.cierreHora')}
            value={f.cierre_respuestas_en}
            onChange={actions.setCierreHora}
            placeholder="--:--"
            doneLabel={t('common.confirm')}
            language={language}
          />
        </View>
      </View>

      <ConfirmModal
        testID="modal-pocos-jugadores"
        visible={state.paso?.tipo === 'pocos'}
        title={t('convocatorias.pocos.titulo')}
        body={t('convocatorias.pocos.cuerpo', {
          convocados: state.numConvocados,
          necesarios: state.paso?.tipo === 'pocos' ? state.paso.necesarios : 0,
        })}
        confirmLabel={t('convocatorias.pocos.continuar')}
        cancelLabel={t('common.cancel')}
        onConfirm={actions.continuarPocos}
        onCancel={actions.revisar}
        loading={state.submitting}
      />
      <ConflictosModal
        visible={state.paso?.tipo === 'conflictos'}
        resumen={state.paso?.tipo === 'conflictos' ? state.paso.resumen : null}
        nombre={state.nombre}
        onGuardar={actions.guardarIgualmente}
        onRevisar={actions.revisar}
        loading={state.submitting}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  acciones: { flexDirection: 'row', gap: spacing.xs },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
});
