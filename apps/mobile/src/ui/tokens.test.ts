import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { contraste } from '../domain/coordinador/club';
import { estiloBarraEstado, resolveScheme } from './theme';
import { darkPalette, lightPalette, type Palette } from './tokens';

/**
 * Auditoría de contraste (§10, WCAG AA, Fase 12) sobre las parejas que usan los componentes:
 * texto ≥ 4.5:1 y controles o iconos que transmiten estado ≥ 3:1, en los dos temas.
 */
type Clave = keyof Palette;
const FONDOS: Clave[] = ['background', 'surface', 'surfaceMuted'];

const TEXTO: [Clave, Clave][] = [
  ...(['text', 'textMuted', 'link', 'success', 'warning', 'error'] as Clave[]).flatMap((t) =>
    FONDOS.map((f): [Clave, Clave] => [t, f]),
  ),
  // Avisos y chips de estado (InlineNotification, StatusChip, Button «success» suave).
  ['success', 'successBg'],
  ['warning', 'warningBg'],
  ['error', 'errorBg'],
  ['text', 'successBg'],
  ['text', 'warningBg'],
  ['text', 'errorBg'],
  ['text', 'infoBg'],
  ['textMuted', 'infoBg'],
  ['link', 'infoBg'],
  // Botones sólidos y contador de no leídas.
  ['onPrimary', 'primary'],
  ['onSuccess', 'success'],
  ['onError', 'error'],
  // Pase de lista: texto del estado marcado sobre su color.
  ['background', 'success'],
  ['background', 'error'],
  ['background', 'warning'],
  // Cabecera de marca y tab bar.
  ['onBrand', 'brand'],
  ['onBrandMuted', 'brand'],
  ['tabInactive', 'brand'],
];

const CONTROLES: [Clave, Clave][] = [
  ...(['control', 'primary'] as Clave[]).flatMap((c) =>
    (['background', 'surface'] as Clave[]).map((f): [Clave, Clave] => [c, f]),
  ),
  ['control', 'surfaceMuted'],
  // Botón contorneado sobre la cabecera de marca (bloqueo e introducción).
  ['onBrandMuted', 'brand'],
  ['error', 'surface'],
  ['success', 'surface'],
  ['warning', 'surface'],
];

describe.each([
  ['claro', lightPalette],
  ['oscuro', darkPalette],
])('contraste del tema %s', (_tema, palette) => {
  it.each(TEXTO)('texto %s sobre %s ≥ 4.5:1', (texto, fondo) => {
    expect(contraste(palette[texto], palette[fondo])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(CONTROLES)('control %s sobre %s ≥ 3:1', (control, fondo) => {
    expect(contraste(palette[control], palette[fondo])).toBeGreaterThanOrEqual(3);
  });

  it('los dos temas definen los mismos tokens', () => {
    expect(Object.keys(palette).sort()).toEqual(Object.keys(lightPalette).sort());
  });
});

describe('tema', () => {
  it('la preferencia del usuario manda; «system» sigue al dispositivo', () => {
    expect(resolveScheme('dark', 'light')).toBe('dark');
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', null)).toBe('light');
  });

  it('barra de estado clara sobre la cabecera de marca o el tema oscuro', () => {
    expect(estiloBarraEstado(true, 'light')).toBe('light');
    expect(estiloBarraEstado(false, 'dark')).toBe('light');
    expect(estiloBarraEstado(false, 'light')).toBe('dark');
  });
});

/**
 * Modo oscuro completo: ninguna vista ni componente usa colores fijos; todos salen del tema
 * (`useTheme().palette`) o de `tokens.ts`. Los colores de las equipaciones y del informe PDF
 * son datos o un documento impreso, y viven en `domain/`.
 */
describe('sin colores fijos en la interfaz', () => {
  const raiz = join(__dirname, '..');
  const COLOR = /#[0-9A-Fa-f]{3,8}\b|rgba?\(|\b(?:'|")(?:white|black)(?:'|")/;

  function ficheros(dir: string): string[] {
    return readdirSync(dir).flatMap((nombre) => {
      const ruta = join(dir, nombre);
      if (statSync(ruta).isDirectory()) return nombre === 'domain' ? [] : ficheros(ruta);
      return /\.tsx$/.test(nombre) && !/\.test\.tsx$/.test(nombre) ? [ruta] : [];
    });
  }

  it('las vistas y componentes toman los colores del tema', () => {
    const conColores = ficheros(raiz).flatMap((ruta) =>
      readFileSync(ruta, 'utf8')
        .split('\n')
        .map((linea, i) => ({ linea: linea.trim(), n: i + 1 }))
        .filter(({ linea }) => !linea.startsWith('//') && !linea.startsWith('*'))
        .filter(({ linea }) => COLOR.test(linea))
        .map(({ n }) => `${relative(raiz, ruta)}:${n}`),
    );
    expect(conColores).toEqual([]);
  });
});
