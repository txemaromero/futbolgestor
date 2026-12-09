import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '../theme';
import { spacing } from '../tokens';

interface ScreenProps {
  children: ReactNode;
  /** Contenido desplazable con el teclado (formularios). Por defecto, sí. */
  scroll?: boolean;
  testID?: string;
  /** Márgenes seguros a aplicar; el shell con cabecera propia no necesita `top`. */
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
  footer?: ReactNode;
  /** Margen interior del contenido. Sin él, para una `VirtualList` que ocupa la pantalla. */
  padded?: boolean;
}

/**
 * Contenedor de pantalla: zona segura, fondo del tema y formulario que se desplaza por
 * encima del teclado (`KeyboardAwareFormContainer`, §10).
 */
export function Screen({
  children,
  scroll = true,
  testID,
  edges = ['top', 'bottom'],
  footer,
  padded = true,
}: ScreenProps) {
  const { palette } = useTheme();
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[padded && styles.content, styles.fill]}>{children}</View>
  );

  return (
    <SafeAreaView
      testID={testID}
      edges={edges}
      style={[styles.fill, { backgroundColor: palette.background }]}
    >
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {body}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.sm, flexGrow: 1 },
  footer: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm, gap: spacing.xs },
});
