import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme';
import { radius, spacing, touchTarget } from '../tokens';
import { AppText } from './AppText';
import { Icon } from './Icon';

/**
 * Selector numérico con − y + (§10): partes y minutos del partido, minuto de una incidencia.
 * Botones de 44 px (60 con `size="field"`); el valor se anuncia como «ajustable».
 */
interface StepperProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  /** Texto del valor (p. ej. `30'+2'`). */
  format?: (value: number) => string;
  decrementLabel: string;
  incrementLabel: string;
  size?: 'default' | 'field';
  disabled?: boolean;
  testID?: string;
}

export function Stepper({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  format = String,
  decrementLabel,
  incrementLabel,
  size = 'default',
  disabled,
  testID,
}: StepperProps) {
  const { palette } = useTheme();
  const lado = size === 'field' ? touchTarget.field : touchTarget.min;
  const boton = (signo: -1 | 1) => {
    const siguiente = value + signo * step;
    const bloqueado = disabled || siguiente < min || siguiente > max;
    return (
      <Pressable
        testID={testID ? `${testID}-${signo < 0 ? 'menos' : 'mas'}` : undefined}
        accessibilityRole="button"
        accessibilityLabel={signo < 0 ? decrementLabel : incrementLabel}
        accessibilityState={{ disabled: bloqueado }}
        disabled={bloqueado}
        onPress={() => onChange(siguiente)}
        style={[
          styles.boton,
          {
            width: lado,
            height: lado,
            borderColor: palette.control,
            backgroundColor: palette.surface,
            opacity: bloqueado ? 0.4 : 1,
          },
        ]}
      >
        <Icon name={signo < 0 ? 'remove' : 'add'} size={22} color={palette.link} />
      </Pressable>
    );
  };
  return (
    <View style={styles.fila} testID={testID}>
      <AppText variant="label" style={styles.label}>
        {label}
      </AppText>
      <View
        style={styles.control}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min, max, now: value, text: format(value) }}
      >
        {boton(-1)}
        <AppText
          variant="subtitle"
          style={styles.valor}
          testID={testID ? `${testID}-valor` : undefined}
        >
          {format(value)}
        </AppText>
        {boton(1)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { flex: 1 },
  control: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  boton: {
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valor: { minWidth: 56, textAlign: 'center' },
});
