import type { ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme';
import { radius, spacing, touchTarget } from '../tokens';
import { AppText } from './AppText';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';

export type NotificationKind = 'success' | 'error' | 'info' | 'warning';

const KIND_ICON: Record<NotificationKind, IconName> = {
  success: 'checkmark-circle',
  error: 'alert-circle',
  info: 'information-circle',
  warning: 'warning',
};

interface InlineNotificationProps {
  kind: NotificationKind;
  message: string;
  onDismiss?: () => void;
  dismissLabel?: string;
  testID?: string;
}

/** Aviso no bloqueante (§12 notificaciones inline). El color siempre va con icono y texto. */
export function InlineNotification({
  kind,
  message,
  onDismiss,
  dismissLabel,
  testID,
}: InlineNotificationProps) {
  const { palette } = useTheme();
  const colors = {
    success: { bg: palette.successBg, fg: palette.success },
    error: { bg: palette.errorBg, fg: palette.error },
    info: { bg: palette.infoBg, fg: palette.link },
    warning: { bg: palette.warningBg, fg: palette.warning },
  }[kind];
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.banner, { backgroundColor: colors.bg, borderColor: colors.fg }]}
    >
      <Icon name={KIND_ICON[kind]} color={colors.fg} />
      <AppText style={styles.bannerText}>{message}</AppText>
      {onDismiss && dismissLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={dismissLabel}
          onPress={onDismiss}
          style={styles.dismiss}
          testID={testID ? `${testID}-dismiss` : undefined}
        >
          <Icon name="close" color={palette.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Banner de modo offline (§10, §13): franja fija bajo la cabecera con el estado de la conexión
 * y, si los hay, los cambios pendientes de sincronizar. Siempre con icono y texto.
 */
export function OfflineBanner({
  offline,
  titulo,
  detalle,
  testID,
}: {
  /** Sin conexión (aviso) o solo con cambios pendientes (información). */
  offline: boolean;
  titulo: string;
  detalle?: string;
  testID?: string;
}) {
  const { palette } = useTheme();
  const colores = offline
    ? { bg: palette.warningBg, fg: palette.warning }
    : { bg: palette.infoBg, fg: palette.link };
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.offline, { backgroundColor: colores.bg, borderBottomColor: colores.fg }]}
    >
      <Icon name={offline ? 'cloud-offline-outline' : 'sync-outline'} color={colores.fg} />
      <View style={styles.bannerText}>
        <AppText variant="label">{titulo}</AppText>
        {detalle ? <AppText variant="caption">{detalle}</AppText> : null}
      </View>
    </View>
  );
}

/** Marcador «Pendiente de sincronización» de un cambio guardado sin conexión (§13). */
export function PendienteChip({ label, testID }: { label: string; testID?: string }) {
  const { palette } = useTheme();
  return (
    <View testID={testID} style={[styles.pendiente, { backgroundColor: palette.warningBg }]}>
      <Icon name="cloud-upload-outline" size={14} color={palette.warning} />
      <AppText variant="caption" style={{ color: palette.warning }}>
        {label}
      </AppText>
    </View>
  );
}

interface EmptyStateProps {
  icon: IconName;
  title: string;
  body?: string;
  action?: ReactNode;
  testID?: string;
}

export function EmptyState({ icon, title, body, action, testID }: EmptyStateProps) {
  const { palette } = useTheme();
  return (
    <View testID={testID} style={styles.empty}>
      <Icon name={icon} size={40} color={palette.textMuted} />
      <AppText variant="subtitle" center>
        {title}
      </AppText>
      {body ? (
        <AppText tone="muted" center>
          {body}
        </AppText>
      ) : null}
      {action}
    </View>
  );
}

export function LoadingState({ label, testID }: { label: string; testID?: string }) {
  const { palette } = useTheme();
  return (
    <View
      testID={testID}
      style={[styles.loading, { backgroundColor: palette.background }]}
      accessibilityLabel={label}
    >
      <ActivityIndicator size="large" color={palette.primary} />
      <AppText tone="muted">{label}</AppText>
    </View>
  );
}

interface ConfirmModalProps {
  visible: boolean;
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  destructive?: boolean;
  confirmDisabled?: boolean;
  loading?: boolean;
  children?: ReactNode;
  testID?: string;
}

/** Diálogo de confirmación (§10). Las acciones irreversibles usan `destructive`. */
export function ConfirmModal({
  visible,
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  destructive,
  confirmDisabled,
  loading,
  children,
  testID,
}: ConfirmModalProps) {
  const { palette } = useTheme();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      testID={testID}
    >
      <View style={[styles.backdrop, { backgroundColor: palette.overlay }]}>
        <View
          style={[styles.dialog, { backgroundColor: palette.surface }]}
          accessibilityViewIsModal
        >
          <AppText variant="subtitle" accessibilityRole="header">
            {title}
          </AppText>
          {body ? <AppText tone="muted">{body}</AppText> : null}
          {children}
          <View style={styles.actions}>
            <Button
              label={confirmLabel}
              variant={destructive ? 'danger' : 'primary'}
              onPress={onConfirm}
              disabled={confirmDisabled}
              loading={loading}
              testID={testID ? `${testID}-confirm` : undefined}
            />
            <Button
              label={cancelLabel}
              variant="secondary"
              onPress={onCancel}
              disabled={loading}
              testID={testID ? `${testID}-cancel` : undefined}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    minHeight: touchTarget.min,
  },
  bannerText: { flex: 1, paddingVertical: spacing.xs },
  offline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderBottomWidth: 1,
    paddingHorizontal: spacing.md,
    minHeight: touchTarget.min,
  },
  pendiente: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
  },
  dismiss: {
    minWidth: touchTarget.min,
    minHeight: touchTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { alignItems: 'center', gap: spacing.xs, padding: spacing.md },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.md,
  },
  dialog: { borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  actions: { gap: spacing.xs, marginTop: spacing.xs },
});
