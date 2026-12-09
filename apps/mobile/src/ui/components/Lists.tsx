import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useTheme } from '../theme';
import { fontFamily, fontSize, radius, spacing, touchTarget } from '../tokens';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

/**
 * Listas, búsqueda y filtros (§10): `SearchBar`, `FilterChips`, `ListRow`, `StatusChip` y
 * `KpiCard`. Los textos llegan ya traducidos.
 */

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  clearLabel: string;
  testID?: string;
}

export function SearchBar({
  value,
  onChangeText,
  placeholder,
  clearLabel,
  testID,
}: SearchBarProps) {
  const { palette } = useTheme();
  return (
    <View
      style={[styles.search, { borderColor: palette.control, backgroundColor: palette.surface }]}
    >
      <Icon name="search" size={20} color={palette.textMuted} />
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.textMuted}
        accessibilityLabel={placeholder}
        autoCorrect={false}
        style={[styles.searchInput, { color: palette.text }]}
        allowFontScaling
      />
      {value ? (
        <Pressable
          testID={testID ? `${testID}-clear` : undefined}
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          onPress={() => onChangeText('')}
          style={styles.iconButton}
        >
          <Icon name="close-circle" size={20} color={palette.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

interface FilterChipsProps<T extends string> {
  label: string;
  options: readonly ChipOption<T>[];
  selected: T | null;
  /** Pulsar el chip seleccionado lo deselecciona (`null`). */
  onSelect: (value: T | null) => void;
  testID?: string;
}

export function FilterChips<T extends string>({
  label,
  options,
  selected,
  onSelect,
  testID,
}: FilterChipsProps<T>) {
  const { palette } = useTheme();
  return (
    <View style={styles.chipsBlock}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} testID={testID}>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
          {options.map((o) => {
            const isSelected = o.value === selected;
            return (
              <Pressable
                key={o.value}
                testID={testID ? `${testID}-${o.value}` : undefined}
                accessibilityRole="radio"
                accessibilityState={{ selected: isSelected, checked: isSelected }}
                accessibilityLabel={o.label}
                onPress={() => onSelect(isSelected ? null : o.value)}
                style={[
                  styles.chip,
                  {
                    borderColor: isSelected ? palette.primary : palette.control,
                    backgroundColor: isSelected ? palette.infoBg : palette.surface,
                  },
                ]}
              >
                {isSelected ? <Icon name="checkmark" size={16} color={palette.link} /> : null}
                <AppText variant="label">{o.label}</AppText>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

interface ListRowProps {
  title: string;
  subtitle?: string;
  onPress?: () => void;
  /** Contenido a la izquierda (avatar, icono, escudo). */
  leading?: ReactNode;
  /** Contenido a la derecha (chips, botones). */
  trailing?: ReactNode;
  accessibilityHint?: string;
  testID?: string;
}

export function ListRow({
  title,
  subtitle,
  onPress,
  leading,
  trailing,
  accessibilityHint,
  testID,
}: ListRowProps) {
  const { palette } = useTheme();
  const content = (
    <>
      {leading}
      <View style={styles.rowText}>
        <AppText variant="label" style={styles.rowTitle}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing}
      {onPress ? <Icon name="chevron-forward" size={18} color={palette.textMuted} /> : null}
    </>
  );
  const style = [styles.row, { borderBottomColor: palette.border }];
  return onPress ? (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={style}
    >
      {content}
    </Pressable>
  ) : (
    <View testID={testID} style={style}>
      {content}
    </View>
  );
}

export type ChipTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

/** Etiqueta de estado (§10 `StatusChip`): siempre con texto, nunca solo color. */
export function StatusChip({
  label,
  tone = 'neutral',
  testID,
}: {
  label: string;
  tone?: ChipTone;
  testID?: string;
}) {
  const { palette } = useTheme();
  const colors = {
    neutral: { bg: palette.surfaceMuted, fg: palette.text },
    info: { bg: palette.infoBg, fg: palette.text },
    success: { bg: palette.successBg, fg: palette.success },
    warning: { bg: palette.warningBg, fg: palette.warning },
    error: { bg: palette.errorBg, fg: palette.error },
  }[tone];
  return (
    <View testID={testID} style={[styles.status, { backgroundColor: colors.bg }]}>
      <AppText variant="caption" style={{ color: colors.fg }}>
        {label}
      </AppText>
    </View>
  );
}

interface KpiCardProps {
  label: string;
  value: string;
  icon: IconName;
  onPress?: () => void;
  testID?: string;
}

/** Tarjeta de indicador (§10 tarjeta KPI). */
export function KpiCard({ label, value, icon, onPress, testID }: KpiCardProps) {
  const { palette } = useTheme();
  const body = (
    <>
      <Icon name={icon} size={22} color={palette.link} />
      <AppText variant="title" testID={testID ? `${testID}-value` : undefined}>
        {value}
      </AppText>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
    </>
  );
  const style = [styles.kpi, { backgroundColor: palette.surface, borderColor: palette.border }];
  return onPress ? (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      style={style}
    >
      {body}
    </Pressable>
  ) : (
    <View testID={testID} accessible accessibilityLabel={`${label}: ${value}`} style={style}>
      {body}
    </View>
  );
}

/** Encabezado de sección dentro de una lista. */
export function SectionHeader({ title, testID }: { title: string; testID?: string }) {
  return (
    <AppText
      variant="label"
      tone="muted"
      accessibilityRole="header"
      testID={testID}
      style={styles.section}
    >
      {title}
    </AppText>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingLeft: spacing.sm,
    minHeight: touchTarget.min + 4,
  },
  searchInput: {
    flex: 1,
    fontFamily: fontFamily.regular,
    fontSize: fontSize.md,
    paddingVertical: 10,
  },
  iconButton: {
    minWidth: touchTarget.min,
    minHeight: touchTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsBlock: { gap: 4 },
  chips: { flexDirection: 'row', gap: spacing.xs, paddingVertical: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing.sm,
    minHeight: touchTarget.min,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: touchTarget.min + 12,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: fontSize.md },
  status: { borderRadius: 999, paddingHorizontal: spacing.xs, paddingVertical: 2 },
  kpi: {
    flexBasis: '47%',
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: 4,
    minHeight: touchTarget.field + 40,
  },
  section: { marginTop: spacing.sm, textTransform: 'uppercase' },
});
