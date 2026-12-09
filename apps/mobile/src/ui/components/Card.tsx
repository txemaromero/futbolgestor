import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '../theme';
import { radius, spacing } from '../tokens';
import { AppText } from './AppText';

interface CardProps {
  title?: string;
  children?: ReactNode;
  testID?: string;
}

export function Card({ title, children, testID }: CardProps) {
  const { palette } = useTheme();
  return (
    <View
      testID={testID}
      style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      {title ? (
        <AppText variant="subtitle" accessibilityRole="header">
          {title}
        </AppText>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.sm, gap: spacing.xs },
});
