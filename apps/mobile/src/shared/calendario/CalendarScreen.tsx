import { StyleSheet, View } from 'react-native';

import type { EventoTipo } from '../../models';
import { formatDayLong, useI18n } from '../../i18n';
import {
  AppText,
  Button,
  EmptyState,
  FilterChips,
  InlineNotification,
  LoadingState,
  Screen,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { RespuestaEventoChip } from '../convocatorias/components';
import { CalendarioVista } from './CalendarioVista';
import { EventoCard } from './components';
import { useCalendarioViewModel } from './useCalendarioViewModel';

const TIPOS: EventoTipo[] = ['entrenamiento', 'partido'];

/**
 * Pestaña Calendario (§8.3): calendario unificado del rol activo con vista semanal o mensual y
 * las tarjetas del día. Coordinador y entrenador crean entrenamientos y partidos desde aquí.
 */
export function CalendarScreen() {
  const { t, language } = useI18n();
  const { state, actions } = useCalendarioViewModel();

  return (
    <Screen testID="screen-calendar" edges={['left', 'right']}>
      <View style={styles.cabecera}>
        <AppText variant="title" accessibilityRole="header" style={styles.flex}>
          {t('calendar.title')}
        </AppText>
        <Button
          testID="btn-historial"
          variant="text"
          icon="time-outline"
          label={t('eventos.calendario.historial')}
          onPress={actions.historial}
        />
      </View>

      {state.sinEquipos ? (
        <EmptyState
          icon="calendar-outline"
          title={t('eventos.calendario.sinEquipos')}
          testID="calendario-sin-equipos"
        />
      ) : (
        <>
          <View style={styles.cabecera}>
            <View style={styles.flex}>
              <FilterChips
                testID="calendario-modo"
                label={t('eventos.calendario.vista')}
                options={[
                  { value: 'semana', label: t('eventos.calendario.semana') },
                  { value: 'mes', label: t('eventos.calendario.mes') },
                ]}
                selected={state.modo}
                onSelect={(m) => m && actions.setModo(m)}
              />
            </View>
            <Button
              testID="btn-hoy"
              variant="secondary"
              label={t('eventos.calendario.hoy')}
              onPress={actions.irAHoy}
            />
          </View>

          {state.esCoordinador && state.categorias.length > 0 ? (
            <FilterChips
              testID="filtro-categoria"
              label={t('eventos.calendario.filtroCategoria')}
              options={state.categorias.map((c) => ({ value: c.uid, label: c.nombre }))}
              selected={state.filtros.categoria_uid}
              onSelect={(v) => actions.setFiltro('categoria_uid', v)}
            />
          ) : null}
          {state.mostrarFiltroEquipo && state.opcionesEquipo.length > 0 ? (
            <FilterChips
              testID="filtro-equipo"
              label={t('eventos.calendario.filtroEquipo')}
              options={state.opcionesEquipo.map((e) => ({ value: e.uid, label: e.nombre }))}
              selected={state.filtros.equipo_uid}
              onSelect={(v) => actions.setFiltro('equipo_uid', v)}
            />
          ) : null}
          <FilterChips
            testID="filtro-tipo"
            label={t('eventos.calendario.filtroTipo')}
            options={TIPOS.map((tp) => ({ value: tp, label: t(`eventos.tipos.${tp}`) }))}
            selected={state.filtros.tipo}
            onSelect={(v) => actions.setFiltro('tipo', v)}
          />

          <CalendarioVista
            modo={state.modo}
            dia={state.diaSel}
            marcas={state.marcas}
            onDia={actions.seleccionarDia}
            onMes={actions.cambiarMes}
          />
          <AppText variant="caption" tone="muted">
            {t('eventos.calendario.leyenda')}
          </AppText>

          {state.puedeCrear ? (
            <View style={styles.acciones}>
              <View style={styles.flex}>
                <Button
                  testID="btn-nuevo-entrenamiento"
                  icon="add"
                  label={t('eventos.calendario.nuevoEntrenamiento')}
                  onPress={actions.nuevoEntrenamiento}
                />
              </View>
              <View style={styles.flex}>
                <Button
                  testID="btn-nuevo-partido"
                  variant="secondary"
                  icon="add"
                  label={t('eventos.calendario.nuevoPartido')}
                  onPress={actions.nuevoPartido}
                />
              </View>
            </View>
          ) : null}

          <AppText variant="subtitle" accessibilityRole="header" testID="titulo-dia">
            {t('eventos.calendario.eventosDia', { fecha: formatDayLong(language, state.dia) })}
          </AppText>
          {state.error ? (
            <InlineNotification
              kind="error"
              message={t('errors.unknown')}
              testID="calendario-error"
            />
          ) : state.loading ? (
            <LoadingState label={t('common.loading')} />
          ) : state.delDia.length === 0 ? (
            <EmptyState
              icon="calendar-clear-outline"
              title={t('eventos.calendario.sinEventos')}
              testID="dia-vacio"
            />
          ) : (
            <View style={styles.lista} testID="lista-eventos-dia">
              {state.delDia.map((e) => (
                <EventoCard
                  key={`${e.tipo}_${e.uid}`}
                  testID={`evento-${e.uid}`}
                  evento={e}
                  equipo={
                    state.mostrarFiltroEquipo ? state.nombreEquipo.get(e.equipo_uid) : undefined
                  }
                  hoy={state.hoy}
                  onPress={() => actions.abrir(e)}
                  extra={
                    e.convocatoria_uid && state.propios.length > 0 ? (
                      <View style={styles.chips}>
                        {state.propios.map((j) => (
                          <RespuestaEventoChip
                            key={j}
                            convId={e.convocatoria_uid ?? ''}
                            jugadorUid={j}
                            prefijo={state.propios.length > 1 ? state.nombre(j) : undefined}
                          />
                        ))}
                      </View>
                    ) : null
                  }
                />
              ))}
            </View>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
  acciones: { flexDirection: 'row', gap: spacing.xs },
  lista: { gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
