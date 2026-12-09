import { StyleSheet, View } from 'react-native';

import { useI18n } from '../../i18n';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  InlineNotification,
  ListRow,
  LoadingState,
  Screen,
  SectionHeader,
  SelectField,
  StatusChip,
  SwitchRow,
  TextField,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { BorrarConConfirmacion, ListaEstado, NuevoButton, TemporadaPicker } from '../components';
import type { GestionScreenProps } from '../navigation';
import {
  useEquipoDetalleViewModel,
  useEquipoFormViewModel,
  useEquiposViewModel,
} from './useEquiposViewModel';

export function EquiposScreen() {
  const { t } = useI18n();
  const { state, actions } = useEquiposViewModel();
  return (
    <Screen testID="screen-equipos" edges={['left', 'right']}>
      <TemporadaPicker />
      <NuevoButton
        testID="btn-nuevo-equipo"
        label={t('coordinador.equipos.nuevo')}
        onPress={actions.nuevo}
        disabled={!state.editable}
      />
      <ListaEstado loading={state.loading}>
        <Card>
          <View testID="list-equipos">
            {state.grupos.length === 0 ? (
              <EmptyState icon="shirt-outline" title={t('coordinador.equipos.vacio')} />
            ) : null}
            {state.grupos.map((g) => (
              <View key={g.uid || 'sin-categoria'}>
                <SectionHeader title={g.categoria ?? t('coordinador.sinCategoria')} />
                {g.equipos.map((e) => (
                  <ListRow
                    key={e.uid}
                    testID={`equipo-${e.uid}`}
                    title={e.nombre}
                    subtitle={t('coordinador.equipos.resumen', {
                      jugadores: e.jugadores_uids.length,
                      staff: e.entrenadores_uids.length + e.ayudantes_uids.length,
                    })}
                    trailing={e.es_activo ? null : <StatusChip label={t('coordinador.inactivo')} />}
                    onPress={() => actions.abrir(e.uid)}
                  />
                ))}
              </View>
            ))}
          </View>
        </Card>
      </ListaEstado>
    </Screen>
  );
}

export function EquipoFormScreen({ route }: GestionScreenProps<'EquipoForm'>) {
  const { t } = useI18n();
  const { state, actions } = useEquipoFormViewModel(route.params?.equipoUid);
  const err = (k: keyof typeof state.errors) => {
    const key = state.errors[k];
    return key ? t(key) : undefined;
  };
  const select = {
    searchPlaceholder: t('coordinador.buscar'),
    clearLabel: t('coordinador.limpiar'),
    closeLabel: t('common.close'),
    emptyLabel: t('coordinador.sinResultados'),
    placeholder: t('coordinador.elegir'),
  };
  return (
    <Screen
      testID="screen-equipo-form"
      edges={['left', 'right']}
      footer={
        state.editable ? (
          <Button
            testID="btn-guardar-equipo"
            label={t('common.save')}
            onPress={() => void actions.save()}
            loading={state.submitting}
            size="field"
          />
        ) : null
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t(state.editando ? 'coordinador.equipos.editar' : 'coordinador.equipos.nuevo')}
      </AppText>
      {!state.editable ? (
        <InlineNotification kind="info" message={t('coordinador.temporadas.soloLectura')} />
      ) : null}
      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="form-error" />
      ) : null}
      <TextField
        testID="input-equipo-nombre"
        label={t('coordinador.nombre')}
        value={state.form.nombre}
        onChangeText={(v) => actions.set('nombre', v)}
        error={err('nombre')}
        maxLength={80}
      />
      <SelectField
        {...select}
        testID="select-equipo-categoria"
        label={t('coordinador.categoria')}
        value={state.form.categoria_uid}
        items={state.categorias.map((c) => ({
          value: c.uid,
          label: c.nombre,
          sublabel: c.modalidad,
        }))}
        onChange={(v) => actions.set('categoria_uid', v)}
        error={err('categoria_uid')}
      />
      <SelectField
        {...select}
        testID="select-equipo-division"
        label={t('coordinador.division')}
        noneLabel={t('coordinador.ninguna')}
        value={state.form.division_uid}
        items={state.divisiones.map((d) => ({ value: d.uid, label: d.nombre }))}
        onChange={(v) => actions.set('division_uid', v)}
      />
      <SelectField
        {...select}
        testID="select-equipo-sistema"
        label={t('coordinador.equipos.sistema')}
        noneLabel={t('coordinador.ninguno')}
        value={state.form.sistema_juego_uid}
        items={state.sistemas.map((s) => ({
          value: s.uid,
          label: s.nombre,
          sublabel: s.modalidad,
        }))}
        onChange={(v) => actions.set('sistema_juego_uid', v)}
      />
      <TextField
        testID="input-equipo-max"
        label={t('coordinador.equipos.maxJugadores')}
        hint={t('coordinador.equipos.maxAyuda')}
        value={state.form.max_jugadores}
        onChangeText={(v) => actions.set('max_jugadores', v)}
        error={err('max_jugadores')}
        keyboardType="number-pad"
        maxLength={2}
      />
      <SwitchRow
        testID="switch-equipo-activo"
        label={t('coordinador.activo')}
        value={state.form.es_activo}
        onValueChange={(v) => actions.set('es_activo', v)}
      />
      {state.editando && state.editable ? (
        <BorrarConConfirmacion
          testID="borrar-equipo"
          visible={state.confirmarBorrado}
          onPedir={actions.pedirBorrado}
          onCancelar={actions.cancelarBorrado}
          onConfirmar={() => void actions.eliminar()}
          loading={state.submitting}
        />
      ) : null}
    </Screen>
  );
}

export function EquipoDetalleScreen({ route }: GestionScreenProps<'EquipoDetalle'>) {
  const { t } = useI18n();
  const { state, actions } = useEquipoDetalleViewModel(route.params.equipoUid);
  if (state.loading) return <LoadingState label={t('common.loading')} />;
  if (!state.equipo) {
    return (
      <Screen testID="screen-equipo-detalle" edges={['left', 'right']}>
        <EmptyState icon="alert-circle-outline" title={t('errors.notFound')} />
      </Screen>
    );
  }
  const e = state.equipo;
  return (
    <Screen testID="screen-equipo-detalle" edges={['left', 'right']}>
      <AppText variant="title" accessibilityRole="header">
        {e.nombre}
      </AppText>
      <AppText tone="muted">
        {[state.temporadaNombre, state.categoria, state.division].filter(Boolean).join(' · ')}
      </AppText>
      <View style={styles.acciones}>
        <Button
          testID="btn-plantilla"
          icon="people-outline"
          label={t('coordinador.equipos.plantilla')}
          onPress={actions.plantilla}
        />
        <Button
          testID="btn-staff"
          variant="secondary"
          icon="clipboard-outline"
          label={t('coordinador.equipos.staff')}
          onPress={actions.staff}
        />
        <Button
          testID="btn-editar-equipo"
          variant="secondary"
          icon="create-outline"
          label={t('coordinador.editar')}
          onPress={actions.editar}
        />
      </View>
      <Card title={t('coordinador.equipos.staff')}>
        <ListRow title={state.principal ?? '—'} subtitle={t('coordinador.staff.principal')} />
        {state.entrenadores.map((n, i) => (
          <ListRow key={`ent-${i}`} title={n} subtitle={t('roles.entrenador')} />
        ))}
        {state.ayudantes.map((n, i) => (
          <ListRow key={`ayu-${i}`} title={n} subtitle={t('roles.ayudante')} />
        ))}
      </Card>
      <Card
        title={t('coordinador.equipos.plantillaN', {
          n: state.jugadores.length,
          max: state.limite,
        })}
      >
        {state.jugadores.length === 0 ? (
          <EmptyState icon="people-outline" title={t('coordinador.asignacion.plantillaVacia')} />
        ) : null}
        <View testID="list-plantilla-detalle">
          {state.jugadores.map((j) => (
            <ListRow
              key={j.uid}
              title={j.nombre}
              subtitle={j.dorsal !== null ? `#${j.dorsal}` : undefined}
            />
          ))}
        </View>
      </Card>
      {state.sistema ? (
        <AppText tone="muted">
          {t('coordinador.equipos.sistemaN', { sistema: state.sistema })}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  acciones: { gap: spacing.xs },
});
