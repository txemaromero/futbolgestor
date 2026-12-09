import { StyleSheet, View } from 'react-native';

import { FASES_MENSTRUALES } from '../../domain/bienestar/formularios';
import { formatDateTime, useI18n } from '../../i18n';
import type { TranslationKey } from '../../i18n/types';
import {
  AppText,
  Button,
  EmptyState,
  Escala,
  FilterChips,
  InlineNotification,
  LoadingState,
  Screen,
  TextField,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { useTextosEvento } from '../calendario/components';
import type { EventoScreenProps } from '../calendario/navigation';
import { ZonaField } from '../salud/ZonaField';
import { useBienestarFormViewModel } from './useBienestarFormViewModel';

/** Formulario de bienestar pre o post (§8.6). */
export function BienestarFormScreen({ route }: EventoScreenProps<'BienestarForm'>) {
  const { t, language } = useI18n();
  const textos = useTextosEvento();
  const { state, actions } = useBienestarFormViewModel(route.params);
  const err = (k: string) => {
    const key = (state.errores as Record<string, TranslationKey | undefined>)[k];
    return key ? t(key) : undefined;
  };
  const valor = (n: number) => t('bienestar.form.valor', { valor: n });
  const testID = 'screen-bienestar-form';

  if (state.cargando) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }
  if (!state.evento || !state.permitido) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        <EmptyState
          icon="alert-circle-outline"
          title={t(
            state.noEncontrado ? 'eventos.detalle.noEncontrado' : 'bienestar.errores.sinPermiso',
          )}
          testID="bienestar-bloqueado"
        />
      </Screen>
    );
  }
  const ev = state.evento;
  const p = state.pre;
  const q = state.post;
  const estadoTexto =
    state.estado === 'pronto' && state.abreEl
      ? t('bienestar.estados.pronto', { fecha: formatDateTime(language, state.abreEl) })
      : state.estado
        ? t(`bienestar.estados.${state.estado}`)
        : '';

  return (
    <Screen
      testID={testID}
      edges={['left', 'right']}
      footer={
        state.editable ? (
          <Button
            testID="btn-enviar-bienestar"
            label={t('bienestar.form.enviar')}
            onPress={() => void actions.guardar()}
            loading={state.submitting}
            size="field"
          />
        ) : undefined
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t(`bienestar.fases.${state.fase}`)}
      </AppText>
      <AppText tone="muted">{[textos.titulo(ev), textos.cuando(ev)].join(' · ')}</AppText>
      {state.mostrarNombre ? (
        <AppText variant="label" testID="bienestar-para">
          {t('bienestar.form.para', { nombre: state.nombre })}
        </AppText>
      ) : null}
      <AppText variant="caption" tone="muted" testID="bienestar-estado">
        {estadoTexto}
      </AppText>
      {!state.editable ? (
        <InlineNotification
          kind="info"
          message={t('bienestar.errores.noDisponible')}
          testID="bienestar-no-disponible"
        />
      ) : null}
      {state.error ? (
        <InlineNotification kind="error" message={t(state.error)} testID="bienestar-error" />
      ) : null}

      {state.fase === 'pre' ? (
        <>
          <Escala
            testID="escala-calidad_sueno"
            label={t('bienestar.form.calidad_sueno')}
            value={p.calidad_sueno}
            onChange={(v) => actions.setPre('calidad_sueno', v)}
            minLabel={t('bienestar.extremos.preocupante')}
            maxLabel={t('bienestar.extremos.optimo')}
            valueLabel={valor}
            error={err('calidad_sueno')}
            disabled={!state.editable}
          />
          <TextField
            testID="input-horas-sueno"
            label={t('bienestar.form.horas_sueno')}
            value={p.horas_sueno}
            onChangeText={(v) => actions.setPre('horas_sueno', v)}
            keyboardType="decimal-pad"
            error={err('horas_sueno')}
            editable={state.editable}
            maxLength={4}
          />
          {(['estres', 'fatiga', 'dolor_muscular'] as const).map((k) => (
            <Escala
              key={k}
              testID={`escala-${k}`}
              label={t(`bienestar.form.${k}`)}
              value={p[k]}
              onChange={(v) => actions.setPre(k, v)}
              minLabel={t('bienestar.extremos.optimo')}
              maxLabel={t('bienestar.extremos.preocupante')}
              valueLabel={valor}
              error={err(k)}
              disabled={!state.editable}
            />
          ))}
          <AppText variant="label">{t('bienestar.form.molestias')}</AppText>
          {p.molestias.map((m, i) => (
            <View key={i} style={styles.molestia} testID={`molestia-${i}`}>
              <ZonaField
                testID={`input-molestia-zona-${i}`}
                label={t('bienestar.form.zona')}
                zona={m.zona}
                otra={m.otra}
                onZona={(v) => actions.setMolestia(i, { zona: v })}
                onOtra={(v) => actions.setMolestia(i, { otra: v })}
                soloLectura={!state.editable}
              />
              <Escala
                testID={`escala-molestia-${i}`}
                label={t('bienestar.form.intensidad')}
                value={m.intensidad}
                onChange={(v) => actions.setMolestia(i, { intensidad: v })}
                minLabel={t('bienestar.extremos.optimo')}
                maxLabel={t('bienestar.extremos.preocupante')}
                valueLabel={valor}
                disabled={!state.editable}
              />
              {state.editable ? (
                <Button
                  testID={`btn-quitar-molestia-${i}`}
                  variant="text"
                  icon="trash-outline"
                  label={t('bienestar.form.quitarMolestia')}
                  onPress={() => actions.quitarMolestia(i)}
                />
              ) : null}
            </View>
          ))}
          {err('molestias') ? (
            <AppText variant="caption" tone="error" testID="molestias-error">
              {err('molestias')}
            </AppText>
          ) : null}
          {state.editable ? (
            <Button
              testID="btn-anadir-molestia"
              variant="secondary"
              icon="add"
              label={t('bienestar.form.anadirMolestia')}
              onPress={actions.anadirMolestia}
            />
          ) : null}
          {state.preguntaCiclo ? (
            <View style={styles.bloque} testID="bloque-fase-menstrual">
              <FilterChips
                testID="fase-menstrual"
                label={t('bienestar.form.faseMenstrual')}
                options={FASES_MENSTRUALES.map((f) => ({
                  value: f,
                  label: t(`bienestar.fasesMenstruales.${f}`),
                }))}
                selected={p.fase_menstrual}
                onSelect={(f) => state.editable && actions.setFaseMenstrual(f)}
              />
              <AppText variant="caption" tone="muted">
                {t('bienestar.form.faseMenstrualAyuda')}
              </AppText>
            </View>
          ) : null}
        </>
      ) : (
        <>
          <Escala
            testID="escala-rpe"
            label={t('bienestar.form.rpe')}
            value={q.rpe}
            onChange={(v) => actions.setPost('rpe', v)}
            minLabel={t('bienestar.extremos.reposo')}
            maxLabel={t('bienestar.extremos.maximo')}
            descriptor={q.rpe === null ? undefined : t(`bienestar.rpe.${q.rpe}` as TranslationKey)}
            valueLabel={(n) => `${n} · ${t(`bienestar.rpe.${n}` as TranslationKey)}`}
            error={err('rpe')}
            disabled={!state.editable}
          />
          <TextField
            testID="input-duracion"
            label={t('bienestar.form.duracion')}
            value={q.duracion_min}
            onChangeText={(v) => actions.setPost('duracion_min', v)}
            keyboardType="number-pad"
            error={err('duracion_min')}
            editable={state.editable}
            maxLength={3}
          />
          <Escala
            testID="escala-recuperacion"
            label={t('bienestar.form.recuperacion')}
            value={q.recuperacion_percibida}
            onChange={(v) => actions.setPost('recuperacion_percibida', v)}
            minLabel={t('bienestar.extremos.nada')}
            maxLabel={t('bienestar.extremos.total')}
            valueLabel={valor}
            disabled={!state.editable}
          />
          <TextField
            testID="input-comentario-bienestar"
            label={t('bienestar.form.comentario')}
            value={q.comentario}
            onChangeText={(v) => actions.setPost('comentario', v)}
            error={err('comentario')}
            editable={state.editable}
            maxLength={1000}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  molestia: { gap: spacing.xs, paddingVertical: spacing.xs },
  bloque: { gap: spacing.xs },
});
