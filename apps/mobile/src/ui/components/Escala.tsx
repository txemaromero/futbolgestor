import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme';
import { radius, spacing, touchTarget } from '../tokens';
import { AppText } from './AppText';

/**
 * Selector táctil de una escala 0–10 (§8.6): once botones grandes con etiquetas en los extremos
 * y, opcionalmente, un descriptor del valor elegido (p. ej. RPE CR-10). Cada botón es un
 * `radio` accesible con su número.
 */
interface EscalaProps {
  label: string;
  value: number | null;
  onChange: (value: number) => void;
  /** Etiqueta del 0 y del 10 («Óptimo» / «Preocupante»). */
  minLabel: string;
  maxLabel: string;
  /** Texto bajo la escala para el valor elegido. */
  descriptor?: string;
  /** Texto accesible de cada valor («7 de 10»). */
  valueLabel: (n: number) => string;
  error?: string;
  disabled?: boolean;
  testID?: string;
}

const VALORES = Array.from({ length: 11 }, (_, i) => i);

export function Escala({
  label,
  value,
  onChange,
  minLabel,
  maxLabel,
  descriptor,
  valueLabel,
  error,
  disabled,
  testID,
}: EscalaProps) {
  const { palette } = useTheme();
  return (
    <View style={styles.bloque} testID={testID}>
      <AppText variant="label">{label}</AppText>
      <View style={styles.valores} accessibilityRole="radiogroup">
        {VALORES.map((n) => {
          const activo = value === n;
          return (
            <Pressable
              key={n}
              testID={testID ? `${testID}-${n}` : undefined}
              accessibilityRole="radio"
              accessibilityState={{ checked: activo, disabled }}
              accessibilityLabel={valueLabel(n)}
              disabled={disabled}
              onPress={() => onChange(n)}
              style={[
                styles.valor,
                {
                  borderColor: activo ? palette.primary : palette.control,
                  backgroundColor: activo ? palette.primary : palette.surface,
                },
              ]}
            >
              <AppText variant="label" style={{ color: activo ? palette.onPrimary : palette.text }}>
                {String(n)}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.extremos}>
        <AppText variant="caption" tone="muted">
          {`0 · ${minLabel}`}
        </AppText>
        <AppText variant="caption" tone="muted">
          {`${maxLabel} · 10`}
        </AppText>
      </View>
      {descriptor ? (
        <AppText variant="caption" testID={testID ? `${testID}-descriptor` : undefined}>
          {descriptor}
        </AppText>
      ) : null}
      {error ? (
        <AppText variant="caption" tone="error" testID={testID ? `${testID}-error` : undefined}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bloque: { gap: 6 },
  valores: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  valor: {
    width: touchTarget.min,
    height: touchTarget.min,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extremos: { flexDirection: 'row', justifyContent: 'space-between' },
});
