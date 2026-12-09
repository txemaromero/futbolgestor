import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { formatDate, formatTime, type Language } from '../../i18n';
import { useTheme } from '../theme';
import { fontFamily, fontSize, radius, spacing, touchTarget } from '../tokens';
import { AppText } from './AppText';
import { Button } from './Button';
import { Icon } from './Icon';
import { SearchBar } from './Lists';

/**
 * Selectores (§10): `DateField` (DatePickerField), `SelectField` + `SearchableSelectModal` y
 * `ColorField`. Los textos llegan ya traducidos; la búsqueda ignora tildes y mayúsculas.
 */

/** Mediodía local: evita que un cambio de zona horaria mueva la fecha de día. */
function mediodia(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
}

interface DateFieldProps {
  label: string;
  value: Date | null;
  onChange: (date: Date) => void;
  placeholder: string;
  doneLabel: string;
  language: Language;
  error?: string;
  minimumDate?: Date;
  maximumDate?: Date;
  testID?: string;
}

export function DateField({
  label,
  value,
  onChange,
  placeholder,
  doneLabel,
  language,
  error,
  minimumDate,
  maximumDate,
  testID,
}: DateFieldProps) {
  const { palette, scheme } = useTheme();
  const [open, setOpen] = useState(false);
  const inicial = value ?? maximumDate ?? new Date();
  const elegir = (d: Date | undefined) => {
    if (d) onChange(mediodia(d));
  };
  const abrir = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: inicial,
        mode: 'date',
        minimumDate,
        maximumDate,
        onValueChange: (_event, date) => elegir(date),
      });
    } else {
      setOpen(true);
    }
  };

  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? formatDate(language, value) : placeholder}`}
        onPress={abrir}
        style={[
          styles.input,
          {
            borderColor: error ? palette.error : palette.control,
            backgroundColor: palette.surface,
          },
        ]}
      >
        <AppText tone={value ? 'default' : 'muted'} style={styles.flex}>
          {value ? formatDate(language, value) : placeholder}
        </AppText>
        <Icon name="calendar-outline" size={20} color={palette.textMuted} />
      </Pressable>
      {error ? (
        <AppText variant="caption" tone="error" testID={testID ? `${testID}-error` : undefined}>
          {error}
        </AppText>
      ) : null}
      {open ? (
        <Modal transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <View style={[styles.backdrop, { backgroundColor: palette.overlay }]}>
            <View style={[styles.sheet, { backgroundColor: palette.surface }]}>
              <DateTimePicker
                testID={testID ? `${testID}-picker` : undefined}
                value={inicial}
                mode="date"
                display="inline"
                locale={language === 'es' ? 'es-ES' : 'en-GB'}
                themeVariant={scheme}
                minimumDate={minimumDate}
                maximumDate={maximumDate}
                onValueChange={(_event, date) => elegir(date)}
              />
              <Button
                label={doneLabel}
                onPress={() => setOpen(false)}
                testID={testID ? `${testID}-done` : undefined}
              />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

interface TimeFieldProps {
  label: string;
  value: Date | null;
  onChange: (time: Date) => void;
  placeholder: string;
  doneLabel: string;
  language: Language;
  error?: string;
  /** Acción para vaciar el campo (opcional): p. ej. «Quitar concentración». */
  onClear?: () => void;
  clearLabel?: string;
  testID?: string;
}

/** Hora del día (`TimeField`, §10). Solo importan la hora y los minutos del valor. */
export function TimeField({
  label,
  value,
  onChange,
  placeholder,
  doneLabel,
  language,
  error,
  onClear,
  clearLabel,
  testID,
}: TimeFieldProps) {
  const { palette, scheme } = useTheme();
  const [open, setOpen] = useState(false);
  const inicial = value ?? new Date(2026, 0, 1, 18, 0);
  const elegir = (d: Date | undefined) => {
    if (d) onChange(d);
  };
  const abrir = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: inicial,
        mode: 'time',
        is24Hour: true,
        onValueChange: (_event, date) => elegir(date),
      });
    } else {
      setOpen(true);
    }
  };
  const texto = value ? formatTime(language, value) : placeholder;

  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <View style={styles.timeRow}>
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${texto}`}
          onPress={abrir}
          style={[
            styles.input,
            styles.flex,
            {
              borderColor: error ? palette.error : palette.control,
              backgroundColor: palette.surface,
            },
          ]}
        >
          <AppText tone={value ? 'default' : 'muted'} style={styles.flex}>
            {texto}
          </AppText>
          <Icon name="time-outline" size={20} color={palette.textMuted} />
        </Pressable>
        {value && onClear && clearLabel ? (
          <Pressable
            testID={testID ? `${testID}-clear` : undefined}
            accessibilityRole="button"
            accessibilityLabel={clearLabel}
            onPress={onClear}
            style={styles.clear}
          >
            <Icon name="close-circle-outline" size={24} color={palette.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText variant="caption" tone="error" testID={testID ? `${testID}-error` : undefined}>
          {error}
        </AppText>
      ) : null}
      {open ? (
        <Modal transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <View style={[styles.backdrop, { backgroundColor: palette.overlay }]}>
            <View style={[styles.sheet, { backgroundColor: palette.surface }]}>
              <DateTimePicker
                testID={testID ? `${testID}-picker` : undefined}
                value={inicial}
                mode="time"
                display="spinner"
                is24Hour
                locale={language === 'es' ? 'es-ES' : 'en-GB'}
                themeVariant={scheme}
                onValueChange={(_event, date) => elegir(date)}
              />
              <Button
                label={doneLabel}
                onPress={() => setOpen(false)}
                testID={testID ? `${testID}-done` : undefined}
              />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

export interface SelectItem {
  value: string;
  label: string;
  sublabel?: string;
}

interface SearchableSelectModalProps {
  visible: boolean;
  title: string;
  items: readonly SelectItem[];
  selected: readonly string[];
  onSelect: (value: string) => void;
  onClose: () => void;
  searchPlaceholder: string;
  clearLabel: string;
  closeLabel: string;
  emptyLabel: string;
  testID?: string;
}

/** Lista con buscador en un modal (`SearchableSelectModal`, §10). */
export function SearchableSelectModal({
  visible,
  title,
  items,
  selected,
  onSelect,
  onClose,
  searchPlaceholder,
  clearLabel,
  closeLabel,
  emptyLabel,
  testID,
}: SearchableSelectModalProps) {
  const { palette } = useTheme();
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .trim();
    if (!q) return items;
    return items.filter((i) =>
      `${i.label} ${i.sublabel ?? ''}`
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase()
        .includes(q),
    );
  }, [items, query]);

  if (!visible) return null;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose} testID={testID}>
      <View style={[styles.full, { backgroundColor: palette.background }]}>
        <View style={styles.header}>
          <AppText variant="subtitle" accessibilityRole="header" style={styles.flex}>
            {title}
          </AppText>
          <Button
            label={closeLabel}
            variant="text"
            onPress={onClose}
            testID={testID ? `${testID}-close` : undefined}
          />
        </View>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder={searchPlaceholder}
          clearLabel={clearLabel}
          testID={testID ? `${testID}-search` : undefined}
        />
        <FlatList
          data={filtered}
          keyExtractor={(i) => i.value}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <AppText tone="muted" center>
              {emptyLabel}
            </AppText>
          }
          renderItem={({ item }) => {
            const isSelected = selected.includes(item.value);
            return (
              <Pressable
                testID={testID ? `${testID}-item-${item.value}` : undefined}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isSelected }}
                accessibilityLabel={item.sublabel ? `${item.label}, ${item.sublabel}` : item.label}
                onPress={() => onSelect(item.value)}
                style={[styles.option, { borderBottomColor: palette.border }]}
              >
                <View style={styles.flex}>
                  <AppText>{item.label}</AppText>
                  {item.sublabel ? (
                    <AppText variant="caption" tone="muted">
                      {item.sublabel}
                    </AppText>
                  ) : null}
                </View>
                {isSelected ? <Icon name="checkmark" color={palette.link} /> : null}
              </Pressable>
            );
          }}
        />
      </View>
    </Modal>
  );
}

interface SelectFieldProps {
  label: string;
  value: string | null;
  items: readonly SelectItem[];
  onChange: (value: string | null) => void;
  placeholder: string;
  /** Texto de la opción «ninguno» (si se permite dejarlo vacío). */
  noneLabel?: string;
  searchPlaceholder: string;
  clearLabel: string;
  closeLabel: string;
  emptyLabel: string;
  error?: string;
  testID?: string;
}

/** Campo de selección única que abre un `SearchableSelectModal`. */
export function SelectField({
  label,
  value,
  items,
  onChange,
  placeholder,
  noneLabel,
  error,
  testID,
  ...modal
}: SelectFieldProps) {
  const { palette } = useTheme();
  const [open, setOpen] = useState(false);
  const actual = items.find((i) => i.value === value);
  const opciones = noneLabel ? [{ value: '', label: noneLabel }, ...items] : items;
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${actual?.label ?? placeholder}`}
        onPress={() => setOpen(true)}
        style={[
          styles.input,
          {
            borderColor: error ? palette.error : palette.control,
            backgroundColor: palette.surface,
          },
        ]}
      >
        <AppText tone={actual ? 'default' : 'muted'} style={styles.flex}>
          {actual?.label ?? placeholder}
        </AppText>
        <Icon name="chevron-down" size={20} color={palette.textMuted} />
      </Pressable>
      {error ? (
        <AppText variant="caption" tone="error" testID={testID ? `${testID}-error` : undefined}>
          {error}
        </AppText>
      ) : null}
      <SearchableSelectModal
        {...modal}
        visible={open}
        title={label}
        items={opciones}
        selected={value ? [value] : noneLabel ? [''] : []}
        onSelect={(v) => {
          onChange(v || null);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
        testID={testID ? `${testID}-modal` : undefined}
      />
    </View>
  );
}

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  swatches: readonly string[];
  hexLabel: string;
  testID?: string;
}

/** Color de una prenda: muestrario + valor hexadecimal (`ColorField`). */
export function ColorField({
  label,
  value,
  onChange,
  swatches,
  hexLabel,
  testID,
}: ColorFieldProps) {
  const { palette } = useTheme();
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <View style={styles.swatches}>
        {swatches.map((c) => {
          const selected = c.toUpperCase() === value.toUpperCase();
          return (
            <Pressable
              key={c}
              testID={testID ? `${testID}-${c.slice(1)}` : undefined}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${label} ${c}`}
              onPress={() => onChange(c)}
              style={[
                styles.swatch,
                {
                  backgroundColor: c,
                  borderColor: selected ? palette.primary : palette.control,
                  borderWidth: selected ? 3 : 1,
                },
              ]}
            />
          );
        })}
      </View>
      <TextInput
        testID={testID ? `${testID}-hex` : undefined}
        value={value}
        onChangeText={onChange}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={7}
        accessibilityLabel={`${label} ${hexLabel}`}
        style={[
          styles.hex,
          { borderColor: palette.border, color: palette.text, backgroundColor: palette.surface },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  flex: { flex: 1 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  clear: {
    minWidth: touchTarget.min,
    minHeight: touchTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.sm,
    minHeight: touchTarget.min + 4,
    paddingHorizontal: spacing.sm,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.md,
  },
  sheet: { borderRadius: radius.md, padding: spacing.sm, gap: spacing.sm },
  full: { flex: 1, padding: spacing.md, gap: spacing.sm, paddingTop: spacing.lg + spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget.min + 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: spacing.xs,
  },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  swatch: { width: touchTarget.min, height: touchTarget.min, borderRadius: radius.sm },
  hex: {
    borderWidth: 1,
    borderRadius: radius.sm,
    minHeight: touchTarget.min,
    paddingHorizontal: spacing.sm,
    fontFamily: fontFamily.regular,
    fontSize: fontSize.md,
    width: 140,
  },
});
