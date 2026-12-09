import { StyleSheet, View } from 'react-native';

import type { EventoTipo } from '../../models';
import { formatDate, useI18n } from '../../i18n';
import {
  AppText,
  Button,
  DateField,
  EmptyState,
  FilterChips,
  InlineNotification,
  LoadingState,
  Screen,
  VirtualList,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { EventoCard } from './components';
import { useHistorialViewModel } from './useHistorialViewModel';

const TIPOS: EventoTipo[] = ['entrenamiento', 'partido'];

/**
 * Historial de eventos pasados (RF-013), hasta 2 temporadas anteriores. Se carga por tramos
 * (BL-10): al llegar al final de la lista, o con el botón, los anteriores.
 */
export function HistorialScreen() {
  const { t, language } = useI18n();
  const { state, actions } = useHistorialViewModel();
  const f = state.filtros;

  const cabecera = (
    <>
      <AppText variant="title" accessibilityRole="header">
        {t('eventos.calendario.historial')}
      </AppText>
      <AppText variant="caption" tone="muted">
        {t('eventos.historial.alcance')}
      </AppText>

      {state.temporadas.length > 1 ? (
        <FilterChips
          testID="historial-temporada"
          label={t('eventos.historial.temporada')}
          options={state.temporadas.map((tm) => ({ value: tm.uid, label: tm.nombre }))}
          selected={f.temporada_uid}
          onSelect={(v) => actions.setFiltro('temporada_uid', v)}
        />
      ) : null}
      {state.opcionesEquipo.length > 1 ? (
        <FilterChips
          testID="historial-equipo"
          label={t('eventos.calendario.filtroEquipo')}
          options={state.opcionesEquipo.map((e) => ({ value: e.uid, label: e.nombre }))}
          selected={f.equipo_uid}
          onSelect={(v) => actions.setFiltro('equipo_uid', v)}
        />
      ) : null}
      <FilterChips
        testID="historial-tipo"
        label={t('eventos.calendario.filtroTipo')}
        options={TIPOS.map((tp) => ({ value: tp, label: t(`eventos.tipos.${tp}`) }))}
        selected={f.tipo}
        onSelect={(v) => actions.setFiltro('tipo', v)}
      />
      <View style={styles.fechas}>
        <View style={styles.flex}>
          <DateField
            testID="historial-desde"
            label={t('eventos.historial.desde')}
            value={f.desde}
            onChange={(d) => actions.setFiltro('desde', d)}
            placeholder="—"
            doneLabel={t('common.confirm')}
            language={language}
            maximumDate={state.hoy}
          />
        </View>
        <View style={styles.flex}>
          <DateField
            testID="historial-hasta"
            label={t('eventos.historial.hasta')}
            value={f.hasta}
            onChange={(d) => actions.setFiltro('hasta', d)}
            placeholder="—"
            doneLabel={t('common.confirm')}
            language={language}
            maximumDate={state.hoy}
          />
        </View>
      </View>
      {f.desde || f.hasta ? (
        <Button
          testID="btn-quitar-fechas"
          variant="text"
          icon="close"
          label={t('eventos.historial.quitarFechas')}
          onPress={actions.quitarFechas}
        />
      ) : null}
    </>
  );

  // Lista virtualizada (RNF-001) y cargada por tramos (BL-10).
  const visibles = state.error || state.loading || state.vacio ? [] : state.eventos;
  const pie =
    visibles.length === 0 ? null : state.errorMas ? (
      <View style={styles.pie}>
        <InlineNotification kind="error" message={t(state.errorMas)} testID="historial-error-mas" />
        <Button
          testID="btn-historial-reintentar"
          variant="secondary"
          icon="refresh"
          label={t('common.retry')}
          onPress={actions.reintentar}
        />
      </View>
    ) : state.cargandoMas ? (
      <LoadingState label={t('eventos.historial.cargandoMas')} />
    ) : state.mas ? (
      <View style={styles.pie}>
        <AppText variant="caption" tone="muted" testID="historial-cargados">
          {t('eventos.historial.cargadosDesde', {
            fecha: formatDate(language, state.mas.desde, 'long'),
          })}
        </AppText>
        <Button
          testID="btn-historial-mas"
          variant="secondary"
          icon="time-outline"
          label={t('eventos.historial.cargarMas')}
          onPress={actions.cargarMas}
        />
      </View>
    ) : (
      <AppText variant="caption" tone="muted" testID="historial-fin">
        {t('eventos.historial.fin')}
      </AppText>
    );
  return (
    <Screen testID="screen-historial" edges={['left', 'right']} scroll={false} padded={false}>
      <VirtualList
        testID="lista-historial"
        data={visibles}
        keyExtractor={(e) => `${e.tipo}_${e.uid}`}
        header={cabecera}
        footer={pie}
        onEndReached={state.mas ? actions.cargarMas : undefined}
        empty={
          state.error ? (
            <InlineNotification kind="error" message={t(state.error)} testID="historial-error" />
          ) : state.loading ? (
            <LoadingState label={t('common.loading')} />
          ) : (
            <EmptyState
              icon="time-outline"
              title={t('eventos.historial.vacio')}
              testID="historial-vacio"
            />
          )
        }
        renderItem={(e) => (
          <View style={styles.item}>
            <AppText variant="caption" tone="muted">
              {formatDate(language, e.inicio, 'long')}
            </AppText>
            <EventoCard
              testID={`historial-${e.uid}`}
              evento={e}
              equipo={state.nombreEquipo.get(e.equipo_uid)}
              hoy={state.hoy}
              onPress={() => actions.abrir(e)}
            />
          </View>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fechas: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  item: { gap: 4 },
  pie: { gap: spacing.xs },
});
