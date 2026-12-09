import { StyleSheet, View } from 'react-native';

import { useI18n } from '../../i18n';
import { MODALIDADES, POSICIONES, type Posicion } from '../../models';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  FilterChips,
  FootballPitch,
  InlineNotification,
  ListRow,
  Screen,
  SectionHeader,
  SelectField,
  StatusChip,
  TextField,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { BorrarConConfirmacion, ListaEstado, NuevoButton } from '../components';
import type { GestionScreenProps } from '../navigation';
import { useSistemaEditorViewModel, useSistemasViewModel } from './useSistemasViewModel';

export function SistemasScreen() {
  const { t } = useI18n();
  const { state, actions } = useSistemasViewModel();
  return (
    <Screen testID="screen-sistemas" edges={['left', 'right']}>
      <NuevoButton
        testID="btn-nuevo-sistema"
        label={t('coordinador.sistemas.nuevo')}
        onPress={actions.nuevo}
      />
      <Button
        testID="btn-sembrar-sistemas"
        variant="secondary"
        icon="sparkles-outline"
        label={t('coordinador.sistemas.sembrar')}
        onPress={() => void actions.sembrar()}
        loading={state.submitting}
      />
      {state.error ? <InlineNotification kind="error" message={t(state.error)} /> : null}
      <ListaEstado loading={state.loading}>
        <Card>
          <View testID="list-sistemas">
            {state.grupos.length === 0 ? (
              <EmptyState icon="football-outline" title={t('coordinador.sistemas.vacio')} />
            ) : null}
            {state.grupos.map((g) => (
              <View key={g.modalidad}>
                <SectionHeader title={t(`coordinador.modalidades.${g.modalidad}`)} />
                {g.sistemas.map((s) => (
                  <ListRow
                    key={s.uid}
                    testID={`sistema-${s.uid}`}
                    title={s.nombre}
                    subtitle={t('coordinador.sistemas.jugadores', { n: s.num_jugadores })}
                    trailing={
                      s.predefinido ? (
                        <StatusChip tone="info" label={t('coordinador.sistemas.predefinido')} />
                      ) : null
                    }
                    onPress={() => actions.editar(s.uid)}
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

/** Editor visual (RF-015): tocar un puesto para elegirlo y tocar el campo para moverlo. */
export function SistemaEditorScreen({ route }: GestionScreenProps<'SistemaEditor'>) {
  const { t } = useI18n();
  const { state, actions } = useSistemaEditorViewModel(route.params?.sistemaUid);
  const { form } = state;
  const corto = (p: Posicion) => t(`coordinador.posicionesCortas.${p}`);
  const seleccionada = state.seleccion !== null ? form.posiciones[state.seleccion] : undefined;
  const err = (k: keyof typeof state.errors) => {
    const key = state.errors[k];
    return key ? t(key) : undefined;
  };
  return (
    <Screen
      testID="screen-sistema-editor"
      edges={['left', 'right']}
      footer={
        <Button
          testID="btn-guardar-sistema"
          label={t('common.save')}
          onPress={() => void actions.save()}
          loading={state.submitting}
          size="field"
        />
      }
    >
      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="form-error" />
      ) : null}
      <TextField
        testID="input-sistema-nombre"
        label={t('coordinador.nombre')}
        hint={t('coordinador.sistemas.nombreAyuda')}
        value={form.nombre}
        onChangeText={actions.setNombre}
        error={err('nombre')}
        maxLength={30}
      />
      <FilterChips
        testID="sistema-modalidad"
        label={t('coordinador.modalidad')}
        options={MODALIDADES.map((m) => ({ value: m, label: t(`coordinador.modalidades.${m}`) }))}
        selected={form.modalidad}
        onSelect={(m) => m && actions.setModalidad(m)}
      />
      <AppText variant="caption" tone="muted">
        {t('coordinador.sistemas.ayudaEditor')}
      </AppText>
      <FootballPitch
        testID="campo-sistema"
        accessibilityLabel={t('coordinador.sistemas.campo')}
        markers={form.posiciones.map((p, i) => ({
          key: `${i}`,
          x: p.x,
          y: p.y,
          label: corto(p.posicion),
          accessibilityLabel: t(`coordinador.posiciones.${p.posicion}`),
          selected: state.seleccion === i,
        }))}
        onPressMarker={actions.seleccionar}
        onPressPitch={actions.moverA}
      />
      {err('posiciones') ? (
        <AppText tone="error" testID="sistema-error-posiciones">
          {err('posiciones')}
        </AppText>
      ) : null}
      {seleccionada ? (
        <Card title={t(`coordinador.posiciones.${seleccionada.posicion}`)} testID="card-puesto">
          <View style={styles.flechas}>
            <Button
              testID="btn-mover-izquierda"
              variant="secondary"
              icon="arrow-back"
              label={t('coordinador.sistemas.izquierda')}
              onPress={() => actions.desplazar(-1, 0)}
            />
            <Button
              testID="btn-mover-arriba"
              variant="secondary"
              icon="arrow-up"
              label={t('coordinador.sistemas.adelante')}
              onPress={() => actions.desplazar(0, -1)}
            />
            <Button
              testID="btn-mover-abajo"
              variant="secondary"
              icon="arrow-down"
              label={t('coordinador.sistemas.atras')}
              onPress={() => actions.desplazar(0, 1)}
            />
            <Button
              testID="btn-mover-derecha"
              variant="secondary"
              icon="arrow-forward"
              label={t('coordinador.sistemas.derecha')}
              onPress={() => actions.desplazar(1, 0)}
            />
          </View>
          <SelectField
            testID="select-puesto"
            label={t('coordinador.sistemas.puesto')}
            placeholder={t('coordinador.elegir')}
            value={seleccionada.posicion}
            items={POSICIONES.map((p) => ({ value: p, label: t(`coordinador.posiciones.${p}`) }))}
            onChange={(v) => v && actions.cambiarPuesto(v as Posicion)}
            searchPlaceholder={t('coordinador.buscar')}
            clearLabel={t('coordinador.limpiar')}
            closeLabel={t('common.close')}
            emptyLabel={t('coordinador.sinResultados')}
          />
        </Card>
      ) : null}
      {state.editando ? (
        <BorrarConConfirmacion
          testID="borrar-sistema"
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

const styles = StyleSheet.create({
  flechas: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
