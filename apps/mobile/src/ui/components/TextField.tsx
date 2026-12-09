import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { useTheme } from '../theme';
import { fontFamily, fontSize, radius, spacing, touchTarget } from '../tokens';
import { AppText } from './AppText';
import { Icon } from './Icon';

interface TextFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  /** Mensaje de error ya traducido (validación inline, §10). */
  error?: string;
  hint?: string;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoComplete?: 'email' | 'password' | 'new-password' | 'name' | 'tel' | 'off';
  secureTextEntry?: boolean;
  editable?: boolean;
  maxLength?: number;
  onSubmitEditing?: () => void;
  testID?: string;
  /** Contenido a la derecha del campo (p. ej. mostrar/ocultar contraseña). */
  accessory?: React.ReactNode;
}

export function TextField({
  label,
  error,
  hint,
  testID,
  accessory,
  editable = true,
  ...input
}: TextFieldProps) {
  const { palette } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? palette.error : focused ? palette.primary : palette.control;

  return (
    <View style={styles.container}>
      <AppText variant="label">{label}</AppText>
      <View style={[styles.inputRow, { borderColor, backgroundColor: palette.surface }]}>
        <TextInput
          testID={testID}
          accessibilityLabel={label}
          accessibilityHint={hint}
          editable={editable}
          placeholderTextColor={palette.textMuted}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.input, { color: palette.text }]}
          allowFontScaling
          {...input}
        />
        {accessory}
      </View>
      {error ? (
        <AppText
          variant="caption"
          tone="error"
          accessibilityLiveRegion="polite"
          testID={testID ? `${testID}-error` : undefined}
        >
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

interface PasswordFieldProps extends Omit<TextFieldProps, 'secureTextEntry' | 'accessory'> {
  showLabel: string;
  hideLabel: string;
}

/** Campo de contraseña con mostrar/ocultar (§8.1). */
export function PasswordField({ showLabel, hideLabel, testID, ...props }: PasswordFieldProps) {
  const { palette } = useTheme();
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      {...props}
      testID={testID}
      secureTextEntry={!visible}
      autoCapitalize="none"
      accessory={
        <Pressable
          testID={testID ? `${testID}-toggle` : undefined}
          accessibilityRole="button"
          accessibilityLabel={visible ? hideLabel : showLabel}
          onPress={() => setVisible((v) => !v)}
          style={styles.toggle}
        >
          <Icon name={visible ? 'eye-off-outline' : 'eye-outline'} color={palette.textMuted} />
        </Pressable>
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.sm,
    minHeight: touchTarget.min + 4,
  },
  input: {
    flex: 1,
    fontFamily: fontFamily.regular,
    fontSize: fontSize.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
  },
  toggle: {
    minWidth: touchTarget.min,
    minHeight: touchTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
