import en from './en.json';
import es from './es.json';
import {
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGES,
  type Language,
  type Messages,
  type PluralForms,
  type TranslateFn,
  type TranslationKey,
  type TranslationParams,
} from './types';

/**
 * Catálogos tipados. Si a `en.json` le falta una clave de `es.json`, esta asignación
 * no compila (typecheck en rojo). El test de i18n comprueba además el sentido inverso.
 */
export const catalogs: Readonly<Record<Language, Messages>> = { es, en };

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/**
 * Decide el idioma efectivo: la preferencia del usuario (`users.idioma`) si existe;
 * si no, el primer idioma del dispositivo soportado; si no, `es`.
 */
export function resolveLanguage(
  preference: Language | null | undefined,
  deviceLanguageCodes: readonly (string | null | undefined)[],
): Language {
  if (preference && isLanguage(preference)) return preference;
  for (const code of deviceLanguageCodes) {
    const normalized = code?.trim().toLowerCase().split(/[-_]/)[0];
    if (isLanguage(normalized)) return normalized;
  }
  return DEFAULT_LANGUAGE;
}

function isPluralForms(value: unknown): value is PluralForms {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Record<string, unknown>).one === 'string' &&
    typeof (value as Record<string, unknown>).other === 'string'
  );
}

function lookup(messages: Messages, key: string): string | PluralForms | undefined {
  let node: unknown = messages;
  for (const segment of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Record<string, unknown>)[segment];
  }
  if (typeof node === 'string' || isPluralForms(node)) return node;
  return undefined;
}

/**
 * Categoría plural CLDR. Usa `Intl.PluralRules` si el motor lo ofrece (Hermes puede no
 * tenerlo) y, si no, la regla común a es/en (1 → `one`; resto → `other`).
 */
export function pluralCategory(language: Language, count: number): Intl.LDMLPluralRule {
  if (typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function') {
    return new Intl.PluralRules(language).select(count);
  }
  return Math.abs(count) === 1 ? 'one' : 'other';
}

function selectPluralForm(forms: PluralForms, language: Language, count: number): string {
  if (count === 0 && forms.zero !== undefined) return forms.zero;
  return pluralCategory(language, count) === 'one' ? forms.one : forms.other;
}

function formatParam(language: Language, value: string | number): string {
  if (typeof value === 'number') {
    try {
      return new Intl.NumberFormat(language).format(value);
    } catch {
      return String(value);
    }
  }
  return value;
}

/** Sustituye `{nombre}` por el parámetro correspondiente; los que faltan se dejan intactos. */
export function interpolate(
  template: string,
  language: Language,
  params: TranslationParams = {},
): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : formatParam(language, value);
  });
}

/**
 * Crea la función `t` para un idioma. Una clave inexistente devuelve la propia clave
 * (visible en QA) en lugar de romper la UI. Las entradas plurales usan `params.count`.
 */
export function createTranslator(language: Language): TranslateFn {
  const messages = catalogs[language];
  return (key: TranslationKey, params?: TranslationParams): string => {
    const entry = lookup(messages, key) ?? lookup(catalogs[DEFAULT_LANGUAGE], key);
    if (entry === undefined) return key;
    if (typeof entry === 'string') return interpolate(entry, language, params);
    const count = typeof params?.count === 'number' ? params.count : 0;
    return interpolate(selectPluralForm(entry, language, count), language, params);
  };
}

/** Lista plana de claves de un catálogo (para el test de completitud). */
export function collectKeys(node: unknown, prefix = ''): string[] {
  if (typeof node === 'string' || isPluralForms(node)) return [prefix];
  if (typeof node !== 'object' || node === null) return [];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
    collectKeys(value, prefix ? `${prefix}.${key}` : key),
  );
}
