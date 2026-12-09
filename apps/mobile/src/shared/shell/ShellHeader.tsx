import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '../../i18n';
import type { Rol } from '../../models';
import { AppText, Button, Icon, SelectList } from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { radius, spacing, touchTarget } from '../../ui/tokens';
import { useShellViewModel } from './useShellViewModel';

/**
 * Cabecera común del panel (§8.1): «Hola, {nombre} · Temporada activa {nombre}», la campana
 * de la bandeja con el contador de no leídas (§12) y el selector de rol activo (con check) y
 * de club si el usuario pertenece a varios.
 */
export function ShellHeader() {
  const { t } = useI18n();
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const { state, actions } = useShellViewModel();
  const season = state.temporadaNombre
    ? t('shell.season', { nombre: state.temporadaNombre })
    : t('shell.noSeason');

  return (
    <View
      testID="shell-header"
      style={[
        styles.header,
        { backgroundColor: palette.brand, paddingTop: insets.top + spacing.xs },
      ]}
    >
      <View style={styles.texts}>
        <AppText variant="subtitle" tone="onBrand" accessibilityRole="header" numberOfLines={1}>
          {t('shell.greeting', { nombre: state.nombre })}
        </AppText>
        <AppText variant="caption" tone="onBrandMuted" numberOfLines={1}>
          {state.clubNombre ? `${state.clubNombre} · ${season}` : season}
        </AppText>
      </View>
      <Pressable
        testID="btn-bandeja"
        accessibilityRole="button"
        accessibilityLabel={t('bandeja.abrir', { count: state.noLeidas })}
        onPress={actions.abrirBandeja}
        style={styles.bell}
      >
        <Icon
          name={state.noLeidas > 0 ? 'notifications' : 'notifications-outline'}
          size={24}
          color={palette.onBrand}
        />
        {state.noLeidas > 0 ? (
          <View
            testID="badge-no-leidas"
            style={[styles.badge, { backgroundColor: palette.error, borderColor: palette.brand }]}
          >
            <AppText variant="caption" style={[styles.badgeText, { color: palette.onError }]}>
              {state.noLeidas > 99 ? '99+' : String(state.noLeidas)}
            </AppText>
          </View>
        ) : null}
      </Pressable>
      {state.activeRole ? (
        <Pressable
          testID="btn-role-selector"
          accessibilityRole="button"
          accessibilityLabel={`${t('shell.changeRole')}: ${t(`roles.${state.activeRole}`)}`}
          onPress={actions.openSelector}
          style={[styles.rolePill, { borderColor: palette.onBrandMuted }]}
        >
          <AppText variant="label" tone="onBrand">
            {t(`roles.${state.activeRole}`)}
          </AppText>
          <Icon name="chevron-down" size={16} color={palette.onBrand} />
        </Pressable>
      ) : null}

      <Modal
        visible={state.selectorOpen}
        transparent
        animationType="slide"
        onRequestClose={actions.closeSelector}
        testID="modal-role-selector"
      >
        <View style={[styles.backdrop, { backgroundColor: palette.overlay }]}>
          <View style={[styles.sheet, { backgroundColor: palette.surface }]}>
            <AppText variant="subtitle" accessibilityRole="header">
              {t('shell.activeRole')}
            </AppText>
            <SelectList<Rol>
              testID="list-roles"
              selected={state.activeRole}
              onSelect={(rol) => void actions.selectRole(rol)}
              options={state.roles.map((rol) => ({ value: rol, label: t(`roles.${rol}`) }))}
            />
            {state.clubs.length > 1 ? (
              <>
                <AppText variant="subtitle" accessibilityRole="header">
                  {t('shell.activeClub')}
                </AppText>
                <SelectList<string>
                  testID="list-clubs"
                  selected={state.activeClubId}
                  onSelect={(id) => void actions.selectClub(id)}
                  options={state.clubs.map((c) => ({ value: c.clubId, label: c.nombre }))}
                />
              </>
            ) : null}
            <Button label={t('common.close')} variant="secondary" onPress={actions.closeSelector} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
  },
  texts: { flex: 1 },
  bell: {
    minWidth: touchTarget.min,
    minHeight: touchTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, lineHeight: 14 },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xs,
    minHeight: touchTarget.min,
  },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
});
