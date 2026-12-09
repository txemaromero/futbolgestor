import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Calendar,
  CalendarProvider,
  LocaleConfig,
  WeekCalendar,
  type DateData,
} from 'react-native-calendars';

import type { MarcaDia, ModoCalendario } from '../../domain/eventos/calendario';
import { nombresDias, nombresMeses, useI18n, type Language } from '../../i18n';
import { useTheme } from '../../ui/theme';
import { fontFamily, radius } from '../../ui/tokens';

/**
 * Vista semanal o mensual con `react-native-calendars` (§8.3): un punto por tipo de evento
 * (entrenamiento en primario, partido en éxito) y el día elegido resaltado. Los nombres de
 * días y meses salen de `Intl` en el idioma activo.
 */
interface CalendarioVistaProps {
  modo: ModoCalendario;
  /** Día elegido, 'YYYY-MM-DD'. */
  dia: string;
  marcas: Readonly<Record<string, MarcaDia>>;
  onDia: (clave: string) => void;
  onMes: (clave: string) => void;
}

const configurados = new Set<Language>();

/** Registra el idioma en `LocaleConfig` (global de la librería) y lo activa. */
function usarIdioma(language: Language, hoy: string): void {
  if (!configurados.has(language)) {
    LocaleConfig.locales[language] = {
      monthNames: nombresMeses(language, 'long'),
      monthNamesShort: nombresMeses(language, 'short'),
      dayNames: nombresDias(language, 'long'),
      dayNamesShort: nombresDias(language, 'short'),
      today: hoy,
    };
    configurados.add(language);
  }
  LocaleConfig.defaultLocale = language;
}

export function CalendarioVista({ modo, dia, marcas, onDia, onMes }: CalendarioVistaProps) {
  const { t, language } = useI18n();
  const { palette, scheme } = useTheme();
  usarIdioma(language, t('eventos.calendario.hoy'));

  const markedDates = useMemo(() => {
    const out: Record<
      string,
      { dots: { key: string; color: string }[]; selected?: boolean; selectedColor?: string }
    > = {};
    for (const [clave, marca] of Object.entries(marcas)) {
      const dots = [];
      if (marca.entrenamientos > 0) dots.push({ key: 'entrenamiento', color: palette.primary });
      if (marca.partidos > 0) dots.push({ key: 'partido', color: palette.success });
      out[clave] = {
        dots: marca.soloCancelados ? dots.map((d) => ({ ...d, color: palette.textMuted })) : dots,
      };
    }
    out[dia] = { dots: out[dia]?.dots ?? [], selected: true, selectedColor: palette.primary };
    return out;
  }, [marcas, dia, palette]);

  const theme = useMemo(
    () => ({
      calendarBackground: palette.surface,
      backgroundColor: palette.surface,
      dayTextColor: palette.text,
      textDisabledColor: palette.textMuted,
      monthTextColor: palette.text,
      textSectionTitleColor: palette.textMuted,
      todayTextColor: palette.link,
      selectedDayBackgroundColor: palette.primary,
      selectedDayTextColor: palette.onPrimary,
      arrowColor: palette.link,
      textDayFontFamily: fontFamily.regular,
      textMonthFontFamily: fontFamily.semibold,
      textDayHeaderFontFamily: fontFamily.medium,
      textDayFontSize: 16,
      textMonthFontSize: 18,
    }),
    [palette],
  );

  const alElegir = (d: DateData) => onDia(d.dateString);
  const alCambiarMes = (d: DateData) => onMes(d.dateString);

  return (
    <View
      testID="calendario-vista"
      style={[styles.box, { borderColor: palette.border, backgroundColor: palette.surface }]}
    >
      {modo === 'mes' ? (
        <Calendar
          key={`mes-${language}-${scheme}`}
          testID="calendario-mes"
          current={dia}
          firstDay={1}
          markingType="multi-dot"
          markedDates={markedDates}
          onDayPress={alElegir}
          onMonthChange={alCambiarMes}
          enableSwipeMonths
          theme={theme}
        />
      ) : (
        <CalendarProvider
          key={`semana-${language}-${scheme}`}
          style={styles.provider}
          date={dia}
          onDateChanged={(fecha) => onDia(fecha)}
          onMonthChange={alCambiarMes}
        >
          <WeekCalendar
            testID="calendario-semana"
            firstDay={1}
            markingType="multi-dot"
            markedDates={markedDates}
            onDayPress={alElegir}
            theme={theme}
          />
        </CalendarProvider>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: radius.md, overflow: 'hidden', minHeight: 96 },
  // El proveedor usa `flex: 1`; dentro de un ScrollView se mide por su contenido.
  provider: { flex: 0 },
});
