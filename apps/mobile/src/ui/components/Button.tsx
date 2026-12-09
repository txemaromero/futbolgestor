import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme';
import { radius, spacing, touchTarget } from '../tokens';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'success' | 'danger' | 'text' | 'onBrand';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  /** `field`: acciones de campo, 60 px de alto (§10). */
  size?: 'default' | 'field';
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  accessibilityHint?: string;
  testID?: string;
}

/**
 * Botón base (§10): primario, secundario, éxito (p. ej. «✓ Confirmar»), peligro, texto y
 * `onBrand` (contorneado claro sobre el fondo de marca: bloqueo e introducción). Mientras `loading` está activo
 * se deshabilita para evitar dobles pulsaciones (§5, idempotencia).
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'default',
  loading = false,
  disabled = false,
  icon,
  accessibilityHint,
  testID,
}: ButtonProps) {
  const { palette, scheme } = useTheme();
  const inactive = disabled || loading;
  const colors = {
    primary: { bg: palette.primary, fg: palette.onPrimary, border: palette.primary },
    secondary: { bg: palette.surface, fg: palette.link, border: palette.border },
    // En oscuro, verde sobre fondo verde oscuro: mantiene el contraste AA.
    success:
      scheme === 'dark'
        ? { bg: palette.successBg, fg: palette.success, border: palette.success }
        : { bg: palette.success, fg: palette.onSuccess, border: palette.success },
    danger: { bg: palette.error, fg: palette.onError, border: palette.error },
    text: { bg: 'transparent', fg: palette.link, border: 'transparent' },
    onBrand: { bg: 'transparent', fg: palette.onBrand, border: palette.onBrandMuted },
  }[variant];

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: size === 'field' ? touchTarget.field : touchTarget.min,
          backgroundColor: colors.bg,
          borderColor: colors.border,
          opacity: inactive ? 0.55 : pressed ? 0.85 : 1,
        },
        variant === 'text' && styles.textVariant,
      ]}
    >
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator color={colors.fg} />
        ) : icon ? (
          <Icon name={icon} size={20} color={colors.fg} />
        ) : null}
        <AppText variant="label" style={[styles.label, { color: colors.fg }]}>
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md,
    borderWidth: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  textVariant: { paddingHorizontal: spacing.xs },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  label: { fontSize: 16 },
});
