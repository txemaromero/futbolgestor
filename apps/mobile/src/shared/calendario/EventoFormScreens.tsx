import { StyleSheet, View } from 'react-native';

import { COMPETICIONES } from '../../domain/eventos/validacion';
import { useI18n } from '../../i18n';
import type { TranslationKey } from '../../i18n/types';
import {
  AppText,
  Button,
  DateField,
  EmptyState,
  FilterChips,
  InlineNotification,
  LoadingState,
  Screen,
  SelectField,
  SwitchRow,
  TextField,
  TimeField,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import {
  AlcanceSerieSelector,
  ConflictosModal,
  DiasSemanaPicker,
  RecursosPicker,
  useSelectTexts,
} from './components';
import type { EventoScreenProps } from './navigation';
import { useEntrenamientoFormViewModel } from './useEntrenamientoFormViewModel';
import { usePartidoFormViewModel } from './usePartidoFormViewModel';

/** Estados del formulario que impiden editar: cargando, no existe, cerrado o sin temporada. */
function Bloqueo({
  cargando,
  noEncontrado,
  soloLectura,
  sinTemporada,
  sinEquipos,
  testID,
}: {
  cargando: boolean;
  noEncontrado: boolean;
  soloLectura: boolean;
  sinTemporada: boolean;
  sinEquipos: boolean;
  testID: string;
}) {
  const { t } = useI18n();
  let mensaje: TranslationKey | null = null;
  if (noEncontrado) mensaje = 'eventos.detalle.noEncontrado';
  else if (soloLectura) mensaje = 'eventos.detalle.soloLectura';
  else if (sinTemporada) mensaje = 'eventos.form.sinTemporada';
  else if (sinEquipos) mensaje = 'eventos.form.sinEquipos';
  if (!cargando && !mensaje) return null;
  return (
    <Screen testID={testID} edges={['left', 'right']}>
      {cargando ? (
        <LoadingState label={t('common.loading')} />
      ) : (
        <EmptyState
          icon="alert-circle-outline"
          title={t(mensaje ?? 'errors.unknown')}
          testID="form-bloqueado"
        />
      )}
    </Screen>
  );
}

function IndicadorConflictos({ count }: { count: number }) {
  const { t } = useI18n();
  if (count === 0) return null;
  return (
    <InlineNotification
      kind="warning"
      message={t('eventos.conflictos.indicador', { count })}
      testID="indicador-conflictos"
    />
  );
}

// ---------------------------------------------------------------------------------------
// Entrenamiento
// ---------------------------------------------------------------------------------------

export function EntrenamientoFormScreen({ route }: EventoScreenProps<'EntrenamientoForm'>) {
  const { t, language } = useI18n();
  const select = useSelectTexts();
  const { state, actions } = useEntrenamientoFormViewModel(route.params);
  const err = (k: keyof typeof state.errors) => {
    const key = state.errors[k];
    return key ? t(key) : undefined;
  };
  const bloqueo = (
    <Bloqueo
      testID="screen-entrenamiento-form"
      cargando={state.cargando}
      noEncontrado={state.noEncontrado}
      soloLectura={state.soloLectura}
      sinTemporada={state.sinTemporada}
      sinEquipos={state.equipos.length === 0 && !state.editando}
    />
  );
  if (
    state.cargando ||
    state.noEncontrado ||
    state.soloLectura ||
    state.sinTemporada ||
    (state.equipos.length === 0 && !state.editando)
  ) {
    return bloqueo;
  }
  const f = state.form;

  return (
    <Screen
      testID="screen-entrenamiento-form"
      edges={['left', 'right']}
      footer={
        <Button
          testID="btn-guardar-entrenamiento"
          label={t('common.save')}
          onPress={() => void actions.save()}
          loading={state.submitting}
          size="field"
        />
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t(state.editando ? 'eventos.form.entrenamientoEditar' : 'eventos.form.entrenamientoNuevo')}
      </AppText>
      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="form-error" />
      ) : null}
      <IndicadorConflictos count={state.conflictos.aRevisar} />
      {state.serie ? (
        <AlcanceSerieSelector
          titulo="eventos.serie.aplicarA"
          ayuda="eventos.serie.ayuda"
          serie={{
            total: state.serie.total,
            alcance: state.alcance,
            onAlcance: actions.setAlcance,
          }}
        />
      ) : null}

      {state.equipoFijo ? null : (
        <SelectField
          testID="select-equipo"
          label={t('eventos.form.equipo')}
          value={f.equipo_uid}
          items={state.equipos.map((e) => ({ value: e.uid, label: e.nombre }))}
          onChange={(v) => actions.set('equipo_uid', v)}
          placeholder={t('eventos.form.elegirEquipo')}
          error={err('equipo_uid')}
          {...select}
        />
      )}
      <DateField
        testID="input-dia"
        label={t('eventos.form.dia')}
        value={f.dia}
        onChange={(d) => actions.set('dia', d)}
        placeholder={t('eventos.form.elegirDia')}
        doneLabel={t('common.confirm')}
        language={language}
        error={err('dia')}
        minimumDate={state.temporada?.fecha_inicio}
        maximumDate={state.temporada?.fecha_fin}
      />
      <View style={styles.fila}>
        <View style={styles.flex}>
          <TimeField
            testID="input-hora-inicio"
            label={t('eventos.form.horaInicio')}
            value={f.hora_inicio}
            onChange={(h) => actions.set('hora_inicio', h)}
            placeholder="--:--"
            doneLabel={t('common.confirm')}
            language={language}
            error={err('hora_inicio')}
          />
        </View>
        <View style={styles.flex}>
          <TimeField
            testID="input-hora-fin"
            label={t('eventos.form.horaFin')}
            value={f.hora_fin}
            onChange={(h) => actions.set('hora_fin', h)}
            placeholder="--:--"
            doneLabel={t('common.confirm')}
            language={language}
            error={err('hora_fin')}
          />
        </View>
      </View>
      <RecursosPicker
        label={t('eventos.form.recursos')}
        recursos={state.recursos}
        seleccionados={f.recurso_uids}
        onAlternar={actions.alternarRecurso}
        error={err('recurso_uids')}
      />
      <TextField
        testID="input-lugar"
        label={t('eventos.form.lugar')}
        value={f.lugar}
        onChangeText={(v) => actions.set('lugar', v)}
        error={err('lugar')}
        maxLength={200}
      />
      <TextField
        testID="input-titulo"
        label={t('eventos.form.titulo')}
        value={f.titulo}
        onChangeText={(v) => actions.set('titulo', v)}
        error={err('titulo')}
        maxLength={120}
      />
      <TextField
        testID="input-descripcion"
        label={t('eventos.form.descripcion')}
        value={f.descripcion}
        onChangeText={(v) => actions.set('descripcion', v)}
        error={err('descripcion')}
        maxLength={2000}
      />
      <TextField
        testID="input-objetivos"
        label={t('eventos.form.objetivos')}
        value={f.objetivos}
        onChangeText={(v) => actions.set('objetivos', v)}
        error={err('objetivos')}
        maxLength={2000}
      />

      {state.editando ? null : (
        <>
          <SwitchRow
            testID="switch-repetir"
            label={t('eventos.form.repetir')}
            value={f.repetir}
            onValueChange={actions.alternarRepetir}
          />
          {f.repetir ? (
            <>
              <DiasSemanaPicker
                testID="dias-repeticion"
                label={t('eventos.form.diasRepeticion')}
                seleccionados={f.dias_repeticion}
                onAlternar={actions.alternarDia}
                error={err('dias_repeticion')}
              />
              <DateField
                testID="input-repetir-hasta"
                label={t('eventos.form.repetirHasta')}
                value={f.repetir_hasta}
                onChange={(d) => actions.set('repetir_hasta', d)}
                placeholder={t('eventos.form.elegirDia')}
                doneLabel={t('common.confirm')}
                language={language}
                error={err('repetir_hasta')}
                minimumDate={f.dia}
                maximumDate={state.temporada?.fecha_fin}
              />
              <AppText variant="caption" tone="muted" testID="num-ocurrencias">
                {t('eventos.form.seCrearan', { count: state.numOcurrencias })}
              </AppText>
            </>
          ) : null}
        </>
      )}

      <ConflictosModal
        visible={state.conflictos.visible}
        resumen={state.conflictos.resumen}
        nombre={state.nombre}
        onGuardar={state.conflictos.guardarIgualmente}
        onRevisar={state.conflictos.revisar}
        loading={state.submitting}
      />
    </Screen>
  );
}

// ---------------------------------------------------------------------------------------
// Partido
// ---------------------------------------------------------------------------------------

export function PartidoFormScreen({ route }: EventoScreenProps<'PartidoForm'>) {
  const { t, language } = useI18n();
  const select = useSelectTexts();
  const { state, actions } = usePartidoFormViewModel(route.params);
  const err = (k: keyof typeof state.errors) => {
    const key = state.errors[k];
    return key ? t(key) : undefined;
  };
  if (
    state.cargando ||
    state.noEncontrado ||
    state.soloLectura ||
    state.sinTemporada ||
    (state.equipos.length === 0 && !state.editando)
  ) {
    return (
      <Bloqueo
        testID="screen-partido-form"
        cargando={state.cargando}
        noEncontrado={state.noEncontrado}
        soloLectura={state.soloLectura}
        sinTemporada={state.sinTemporada}
        sinEquipos={state.equipos.length === 0 && !state.editando}
      />
    );
  }
  const f = state.form;

  return (
    <Screen
      testID="screen-partido-form"
      edges={['left', 'right']}
      footer={
        <Button
          testID="btn-guardar-partido"
          label={t('common.save')}
          onPress={() => void actions.save()}
          loading={state.submitting}
          size="field"
        />
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t(state.editando ? 'eventos.form.partidoEditar' : 'eventos.form.partidoNuevo')}
      </AppText>
      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="form-error" />
      ) : null}
      <IndicadorConflictos count={state.conflictos.aRevisar} />

      {state.equipoFijo ? null : (
        <SelectField
          testID="select-equipo"
          label={t('eventos.form.equipo')}
          value={f.equipo_uid}
          items={state.equipos.map((e) => ({ value: e.uid, label: e.nombre }))}
          onChange={actions.elegirEquipo}
          placeholder={t('eventos.form.elegirEquipo')}
          error={err('equipo_uid')}
          {...select}
        />
      )}
      <TextField
        testID="input-rival"
        label={t('eventos.form.rival')}
        value={f.rival}
        onChangeText={(v) => actions.set('rival', v)}
        error={err('rival')}
        maxLength={100}
      />
      <FilterChips
        testID="partido-condicion"
        label={t('eventos.form.condicion')}
        options={[
          { value: 'local', label: t('eventos.condiciones.local') },
          { value: 'visitante', label: t('eventos.condiciones.visitante') },
        ]}
        selected={f.condicion}
        onSelect={(v) => v && actions.set('condicion', v)}
      />
      <DateField
        testID="input-dia"
        label={t('eventos.form.dia')}
        value={f.dia}
        onChange={(d) => actions.set('dia', d)}
        placeholder={t('eventos.form.elegirDia')}
        doneLabel={t('common.confirm')}
        language={language}
        error={err('dia')}
        minimumDate={state.temporada?.fecha_inicio}
        maximumDate={state.temporada?.fecha_fin}
      />
      <View style={styles.fila}>
        <View style={styles.flex}>
          <TimeField
            testID="input-hora-inicio"
            label={t('eventos.form.hora')}
            value={f.hora_inicio}
            onChange={(h) => actions.set('hora_inicio', h)}
            placeholder="--:--"
            doneLabel={t('common.confirm')}
            language={language}
            error={err('hora_inicio')}
          />
        </View>
        <View style={styles.flex}>
          <TimeField
            testID="input-concentracion"
            label={t('eventos.form.concentracion')}
            value={f.hora_concentracion}
            onChange={(h) => actions.set('hora_concentracion', h)}
            placeholder={t('eventos.form.sinConcentracion')}
            doneLabel={t('common.confirm')}
            language={language}
            error={err('hora_concentracion')}
            onClear={() => actions.set('hora_concentracion', null)}
            clearLabel={t('eventos.form.quitarConcentracion')}
          />
        </View>
      </View>
      <RecursosPicker
        label={t('eventos.form.recursos')}
        recursos={state.recursos}
        seleccionados={f.recurso_uids}
        onAlternar={actions.alternarRecurso}
        error={err('recurso_uids')}
      />
      <TextField
        testID="input-lugar"
        label={t('eventos.form.lugar')}
        value={f.lugar}
        onChangeText={(v) => actions.set('lugar', v)}
        error={err('lugar')}
        maxLength={200}
      />
      <FilterChips
        testID="partido-competicion"
        label={t('eventos.form.competicion')}
        options={COMPETICIONES.map((c) => ({ value: c, label: t(`eventos.competiciones.${c}`) }))}
        selected={f.competicion}
        onSelect={(v) => v && actions.set('competicion', v)}
      />
      <TextField
        testID="input-jornada"
        label={t('eventos.form.jornada')}
        value={f.jornada}
        onChangeText={(v) => actions.set('jornada', v)}
        keyboardType="number-pad"
        error={err('jornada')}
        maxLength={3}
      />
      <View style={styles.fila}>
        <View style={styles.flex}>
          <TextField
            testID="input-partes"
            label={t('eventos.form.partes')}
            value={f.partes}
            onChangeText={(v) => actions.set('partes', v)}
            keyboardType="number-pad"
            error={err('partes')}
            maxLength={1}
          />
        </View>
        <View style={styles.flex}>
          <TextField
            testID="input-minutos"
            label={t('eventos.form.minutosPorParte')}
            value={f.minutos_por_parte}
            onChangeText={(v) => actions.set('minutos_por_parte', v)}
            keyboardType="number-pad"
            error={err('minutos_por_parte')}
            maxLength={2}
          />
        </View>
      </View>
      {state.duracion !== null ? (
        <AppText variant="caption" tone="muted" testID="duracion-prevista">
          {t('eventos.form.duracionPrevista', { minutos: state.duracion })}
        </AppText>
      ) : null}
      {state.sistemas.length > 0 ? (
        <SelectField
          testID="select-sistema"
          label={t('eventos.form.sistema')}
          value={f.sistema_juego_uid}
          items={state.sistemas.map((s) => ({ value: s.uid, label: s.nombre }))}
          onChange={(v) => actions.set('sistema_juego_uid', v)}
          placeholder={t('eventos.form.sinSistema')}
          noneLabel={t('eventos.form.sinSistema')}
          {...select}
        />
      ) : null}

      <ConflictosModal
        visible={state.conflictos.visible}
        resumen={state.conflictos.resumen}
        nombre={state.nombre}
        onGuardar={state.conflictos.guardarIgualmente}
        onRevisar={state.conflictos.revisar}
        loading={state.submitting}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
