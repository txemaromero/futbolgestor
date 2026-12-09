import { StyleSheet, View } from 'react-native';

import { useI18n } from '../../i18n';
import {
  AppText,
  Button,
  EmptyState,
  Icon,
  ListRow,
  LoadingState,
  Screen,
  StatusChip,
  VirtualList,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { spacing } from '../../ui/tokens';
import { useBandejaViewModel } from './useBandejaViewModel';

/**
 * Bandeja de notificaciones (§12): lista (virtualizada, RNF-001), marcar como leídas y abrir
 * la entidad.
 */
export function BandejaScreen() {
  const { t } = useI18n();
  const { palette } = useTheme();
  const { state, actions } = useBandejaViewModel();

  if (state.cargando) return <LoadingState label={t('common.loading')} testID="bandeja-cargando" />;

  return (
    <Screen testID="screen-bandeja" scroll={false} padded={false}>
      <VirtualList
        testID="list-bandeja"
        data={state.items}
        keyExtractor={(item) => item.uid}
        gap={0}
        header={
          <>
            <AppText variant="title" accessibilityRole="header">
              {t('bandeja.titulo')}
            </AppText>
            {state.noLeidas > 0 ? (
              <Button
                testID="btn-marcar-todas"
                label={t('bandeja.marcarTodas')}
                variant="secondary"
                onPress={() => void actions.marcarTodas()}
              />
            ) : null}
          </>
        }
        empty={
          <EmptyState
            testID="bandeja-vacia"
            icon="notifications-off-outline"
            title={t('bandeja.vacia')}
          />
        }
        renderItem={(item) => (
          <ListRow
            testID={`notificacion-${item.uid}`}
            title={item.titulo}
            subtitle={[item.cuerpo, item.fecha].filter(Boolean).join(' · ')}
            onPress={() => actions.abrir(item.uid)}
            leading={
              <Icon
                name={item.leida ? 'notifications-outline' : 'notifications'}
                size={22}
                color={item.leida ? palette.textMuted : palette.primary}
              />
            }
            trailing={
              <View style={styles.chips}>
                {item.urgente ? <StatusChip label={t('bandeja.urgente')} tone="warning" /> : null}
                {!item.leida ? (
                  <StatusChip
                    testID={`no-leida-${item.uid}`}
                    label={t('bandeja.noLeida')}
                    tone="info"
                  />
                ) : null}
              </View>
            }
          />
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { gap: spacing.xs, alignItems: 'flex-end' },
});
