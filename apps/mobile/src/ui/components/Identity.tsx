import { Image, StyleSheet, View } from 'react-native';

import type { PasswordRule } from '../../domain/auth/validation';
import { useTheme } from '../theme';
import { radius, spacing } from '../tokens';
import { AppText } from './AppText';
import { Icon } from './Icon';

interface AvatarProps {
  uri?: string | null;
  name: string;
  size?: number;
  accessibilityLabel: string;
  testID?: string;
}

/** Foto de perfil o, si no hay, iniciales sobre el color de marca. */
export function Avatar({ uri, name, size = 72, accessibilityLabel, testID }: AvatarProps) {
  const { palette } = useTheme();
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  const shape = { width: size, height: size, borderRadius: size / 2 };
  return uri ? (
    <Image testID={testID} source={{ uri }} style={shape} accessibilityLabel={accessibilityLabel} />
  ) : (
    <View
      testID={testID}
      accessible
      accessibilityLabel={accessibilityLabel}
      style={[shape, styles.initials, { backgroundColor: palette.brand }]}
    >
      <AppText variant="subtitle" tone="onBrand">
        {initials || '?'}
      </AppText>
    </View>
  );
}

/** Etiqueta de rol (§10 `RoleBadge`). */
export function RoleBadge({ label, testID }: { label: string; testID?: string }) {
  const { palette } = useTheme();
  return (
    <View testID={testID} style={[styles.badge, { backgroundColor: palette.infoBg }]}>
      <AppText variant="caption" style={{ color: palette.text }}>
        {label}
      </AppText>
    </View>
  );
}

interface PasswordRulesProps {
  title: string;
  labels: Record<PasswordRule, string>;
  unmet: readonly PasswordRule[];
}

/** Requisitos de la contraseña con su estado (cumplido / pendiente), sin depender del color. */
export function PasswordRules({ title, labels, unmet }: PasswordRulesProps) {
  const { palette } = useTheme();
  return (
    <View style={styles.rules} testID="list-password-rules">
      <AppText variant="caption" tone="muted">
        {title}
      </AppText>
      {(Object.keys(labels) as PasswordRule[]).map((rule) => {
        const ok = !unmet.includes(rule);
        return (
          <View key={rule} style={styles.ruleRow}>
            <Icon
              name={ok ? 'checkmark-circle' : 'ellipse-outline'}
              size={16}
              color={ok ? palette.success : palette.textMuted}
            />
            <AppText variant="caption" tone={ok ? 'success' : 'muted'}>
              {labels[rule]}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  initials: { alignItems: 'center', justifyContent: 'center' },
  badge: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  rules: { gap: 4 },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
