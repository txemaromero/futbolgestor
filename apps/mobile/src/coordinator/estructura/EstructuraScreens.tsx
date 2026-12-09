import { View } from 'react-native';

import { aniosNacimiento } from '../../domain/coordinador/edad';
import { useI18n } from '../../i18n';
import { MODALIDADES, type Genero, type TipoRecurso } from '../../models';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  FilterChips,
  InlineNotification,
  ListRow,
  SearchBar,
  SectionHeader,
  SelectField,
  Screen,
  StatusChip,
  SwitchRow,
  TextField,
} from '../../ui/components';
import { BorrarConConfirmacion, ListaEstado, NuevoButton, TemporadaPicker } from '../components';
import type { GestionScreenProps } from '../navigation';
import { useTemporadaSeleccion } from '../TemporadaSeleccion';
import {
  useCategoriaFormViewModel,
  useCategoriasViewModel,
  useDivisionesViewModel,
  useDivisionFormViewModel,
  useRecursoFormViewModel,
  useRecursosViewModel,
} from './useEstructuraViewModel';

const GENEROS: Genero[] = ['masculino', 'femenino', 'mixto'];
export const TIPOS_RECURSO: TipoRecurso[] = ['campo', 'vestuario', 'arbitro', 'material', 'otro'];

function useSelectTexts() {
  const { t } = useI18n();
  return {
    searchPlaceholder: t('coordinador.buscar'),
    clearLabel: t('coordinador.limpiar'),
    closeLabel: t('common.close'),
    emptyLabel: t('coordinador.sinResultados'),
  };
}

// ---------------------------------------------------------------------------------------
// Categorías
// ---------------------------------------------------------------------------------------

export function CategoriasScreen() {
  const { t } = useI18n();
  const { temporada } = useTemporadaSeleccion();
  const { state, actions } = useCategoriasViewModel();
  return (
    <Screen testID="screen-categorias" edges={['left', 'right']}>
      <NuevoButton
        testID="btn-nueva-categoria"
        label={t('coordinador.categorias.nueva')}
        onPress={actions.nueva}
      />
      <SearchBar
        testID="input-buscar-categoria"
        value={state.busqueda}
        onChangeText={actions.setBusqueda}
        placeholder={t('coordinador.categorias.buscar')}
        clearLabel={t('coordinador.limpiar')}
      />
      <ListaEstado loading={state.loading}>
        <Card>
          <View testID="list-categorias">
            {state.categorias.length === 0 ? (
              <EmptyState icon="layers-outline" title={t('coordinador.categorias.vacio')} />
            ) : null}
            {state.categorias.map((c) => {
              const anios = temporada ? aniosNacimiento(c, temporada) : null;
              return (
                <ListRow
                  key={c.uid}
                  testID={`categoria-${c.uid}`}
                  title={c.nombre}
                  subtitle={[
                    t('coordinador.categorias.edades', { min: c.edad_min, max: c.edad_max }),
                    anios
                      ? t('coordinador.categorias.nacidos', {
                          desde: anios.desde,
                          hasta: anios.hasta,
                        })
                      : '',
                    t(`coordinador.generos.${c.genero}`),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  trailing={<StatusChip tone="info" label={c.modalidad} />}
                  onPress={() => actions.editar(c.uid)}
                />
              );
            })}
          </View>
        </Card>
      </ListaEstado>
    </Screen>
  );
}

export function CategoriaFormScreen({ route }: GestionScreenProps<'CategoriaForm'>) {
  const { t } = useI18n();
  const { state, actions } = useCategoriaFormViewModel(route.params?.categoriaUid);
  const err = (k: keyof typeof state.errors) => {
    const key = state.errors[k];
    return key ? t(key) : undefined;
  };
  return (
    <Screen
      testID="screen-categoria-form"
      edges={['left', 'right']}
      footer={
        <Button
          testID="btn-guardar-categoria"
          label={t('common.save')}
          onPress={() => void actions.save()}
          loading={state.submitting}
          size="field"
        />
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t(state.editando ? 'coordinador.categorias.editar' : 'coordinador.categorias.nueva')}
      </AppText>
      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="form-error" />
      ) : null}
      <TextField
        testID="input-categoria-nombre"
        label={t('coordinador.nombre')}
        value={state.form.nombre}
        onChangeText={(v) => actions.set('nombre', v)}
        error={err('nombre')}
        maxLength={60}
      />
      <TextField
        testID="input-categoria-edad-min"
        label={t('coordinador.categorias.edadMin')}
        hint={t('coordinador.categorias.edadAyuda')}
        value={state.form.edad_min}
        onChangeText={(v) => actions.set('edad_min', v)}
        error={err('edad_min')}
        keyboardType="number-pad"
        maxLength={2}
      />
      <TextField
        testID="input-categoria-edad-max"
        label={t('coordinador.categorias.edadMax')}
        value={state.form.edad_max}
        onChangeText={(v) => actions.set('edad_max', v)}
        error={err('edad_max')}
        keyboardType="number-pad"
        maxLength={2}
      />
      <FilterChips
        testID="categoria-genero"
        label={t('coordinador.categorias.genero')}
        options={GENEROS.map((g) => ({ value: g, label: t(`coordinador.generos.${g}`) }))}
        selected={state.form.genero}
        onSelect={(g) => g && actions.set('genero', g)}
      />
      <FilterChips
        testID="categoria-modalidad"
        label={t('coordinador.modalidad')}
        options={MODALIDADES.map((m) => ({ value: m, label: t(`coordinador.modalidades.${m}`) }))}
        selected={state.form.modalidad}
        onSelect={(m) => m && actions.set('modalidad', m)}
      />
      <TextField
        testID="input-categoria-orden"
        label={t('coordinador.categorias.orden')}
        value={state.form.orden}
        onChangeText={(v) => actions.set('orden', v)}
        error={err('orden')}
        keyboardType="number-pad"
        maxLength={4}
      />
      {state.editando ? (
        <BorrarConConfirmacion
          testID="borrar-categoria"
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

// ---------------------------------------------------------------------------------------
// Divisiones
// ---------------------------------------------------------------------------------------

export function DivisionesScreen() {
  const { t } = useI18n();
  const { state, actions } = useDivisionesViewModel();
  return (
    <Screen testID="screen-divisiones" edges={['left', 'right']}>
      <TemporadaPicker />
      <NuevoButton
        testID="btn-nueva-division"
        label={t('coordinador.divisiones.nueva')}
        onPress={actions.nueva}
        disabled={!state.editable}
      />
      <ListaEstado loading={state.loading}>
        <Card>
          <View testID="list-divisiones">
            {state.grupos.length === 0 ? (
              <EmptyState icon="trophy-outline" title={t('coordinador.divisiones.vacio')} />
            ) : null}
            {state.grupos.map((g) => (
              <View key={g.categoria.uid}>
                <SectionHeader title={g.categoria.nombre} />
                {g.divisiones.map((d) => (
                  <ListRow
                    key={d.uid}
                    testID={`division-${d.uid}`}
                    title={d.nombre}
                    subtitle={t('coordinador.divisiones.nivelN', { nivel: d.nivel })}
                    trailing={d.es_activa ? null : <StatusChip label={t('coordinador.inactiva')} />}
                    onPress={() => actions.editar(d.uid)}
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

export function DivisionFormScreen({ route }: GestionScreenProps<'DivisionForm'>) {
  const { t } = useI18n();
  const select = useSelectTexts();
  const { state, actions } = useDivisionFormViewModel(route.params?.divisionUid);
  const err = (k: keyof typeof state.errors) => {
    const key = state.errors[k];
    return key ? t(key) : undefined;
  };
  return (
    <Screen
      testID="screen-division-form"
      edges={['left', 'right']}
      footer={
        state.editable ? (
          <Button
            testID="btn-guardar-division"
            label={t('common.save')}
            onPress={() => void actions.save()}
            loading={state.submitting}
            size="field"
          />
        ) : null
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t(state.editando ? 'coordinador.divisiones.editar' : 'coordinador.divisiones.nueva')}
      </AppText>
      {!state.editable ? (
        <InlineNotification kind="info" message={t('coordinador.temporadas.soloLectura')} />
      ) : null}
      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="form-error" />
      ) : null}
      <TextField
        testID="input-division-nombre"
        label={t('coordinador.nombre')}
        value={state.form.nombre}
        onChangeText={(v) => actions.set('nombre', v)}
        error={err('nombre')}
        maxLength={80}
      />
      <SelectField
        {...select}
        testID="select-division-categoria"
        label={t('coordinador.categoria')}
        placeholder={t('coordinador.elegir')}
        value={state.form.categoria_uid}
        items={state.categorias.map((c) => ({ value: c.uid, label: c.nombre }))}
        onChange={(v) => actions.set('categoria_uid', v)}
        error={err('categoria_uid')}
      />
      <TextField
        testID="input-division-nivel"
        label={t('coordinador.divisiones.nivel')}
        hint={t('coordinador.divisiones.nivelAyuda')}
        value={state.form.nivel}
        onChangeText={(v) => actions.set('nivel', v)}
        error={err('nivel')}
        keyboardType="number-pad"
        maxLength={3}
      />
      <SwitchRow
        testID="switch-division-activa"
        label={t('coordinador.divisiones.enCurso')}
        value={state.form.es_activa}
        onValueChange={(v) => actions.set('es_activa', v)}
      />
      {state.editando && state.editable ? (
        <BorrarConConfirmacion
          testID="borrar-division"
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

// ---------------------------------------------------------------------------------------
// Recursos
// ---------------------------------------------------------------------------------------

export function RecursosScreen() {
  const { t } = useI18n();
  const { state, actions } = useRecursosViewModel();
  return (
    <Screen testID="screen-recursos" edges={['left', 'right']}>
      <NuevoButton
        testID="btn-nuevo-recurso"
        label={t('coordinador.recursos.nuevo')}
        onPress={actions.nuevo}
      />
      <Button
        testID="btn-disponibilidad"
        variant="secondary"
        icon="calendar-outline"
        label={t('coordinador.recursos.disponibilidad')}
        onPress={actions.disponibilidad}
      />
      <ListaEstado loading={state.loading}>
        <Card>
          <View testID="list-recursos">
            {state.recursos.length === 0 ? (
              <EmptyState icon="cube-outline" title={t('coordinador.recursos.vacio')} />
            ) : null}
            {state.recursos.map((r) => (
              <ListRow
                key={r.uid}
                testID={`recurso-${r.uid}`}
                title={r.nombre}
                subtitle={[t(`coordinador.recursos.tipos.${r.tipo}`), r.ubicacion]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={r.es_activo ? null : <StatusChip label={t('coordinador.inactivo')} />}
                onPress={() => actions.editar(r.uid)}
              />
            ))}
          </View>
        </Card>
      </ListaEstado>
    </Screen>
  );
}

export function RecursoFormScreen({ route }: GestionScreenProps<'RecursoForm'>) {
  const { t } = useI18n();
  const { state, actions } = useRecursoFormViewModel(route.params?.recursoUid);
  const err = (k: keyof typeof state.errors) => {
    const key = state.errors[k];
    return key ? t(key) : undefined;
  };
  return (
    <Screen
      testID="screen-recurso-form"
      edges={['left', 'right']}
      footer={
        <Button
          testID="btn-guardar-recurso"
          label={t('common.save')}
          onPress={() => void actions.save()}
          loading={state.submitting}
          size="field"
        />
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t(state.editando ? 'coordinador.recursos.editar' : 'coordinador.recursos.nuevo')}
      </AppText>
      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="form-error" />
      ) : null}
      <FilterChips
        testID="recurso-tipo"
        label={t('coordinador.recursos.tipo')}
        options={TIPOS_RECURSO.map((tp) => ({
          value: tp,
          label: t(`coordinador.recursos.tipos.${tp}`),
        }))}
        selected={state.form.tipo}
        onSelect={(tp) => tp && actions.set('tipo', tp)}
      />
      <TextField
        testID="input-recurso-nombre"
        label={t('coordinador.nombre')}
        value={state.form.nombre}
        onChangeText={(v) => actions.set('nombre', v)}
        error={err('nombre')}
        maxLength={80}
      />
      <TextField
        testID="input-recurso-ubicacion"
        label={t('coordinador.recursos.ubicacion')}
        value={state.form.ubicacion}
        onChangeText={(v) => actions.set('ubicacion', v)}
        error={err('ubicacion')}
        maxLength={200}
      />
      <TextField
        testID="input-recurso-notas"
        label={t('coordinador.recursos.notas')}
        value={state.form.notas}
        onChangeText={(v) => actions.set('notas', v)}
        error={err('notas')}
        maxLength={1000}
      />
      <SwitchRow
        testID="switch-recurso-activo"
        label={t('coordinador.activo')}
        value={state.form.es_activo}
        onValueChange={(v) => actions.set('es_activo', v)}
      />
      {state.editando ? (
        <BorrarConConfirmacion
          testID="borrar-recurso"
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
