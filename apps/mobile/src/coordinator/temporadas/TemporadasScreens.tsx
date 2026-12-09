import { View } from 'react-native';

import { formatDate, useI18n } from '../../i18n';
import {
  AppText,
  Button,
  Card,
  ConfirmModal,
  DateField,
  EmptyState,
  FilterChips,
  InlineNotification,
  ListRow,
  Screen,
  StatusChip,
  SwitchRow,
  TextField,
} from '../../ui/components';
import { ListaEstado, NuevoButton } from '../components';
import type { GestionScreenProps } from '../navigation';
import {
  useCopiarEstructuraViewModel,
  useTemporadaFormViewModel,
  useTemporadasViewModel,
} from './useTemporadasViewModel';

/** Temporadas (§8.2): CRUD, activación (una sola activa) y cierre (solo lectura). */
export function TemporadasScreen() {
  const { t, language } = useI18n();
  const { state, actions } = useTemporadasViewModel();
  const p = state.pendiente;
  return (
    <Screen testID="screen-temporadas" edges={['left', 'right']}>
      <NuevoButton
        testID="btn-nueva-temporada"
        label={t('coordinador.temporadas.nueva')}
        onPress={actions.nueva}
      />
      <Button
        testID="btn-copiar-estructura"
        variant="secondary"
        icon="copy-outline"
        label={t('coordinador.copia.titulo')}
        onPress={actions.copiar}
      />
      {state.error ? <InlineNotification kind="error" message={t(state.error)} /> : null}
      <ListaEstado loading={state.loading}>
        <Card>
          <View testID="list-temporadas">
            {(state.temporadas ?? []).length === 0 ? (
              <EmptyState icon="calendar-outline" title={t('coordinador.temporadas.vacio')} />
            ) : null}
            {(state.temporadas ?? []).map((tm) => {
              const activa = tm.uid === state.activaUid;
              const abierta = tm.estado === 'abierta';
              return (
                <View key={tm.uid}>
                  <ListRow
                    testID={`temporada-${tm.uid}`}
                    title={tm.nombre}
                    subtitle={`${formatDate(language, tm.fecha_inicio)} – ${formatDate(language, tm.fecha_fin)}`}
                    onPress={() => actions.editar(tm.uid)}
                    trailing={
                      <View>
                        {activa ? (
                          <StatusChip tone="success" label={t('coordinador.temporadas.activa')} />
                        ) : null}
                        {!abierta ? (
                          <StatusChip label={t('coordinador.temporadas.estadoCerrada')} />
                        ) : null}
                      </View>
                    }
                  />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {!activa && abierta ? (
                      <Button
                        testID={`btn-activar-${tm.uid}`}
                        variant="text"
                        label={t('coordinador.temporadas.activar')}
                        onPress={() => actions.pedir({ tipo: 'activar', temporada: tm })}
                      />
                    ) : null}
                    {abierta ? (
                      <Button
                        testID={`btn-cerrar-${tm.uid}`}
                        variant="text"
                        label={t('coordinador.temporadas.cerrar')}
                        onPress={() => actions.pedir({ tipo: 'cerrar', temporada: tm })}
                      />
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        </Card>
      </ListaEstado>
      <ConfirmModal
        testID="modal-temporada"
        visible={p !== null}
        title={
          p
            ? t(
                p.tipo === 'activar'
                  ? 'coordinador.temporadas.activar'
                  : 'coordinador.temporadas.cerrar',
              )
            : ''
        }
        body={
          p
            ? t(
                p.tipo === 'activar'
                  ? 'coordinador.temporadas.activarConfirmar'
                  : 'coordinador.temporadas.cerrarConfirmar',
                { nombre: p.temporada.nombre },
              )
            : undefined
        }
        confirmLabel={t('common.confirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void actions.confirmar()}
        onCancel={actions.cancelar}
        loading={state.submitting}
        destructive={p?.tipo === 'cerrar'}
      />
    </Screen>
  );
}

export function TemporadaFormScreen({ route }: GestionScreenProps<'TemporadaForm'>) {
  const { t, language } = useI18n();
  const { state, actions } = useTemporadaFormViewModel(route.params?.temporadaUid);
  const err = (k: keyof typeof state.errors) => {
    const key = state.errors[k];
    return key ? t(key) : undefined;
  };
  return (
    <Screen
      testID="screen-temporada-form"
      edges={['left', 'right']}
      footer={
        state.soloLectura ? null : (
          <Button
            testID="btn-guardar-temporada"
            label={t('common.save')}
            onPress={() => void actions.save()}
            loading={state.submitting}
            size="field"
          />
        )
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t(state.editando ? 'coordinador.temporadas.editar' : 'coordinador.temporadas.nueva')}
      </AppText>
      {state.soloLectura ? (
        <InlineNotification kind="info" message={t('coordinador.temporadas.soloLectura')} />
      ) : null}
      {state.formError ? <InlineNotification kind="error" message={t(state.formError)} /> : null}
      <TextField
        testID="input-temporada-nombre"
        label={t('coordinador.temporadas.nombre')}
        hint={t('coordinador.temporadas.nombreAyuda')}
        value={state.form.nombre}
        onChangeText={(v) => actions.set('nombre', v)}
        error={err('nombre')}
        editable={!state.soloLectura}
        maxLength={20}
      />
      <DateField
        testID="input-temporada-inicio"
        label={t('coordinador.temporadas.inicio')}
        value={state.form.fecha_inicio}
        onChange={(d) => actions.set('fecha_inicio', d)}
        placeholder={t('coordinador.elegirFecha')}
        doneLabel={t('common.confirm')}
        language={language}
        error={err('fecha_inicio')}
      />
      <DateField
        testID="input-temporada-fin"
        label={t('coordinador.temporadas.fin')}
        value={state.form.fecha_fin}
        onChange={(d) => actions.set('fecha_fin', d)}
        placeholder={t('coordinador.elegirFecha')}
        doneLabel={t('common.confirm')}
        language={language}
        error={err('fecha_fin')}
      />
    </Screen>
  );
}

/** Asistente «Copiar estructura a nueva temporada» (§8.2). */
export function CopiarEstructuraScreen() {
  const { t } = useI18n();
  const { state, actions } = useCopiarEstructuraViewModel();
  const opciones = state.temporadas.map((tm) => ({ value: tm.uid, label: tm.nombre }));
  return (
    <Screen
      testID="screen-copiar-estructura"
      edges={['left', 'right']}
      footer={
        <Button
          testID="btn-copiar"
          label={t('coordinador.copia.copiar')}
          onPress={() => void actions.copiar()}
          loading={state.submitting}
          disabled={!state.puedeCopiar}
          size="field"
        />
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t('coordinador.copia.titulo')}
      </AppText>
      <AppText tone="muted">{t('coordinador.copia.ayuda')}</AppText>
      {state.error ? <InlineNotification kind="error" message={t(state.error)} /> : null}
      <FilterChips
        testID="copia-origen"
        label={t('coordinador.copia.origen')}
        options={opciones}
        selected={state.form.origen}
        onSelect={actions.setOrigen}
      />
      <FilterChips
        testID="copia-destino"
        label={t('coordinador.copia.destino')}
        options={opciones}
        selected={state.form.destino}
        onSelect={actions.setDestino}
      />
      <SwitchRow
        testID="switch-copia-staff"
        label={t('coordinador.copia.incluirStaff')}
        value={state.form.incluirStaff}
        onValueChange={actions.setIncluirStaff}
      />
      {state.problema ? (
        <InlineNotification
          kind="warning"
          message={t(
            state.problema === 'misma'
              ? 'coordinador.copia.misma'
              : 'coordinador.copia.destinoCerrado',
          )}
          testID="copia-problema"
        />
      ) : null}
    </Screen>
  );
}
