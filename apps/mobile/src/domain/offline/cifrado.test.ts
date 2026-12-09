import { describe, expect, it } from 'vitest';

import { aUtf8, desenvolver, deUtf8, envolver, MARCA_CIFRADO } from './cifrado';

describe('cifrado de la caché y la cola: formato (BL-22)', () => {
  const textos = [
    '',
    'Convocatoria',
    'Ñandú, árbitro, pingüino · «2-1» — €',
    'Molestia 🦵 en la rodilla 👍🏽 ⚽',
    '{"v":{"zona":"Tobillo","fecha":{"__fecha":"2026-03-10T08:00:00.000Z"}},"t":1}',
  ];

  it.each(textos)('UTF-8 igual que TextEncoder y TextDecoder: %s', (texto) => {
    const bytes = aUtf8(texto);
    expect([...bytes]).toEqual([...new TextEncoder().encode(texto)]);
    expect(deUtf8(bytes)).toBe(texto);
  });

  it('un sustituto suelto se codifica como U+FFFD y una secuencia rota se lee como U+FFFD', () => {
    expect([...aUtf8('a\ud800b')]).toEqual([...new TextEncoder().encode('a\ud800b')]);
    expect([...aUtf8('\udc00')]).toEqual([0xef, 0xbf, 0xbd]);
    expect(deUtf8(new Uint8Array([0x61, 0xff, 0x62]))).toBe('a�b');
    expect(deUtf8(new Uint8Array([0xc3]))).toBe('�');
  });

  it('textos largos (más de un bloque) sin perder nada', () => {
    const largo = 'ñ⚽'.repeat(10_000);
    expect(deUtf8(aUtf8(largo))).toBe(largo);
  });

  it('el valor guardado lleva la marca; lo que no la lleva no se lee', () => {
    expect(envolver('QUJD')).toBe(`${MARCA_CIFRADO}QUJD`);
    expect(desenvolver(envolver('QUJD'))).toBe('QUJD');
    expect(desenvolver('[{"tipo":"asistencia"}]')).toBeNull();
  });
});
