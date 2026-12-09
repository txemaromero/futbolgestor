import { StyleSheet, View } from 'react-native';

import type { EventoTipo } from '../models';
import { useI18n } from '../i18n';
import { EventoCard } from '../shared/calendario/components';
import {
  AppText,
  Button,
  EmptyState,
  InlineNotification,
  LoadingState,
  Screen,
  SelectList,
  SwitchRow,
} from '../ui/components';
import { spacing } from '../ui/tokens';
import { useEquipoActivoViewModel, useEventosEquipoViewModel } from './useEventosEquipoViewModel';

/** Gestión del entrenador (§8.9): selector de equipo activo. */
export function EquipoActivoScreen() {
  const { t } = useI18n();
  const { state, actions } = useEquipoActivoViewModel();
  return (
    <Screen testID="screen-equipo-activo" edges={['left', 'right']}>
      <AppText variant="title" accessibilityRole="header">
        {t('eventos.equipoActivo.titulo')}
      </AppText>
      {state.opciones.length === 0 ? (
        <EmptyState icon="people-outline" title={t('eventos.equipoActivo.sinEquipos')} />
      ) : (
        <SelectList
          testID="lista-equipo-activo"
          options={state.opciones}
          selected={state.equipoUid}
          onSelect={actions.elegir}
        />
      )}
    </Screen>
  );
}

function EventosEquipo({ tipo }: { tipo: EventoTipo }) {
  const { t } = useI18n();
  const { state, actions } = useEventosEquipoViewModel(tipo);
  const titulo = t(
    tipo === 'partido' ? 'gestion.sections.partidos' : 'gestion.sections.entrenamientos',
  );
  return (
    <Screen
      testID={`screen-${tipo === 'partido' ? 'partidos' : 'entrenamientos'}`}
      edges={['left', 'right']}
    >
      <AppText variant="title" accessibilityRole="header">
        {titulo}
      </AppText>
      {state.equipo ? (
        <AppText variant="caption" tone="muted" testID="equipo-activo-actual">
          {t('eventos.equipoActivo.actual', { equipo: state.equipo })}
        </AppText>
      ) : null}
      {!state.equipoUid ? (
        <EmptyState
          icon="people-outline"
          title={t('eventos.lista.sinEquipo')}
          testID="lista-sin-equipo"
        />
      ) : state.sinTemporada ? (
        <EmptyState icon="calendar-outline" title={t('eventos.form.sinTemporada')} />
      ) : (
        <>
          <Button
            testID="btn-nuevo-evento"
            icon="add"
            label={t(
              tipo === 'partido'
                ? 'eventos.calendario.nuevoPartido'
                : 'eventos.calendario.nuevoEntrenamiento',
            )}
            onPress={actions.nuevo}
          />
          <SwitchRow
            testID="switch-ocultar-pasados"
            label={t('eventos.lista.ocultarPasados')}
            value={state.ocultarPasados}
            onValueChange={actions.setOcultarPasados}
          />
          {state.error ? (
            <InlineNotification kind="error" message={t('errors.unknown')} testID="lista-error" />
          ) : state.loading ? (
            <LoadingState label={t('common.loading')} />
          ) : state.lista.length === 0 ? (
            <EmptyState
              icon="calendar-clear-outline"
              title={t('eventos.lista.vacio')}
              testID="lista-vacia"
            />
          ) : (
            <View style={styles.lista} testID="lista-eventos-equipo">
              {state.lista.map((e) => (
                <EventoCard
                  key={e.uid}
                  testID={`evento-${e.uid}`}
                  evento={e}
                  hoy={state.hoy}
                  onPress={() => actions.abrir(e)}
                />
              ))}
            </View>
          )}
        </>
      )}
    </Screen>
  );
}

export function EntrenamientosScreen() {
  return <EventosEquipo tipo="entrenamiento" />;
}

export function PartidosScreen() {
  return <EventosEquipo tipo="partido" />;
}

const styles = StyleSheet.create({
  lista: { gap: spacing.xs },
});
