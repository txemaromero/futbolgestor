import type es from './es.json';

/** Idiomas soportados. `es` es el idioma por defecto y la fuente de verdad del catálogo. */
export type Language = 'es' | 'en';

export const SUPPORTED_LANGUAGES: readonly Language[] = ['es', 'en'];
export const DEFAULT_LANGUAGE: Language = 'es';

/** Forma del catálogo: la define `es.json`; `en.json` debe tener exactamente las mismas claves. */
export type Messages = typeof es;

/** Entrada plural: `{ "one": "...", "other": "..." }` (opcionalmente `zero`). */
export interface PluralForms {
  zero?: string;
  one: string;
  other: string;
}

type Join<P extends string, K extends string> = P extends '' ? K : `${P}.${K}`;

/** Todas las claves traducibles en notación de puntos (`auth.login.title`, `roles.jugador`…). */
export type TranslationKey<T = Messages, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? Join<P, K>
    : T[K] extends PluralForms
      ? Join<P, K>
      : TranslationKey<T[K], Join<P, K>>;
}[keyof T & string];

/** Parámetros de interpolación: `{name}` en el texto se sustituye por `params.name`. */
export type TranslationParams = Readonly<Record<string, string | number>>;

export type TranslateFn = (key: TranslationKey, params?: TranslationParams) => string;
