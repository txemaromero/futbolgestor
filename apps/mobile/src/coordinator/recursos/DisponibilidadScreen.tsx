import { StyleSheet, View } from 'react-native';

import { formatDate, formatTime, formatWeekday, useI18n } from '../../i18n';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  FilterChips,
  InlineNotification,
  Screen,
  StatusChip,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { radius, spacing } from '../../ui/tokens';
import { ListaEstado } from '../components';
import { useDisponibilidadViewModel } from './useDisponibilidadViewModel';

/** Vista de disponibilidad de un recurso: ocupación por día y franja (RF-008). */
export function DisponibilidadScreen() {
  const { t, language } = useI18n();
  const { palette } = useTheme();
  const { state, actions } = useDisponibilidadViewModel();

  return (
    <Screen testID="screen-disponibilidad" edges={['left', 'right']}>
      {state.error ? <InlineNotification kind="error" message={t(state.error)} /> : null}
      {state.recursos.length === 0 && !state.loading ? (
        <EmptyState icon="cube-outline" title={t('coordinador.recursos.vacio')} />
      ) : (
        <FilterChips
          testID="disponibilidad-recurso"
          label={t('coordinador.recursos.recurso')}
          options={state.recursos.map((r) => ({ value: r.uid, label: r.nombre }))}
          selected={state.recursoUid}
          onSelect={(uid) => uid && actions.seleccionar(uid)}
        />
      )}
      <View style={styles.semana}>
        <Button
          testID="btn-semana-anterior"
          variant="text"
          icon="chevron-back"
          label={t('coordinador.recursos.anterior')}
          onPress={actions.semanaAnterior}
        />
        <AppText variant="label" testID="semana-actual">
          {formatDate(language, state.semana, 'short')}
        </AppText>
        <Button
          testID="btn-semana-siguiente"
          variant="text"
          icon="chevron-forward"
          label={t('coordinador.recursos.siguiente')}
          onPress={actions.semanaSiguiente}
        />
      </View>
      {state.conflictos > 0 ? (
        <InlineNotification
          kind="warning"
          message={t('coordinador.recursos.conflictos', { count: state.conflictos })}
          testID="disponibilidad-conflictos"
        />
      ) : null}
      <ListaEstado loading={state.loading}>
        <View testID="list-disponibilidad" style={styles.dias}>
          {state.dias.map((d) => (
            <Card key={d.dia.getTime()} testID={`dia-${d.dia.getDay()}`}>
              <View style={styles.cabecera}>
                <AppText variant="label" style={styles.flex}>
                  {formatWeekday(language, d.dia)}
                </AppText>
                <StatusChip
                  tone={d.ocupado === 0 ? 'success' : d.ocupado < 0.6 ? 'info' : 'warning'}
                  label={
                    d.ocupado === 0
                      ? t('coordinador.recursos.libre')
                      : t('coordinador.recursos.ocupadoPct', { pct: Math.round(d.ocupado * 100) })
                  }
                />
              </View>
              <View style={[styles.barra, { backgroundColor: palette.surfaceMuted }]}>
                <View
                  style={[
                    styles.relleno,
                    { width: `${Math.round(d.ocupado * 100)}%`, backgroundColor: palette.primary },
                  ]}
                />
              </View>
              {d.ocupaciones.map((o) => (
                <AppText key={`${o.evento_uid}-${o.recurso_uid}`} variant="caption">
                  {`${formatTime(language, o.inicio)}–${formatTime(language, o.fin)} · ${t(`coordinador.recursos.evento.${o.evento_tipo}`)} · ${state.nombreEquipo(o.equipo_uid)}${o.titulo ? ` · ${o.titulo}` : ''}`}
                </AppText>
              ))}
            </Card>
          ))}
        </View>
      </ListaEstado>
    </Screen>
  );
}

const styles = StyleSheet.create({
  semana: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dias: { gap: spacing.xs },
  cabecera: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  barra: { height: 8, borderRadius: radius.sm, overflow: 'hidden' },
  relleno: { height: 8 },
});
