import type { Language } from './types';

/**
 * Fechas y horas con `Intl` según el idioma (§11). Las vistas nunca formatean a mano.
 */
const LOCALE: Record<Language, string> = { es: 'es-ES', en: 'en-GB' };

export function formatDate(
  language: Language,
  date: Date,
  style: 'short' | 'medium' | 'long' = 'medium',
): string {
  return new Intl.DateTimeFormat(LOCALE[language], { dateStyle: style }).format(date);
}

export function formatTime(language: Language, date: Date): string {
  return new Intl.DateTimeFormat(LOCALE[language], { hour: '2-digit', minute: '2-digit' }).format(
    date,
  );
}

export function formatDateTime(language: Language, date: Date): string {
  return new Intl.DateTimeFormat(LOCALE[language], {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/** «lun 1» / «Mon 1»: cabecera de día en la vista semanal. */
export function formatWeekday(language: Language, date: Date): string {
  return new Intl.DateTimeFormat(LOCALE[language], { weekday: 'short', day: 'numeric' }).format(
    date,
  );
}

export function formatPercent(language: Language, value: number): string {
  return new Intl.NumberFormat(LOCALE[language], {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(value);
}

/** Número con hasta `digitos` decimales («1,2» / «1.2»): Hooper, ACWR y medias. */
export function formatDecimal(language: Language, value: number, digitos = 1): string {
  return new Intl.NumberFormat(LOCALE[language], { maximumFractionDigits: digitos }).format(value);
}

/** «mar 26» / «Mar 26»: etiqueta corta de mes para las gráficas. */
export function formatMonthShort(language: Language, date: Date): string {
  return capitalizar(new Intl.DateTimeFormat(LOCALE[language], { month: 'short' }).format(date));
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase() + texto.slice(1);
}

/** Nombres de los meses (enero…diciembre) según el idioma, para el calendario. */
export function nombresMeses(language: Language, estilo: 'long' | 'short'): string[] {
  const f = new Intl.DateTimeFormat(LOCALE[language], { month: estilo });
  return Array.from({ length: 12 }, (_, m) => capitalizar(f.format(new Date(2026, m, 1))));
}

/** Nombres de los días empezando en domingo (formato de `react-native-calendars`). */
export function nombresDias(language: Language, estilo: 'long' | 'short'): string[] {
  const f = new Intl.DateTimeFormat(LOCALE[language], { weekday: estilo });
  // 4 de enero de 2026 es domingo.
  return Array.from({ length: 7 }, (_, d) => capitalizar(f.format(new Date(2026, 0, 4 + d))));
}

/** «martes, 10 de marzo» / «Tuesday 10 March»: cabecera de la lista del día. */
export function formatDayLong(language: Language, date: Date): string {
  return new Intl.DateTimeFormat(LOCALE[language], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
}
