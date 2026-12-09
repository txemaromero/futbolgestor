import type { ReactNode } from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import { useTheme } from '../theme';
import { fontFamily, fontSize } from '../tokens';

export type TextVariant = 'display' | 'title' | 'subtitle' | 'body' | 'label' | 'caption';
export type TextTone =
  'default' | 'muted' | 'link' | 'error' | 'success' | 'onBrand' | 'onBrandMuted';

interface AppTextProps {
  children: ReactNode;
  variant?: TextVariant;
  tone?: TextTone;
  center?: boolean;
  style?: StyleProp<TextStyle>;
  testID?: string;
  accessibilityRole?: 'header' | 'text' | 'link' | 'alert';
  accessibilityLiveRegion?: 'none' | 'polite' | 'assertive';
  numberOfLines?: number;
}

/**
 * Texto base con la tipografía Inter. Respeta el tamaño de fuente del sistema
 * (`allowFontScaling`, §10 accesibilidad).
 */
export function AppText({
  children,
  variant = 'body',
  tone = 'default',
  center,
  style,
  ...rest
}: AppTextProps) {
  const { palette } = useTheme();
  const color = {
    default: palette.text,
    muted: palette.textMuted,
    link: palette.link,
    error: palette.error,
    success: palette.success,
    onBrand: palette.onBrand,
    onBrandMuted: palette.onBrandMuted,
  }[tone];
  return (
    <Text
      allowFontScaling
      style={[styles[variant], { color }, center && styles.center, style]}
      {...rest}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  display: { fontFamily: fontFamily.bold, fontSize: fontSize.xxl, lineHeight: 40 },
  title: { fontFamily: fontFamily.bold, fontSize: fontSize.xl, lineHeight: 32 },
  subtitle: { fontFamily: fontFamily.semibold, fontSize: fontSize.lg, lineHeight: 28 },
  body: { fontFamily: fontFamily.regular, fontSize: fontSize.md, lineHeight: 24 },
  label: { fontFamily: fontFamily.semibold, fontSize: fontSize.sm, lineHeight: 20 },
  caption: { fontFamily: fontFamily.regular, fontSize: fontSize.xs, lineHeight: 16 },
  center: { textAlign: 'center' },
});
