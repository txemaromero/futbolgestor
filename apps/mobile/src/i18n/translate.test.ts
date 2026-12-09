import { describe, expect, it } from 'vitest';

import en from './en.json';
import es from './es.json';
import {
  collectKeys,
  createTranslator,
  interpolate,
  isLanguage,
  pluralCategory,
  resolveLanguage,
} from './translate';
import type { TranslationKey } from './types';

describe('catálogos i18n', () => {
  it('es y en tienen exactamente las mismas claves (en ambos sentidos)', () => {
    const esKeys = collectKeys(es).sort();
    const enKeys = collectKeys(en).sort();
    expect(enKeys).toEqual(esKeys);
    expect(esKeys.length).toBeGreaterThan(0);
  });

  it('ningún texto está vacío', () => {
    const t = { es: createTranslator('es'), en: createTranslator('en') };
    for (const language of ['es', 'en'] as const) {
      for (const key of collectKeys(language === 'es' ? es : en)) {
        expect(
          t[language](key as TranslationKey, { count: 2 }).trim(),
          `${language}:${key}`,
        ).not.toBe('');
      }
    }
  });

  it('los placeholders {x} coinciden entre idiomas', () => {
    const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const flatten = (node: unknown, prefix = ''): Record<string, string> => {
      if (typeof node === 'string') return { [prefix]: node };
      return Object.entries(node as Record<string, unknown>).reduce<Record<string, string>>(
        (acc, [k, v]) => ({ ...acc, ...flatten(v, prefix ? `${prefix}.${k}` : k) }),
        {},
      );
    };
    const esFlat = flatten(es);
    const enFlat = flatten(en);
    for (const [key, text] of Object.entries(esFlat)) {
      expect(placeholders(enFlat[key] ?? ''), key).toEqual(placeholders(text));
    }
  });
});

describe('resolveLanguage', () => {
  it('prioriza la preferencia explícita del usuario', () => {
    expect(resolveLanguage('en', ['es-ES'])).toBe('en');
  });

  it('sin preferencia usa el primer idioma soportado del dispositivo', () => {
    expect(resolveLanguage(null, ['fr', 'en-GB', 'es'])).toBe('en');
    expect(resolveLanguage(undefined, ['EN_us'])).toBe('en');
  });

  it('cae a es si el dispositivo no tiene idiomas soportados', () => {
    expect(resolveLanguage(null, ['fr-FR', null, undefined])).toBe('es');
    expect(resolveLanguage(null, [])).toBe('es');
  });
});

describe('isLanguage', () => {
  it('solo acepta los idiomas soportados', () => {
    expect(isLanguage('es')).toBe(true);
    expect(isLanguage('en')).toBe(true);
    expect(isLanguage('fr')).toBe(false);
    expect(isLanguage(null)).toBe(false);
  });
});

describe('createTranslator', () => {
  it('traduce claves anidadas en cada idioma', () => {
    expect(createTranslator('es')('auth.login.title')).toBe('Inicia sesión');
    expect(createTranslator('en')('auth.login.title')).toBe('Sign in');
  });

  it('interpola parámetros', () => {
    expect(createTranslator('es')('shell.greeting', { nombre: 'Ana' })).toBe('Hola, Ana');
  });

  it('elige la forma plural según count', () => {
    const t = createTranslator('es');
    expect(t('notifications.unread', { count: 1 })).toBe('Tienes 1 notificación nueva');
    expect(t('notifications.unread', { count: 5 })).toBe('Tienes 5 notificaciones nuevas');
    expect(createTranslator('en')('notifications.unread', { count: 1 })).toBe(
      'You have 1 new notification',
    );
  });

  it('devuelve la clave si no existe (visible en QA, sin romper la UI)', () => {
    expect(createTranslator('es')('no.existe' as TranslationKey)).toBe('no.existe');
  });
});

describe('interpolate', () => {
  it('deja intactos los placeholders sin valor', () => {
    expect(interpolate('Hola {name} {x}', 'es', { name: 'Ana' })).toBe('Hola Ana {x}');
  });

  it('formatea números según el idioma', () => {
    expect(interpolate('{n}', 'es', { n: 1234.5 })).toBe('1234,5');
    expect(interpolate('{n}', 'en', { n: 1234.5 })).toBe('1,234.5');
  });
});

describe('pluralCategory', () => {
  it('1 → one y el resto → other en es/en', () => {
    expect(pluralCategory('es', 1)).toBe('one');
    expect(pluralCategory('es', 0)).toBe('other');
    expect(pluralCategory('en', 2)).toBe('other');
  });
});
