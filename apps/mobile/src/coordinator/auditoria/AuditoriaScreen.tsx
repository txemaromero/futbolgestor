import { FlatList, StyleSheet, View } from 'react-native';

import { formatDateTime, useI18n } from '../../i18n';
import {
  AppText,
  EmptyState,
  FilterChips,
  LoadingState,
  Screen,
  SearchBar,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { spacing } from '../../ui/tokens';
import { useAuditoriaViewModel, type Periodo } from './useAuditoriaViewModel';

const PERIODOS: Periodo[] = ['hoy', '7d', '30d'];

/** Auditoría del club (§8.2): quién, qué y cuándo, con filtros. */
export function AuditoriaScreen() {
  const { t, language } = useI18n();
  const { palette } = useTheme();
  const { state, actions } = useAuditoriaViewModel();
  return (
    <Screen testID="screen-auditoria" edges={['left', 'right']} scroll={false}>
      <SearchBar
        testID="input-buscar-auditoria"
        value={state.filtros.texto}
        onChangeText={actions.setTexto}
        placeholder={t('coordinador.auditoria.buscar')}
        clearLabel={t('coordinador.limpiar')}
      />
      <FilterChips
        testID="filtro-accion"
        label={t('coordinador.auditoria.accion')}
        options={state.acciones.map((a) => ({
          value: a,
          label: t(`coordinador.auditoria.acciones.${a}`),
        }))}
        selected={state.filtros.accion}
        onSelect={actions.setAccion}
      />
      <FilterChips
        testID="filtro-periodo"
        label={t('coordinador.auditoria.periodo')}
        options={PERIODOS.map((p) => ({
          value: p,
          label: t(`coordinador.auditoria.periodos.${p}`),
        }))}
        selected={state.periodo}
        onSelect={actions.setPeriodo}
      />
      {state.loading ? (
        <LoadingState label={t('common.loading')} />
      ) : (
        <FlatList
          testID="list-auditoria"
          data={state.registros}
          keyExtractor={(r) => r.uid}
          ListEmptyComponent={
            <EmptyState icon="document-text-outline" title={t('coordinador.auditoria.vacio')} />
          }
          renderItem={({ item }) => (
            <View
              testID={`auditoria-${item.uid}`}
              style={[styles.row, { borderBottomColor: palette.border }]}
            >
              <AppText variant="label">
                {t(`coordinador.auditoria.acciones.${item.accion}`)}
              </AppText>
              {item.resumen ? <AppText>{item.resumen}</AppText> : null}
              <AppText variant="caption" tone="muted">
                {`${state.nombreActor(item.actor_uid)} · ${item.timestamp ? formatDateTime(language, item.timestamp) : t('coordinador.auditoria.pendiente')}`}
              </AppText>
            </View>
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
});
