import { useLocales } from 'expo-localization';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import { createTranslator, resolveLanguage } from './translate';
import type { Language, TranslateFn } from './types';

export interface I18nContextValue {
  /** Idioma efectivo en uso. */
  language: Language;
  /** El del dispositivo, sin la preferencia: el de los push si no hay preferencia (BL-27). */
  deviceLanguage: Language;
  /** Preferencia explícita del usuario; `null` = idioma del dispositivo. */
  preference: Language | null;
  t: TranslateFn;
  setPreference: (preference: Language | null) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

interface I18nProviderProps {
  children: ReactNode;
  initialPreference?: Language | null;
}

/**
 * Proveedor de i18n. La inicialización es síncrona (`useLocales` de expo-localization lee
 * los locales del dispositivo sin esperar), así que no hay parpadeo de idioma al arrancar.
 * En la Fase 2 la preferencia se sincroniza con `users/{uid}.idioma`.
 */
export function I18nProvider({ children, initialPreference = null }: I18nProviderProps) {
  const locales = useLocales();
  const [preference, setPreference] = useState<Language | null>(initialPreference);

  const deviceLanguageCodes = useMemo(
    () => locales.map((locale) => locale.languageCode),
    [locales],
  );
  const language = resolveLanguage(preference, deviceLanguageCodes);
  const deviceLanguage = resolveLanguage(null, deviceLanguageCodes);

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      deviceLanguage,
      preference,
      t: createTranslator(language),
      setPreference,
    }),
    [language, deviceLanguage, preference],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error('useI18n debe usarse dentro de <I18nProvider>');
  }
  return context;
}
