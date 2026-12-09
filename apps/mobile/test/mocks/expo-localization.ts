import type { Calendar, Locale } from 'expo-localization';

/** Locale por defecto de los tests: español de España (idioma por defecto de la app). */
export function makeLocale(languageTag: string): Locale {
  const [languageCode = null, regionCode = null] = languageTag.split('-');
  return {
    languageTag,
    languageCode,
    languageScriptCode: null,
    regionCode,
    languageRegionCode: regionCode,
    currencyCode: 'EUR',
    currencySymbol: '€',
    languageCurrencyCode: 'EUR',
    languageCurrencySymbol: '€',
    decimalSeparator: ',',
    digitGroupingSeparator: '.',
    textDirection: 'ltr',
    measurementSystem: 'metric',
    temperatureUnit: 'celsius',
  };
}

const calendar: Calendar = {
  calendar: 'gregory',
  timeZone: 'Europe/Madrid',
  uses24hourClock: true,
  firstWeekday: 2,
} as Calendar;

let locales: [Locale, ...Locale[]] = [makeLocale('es-ES')];

/** Cambia los locales del «dispositivo» en un test. Se restaura en `beforeEach` (vitest.setup.ts). */
export function __setDeviceLocales(tags: [string, ...string[]]): void {
  const [first, ...rest] = tags;
  locales = [makeLocale(first), ...rest.map(makeLocale)];
}

export function __resetDeviceLocales(): void {
  locales = [makeLocale('es-ES')];
}

export const getLocales = (): [Locale, ...Locale[]] => locales;
export const useLocales = (): [Locale, ...Locale[]] => locales;
export const getCalendars = (): [Calendar, ...Calendar[]] => [calendar];
export const useCalendars = (): [Calendar, ...Calendar[]] => [calendar];
