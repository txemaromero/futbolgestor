import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { useTheme } from '../theme';
import { spacing, touchTarget } from '../tokens';
import { AppText } from './AppText';
import { Icon } from './Icon';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectListProps<T extends string> {
  options: readonly SelectOption<T>[];
  selected: T | null;
  onSelect: (value: T) => void;
  testID?: string;
}

/** Lista de opciones excluyentes con check en la seleccionada (idioma, tema, rol…). */
export function SelectList<T extends string>({
  options,
  selected,
  onSelect,
  testID,
}: SelectListProps<T>) {
  const { palette } = useTheme();
  return (
    <View testID={testID} accessibilityRole="radiogroup">
      {options.map((option) => {
        const isSelected = option.value === selected;
        return (
          <Pressable
            key={option.value}
            testID={testID ? `${testID}-${option.value}` : undefined}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected, checked: isSelected }}
            accessibilityLabel={option.label}
            onPress={() => onSelect(option.value)}
            style={[styles.row, { borderBottomColor: palette.border }]}
          >
            <AppText style={styles.flex}>{option.label}</AppText>
            {isSelected ? <Icon name="checkmark" color={palette.link} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

interface SwitchRowProps {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  testID?: string;
}

export function SwitchRow({ label, value, onValueChange, disabled, testID }: SwitchRowProps) {
  const { palette } = useTheme();
  return (
    <View style={[styles.row, { borderBottomColor: palette.border }]}>
      <AppText style={styles.flex}>{label}</AppText>
      <Switch
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ true: palette.primary, false: palette.control }}
      />
    </View>
  );
}

interface CheckboxRowProps {
  label: string;
  checked: boolean;
  onToggle: () => void;
  error?: string;
  testID?: string;
}

export function CheckboxRow({ label, checked, onToggle, error, testID }: CheckboxRowProps) {
  const { palette } = useTheme();
  return (
    <View>
      <Pressable
        testID={testID}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={label}
        onPress={onToggle}
        style={styles.checkRow}
      >
        <Icon
          name={checked ? 'checkbox' : 'square-outline'}
          color={checked ? palette.primary : palette.textMuted}
        />
        <AppText style={styles.flex}>{label}</AppText>
      </Pressable>
      {error ? (
        <AppText variant="caption" tone="error" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget.min + 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: spacing.xs,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: touchTarget.min,
  },
  flex: { flex: 1 },
});
