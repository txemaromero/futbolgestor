import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { CATALOGO, type TipoNotificacion } from '../src/lib/catalogo';
import { TEXTOS, type Idioma } from '../src/lib/textos';

/**
 * La app pinta la bandeja con su i18n (`push.*`) y las funciones pintan el push con
 * `TEXTOS`: deben ser idénticos (ADR-0059).
 */
const app = (idioma: Idioma) =>
  JSON.parse(
    readFileSync(
      join(__dirname, '..', '..', 'apps', 'mobile', 'src', 'i18n', `${idioma}.json`),
      'utf8',
    ),
  ) as { push: unknown };

describe('textos de las notificaciones', () => {
  it.each(['es', 'en'] as const)('el espacio push de la app (%s) coincide con TEXTOS', (idioma) => {
    expect(app(idioma).push).toEqual(TEXTOS[idioma]);
  });

  it('cada tipo del catálogo tiene título en los dos idiomas', () => {
    for (const tipo of Object.keys(CATALOGO) as TipoNotificacion[]) {
      for (const idioma of ['es', 'en'] as const) {
        expect(TEXTOS[idioma][tipo], `${idioma}.${tipo}`).toBeDefined();
      }
    }
  });
});
