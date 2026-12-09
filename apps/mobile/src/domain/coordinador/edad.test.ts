import { describe, expect, it } from 'vitest';

import {
  aniosNacimiento,
  categoriaParaEdad,
  edadDeportiva,
  encajaGenero,
  edadReal,
  enRangoDeEdad,
  esMenor,
} from './edad';

const t2526 = { fecha_inicio: new Date(2025, 6, 1) };

describe('edad deportiva por año natural (ADR-0026)', () => {
  it('es el año de inicio de la temporada menos el de nacimiento', () => {
    expect(edadDeportiva(new Date(2014, 0, 1), t2526)).toBe(11);
    expect(edadDeportiva(new Date(2014, 11, 31), t2526)).toBe(11);
    expect(edadDeportiva(new Date(2015, 0, 1), t2526)).toBe(10);
  });

  it('rango cerrado de la categoría y años de nacimiento', () => {
    const alevin = { edad_min: 10, edad_max: 11 };
    expect(enRangoDeEdad(10, alevin)).toBe(true);
    expect(enRangoDeEdad(11, alevin)).toBe(true);
    expect(enRangoDeEdad(9, alevin)).toBe(false);
    expect(enRangoDeEdad(12, alevin)).toBe(false);
    expect(aniosNacimiento(alevin, t2526)).toEqual({ desde: 2014, hasta: 2015 });
  });

  it('categoría para una edad: la primera por orden', () => {
    const cats = [
      { uid: 'b', edad_min: 14, edad_max: 15, orden: 3 },
      { uid: 'a', edad_min: 14, edad_max: 15, orden: 2 },
      { uid: 'c', edad_min: 10, edad_max: 11, orden: 1 },
    ];
    expect(categoriaParaEdad(14, cats)?.uid).toBe('a');
    expect(categoriaParaEdad(30, cats)).toBeNull();
    expect(categoriaParaEdad(null, cats)).toBeNull();
  });

  it('con género (BL-08): la primera de su edad y de su género o mixta', () => {
    const cats = [
      { uid: 'fem', edad_min: 14, edad_max: 15, orden: 1, genero: 'femenino' as const },
      { uid: 'masc', edad_min: 14, edad_max: 15, orden: 2, genero: 'masculino' as const },
      { uid: 'mixta', edad_min: 10, edad_max: 11, orden: 3, genero: 'mixto' as const },
    ];
    expect(categoriaParaEdad(14, cats, 'masculino')?.uid).toBe('masc');
    expect(categoriaParaEdad(14, cats, 'femenino')?.uid).toBe('fem');
    expect(categoriaParaEdad(14, cats)?.uid).toBe('fem');
    expect(categoriaParaEdad(10, cats, 'masculino')?.uid).toBe('mixta');
    expect(encajaGenero('masculino', { genero: 'femenino' })).toBe(false);
    expect(encajaGenero('masculino', { genero: 'mixto' })).toBe(true);
    expect(encajaGenero(null, { genero: 'femenino' })).toBe(true);
    expect(encajaGenero('femenino', {})).toBe(true);
  });
});

describe('edad real (menores, §14)', () => {
  const nacimiento = new Date(2008, 4, 20);
  it('cuenta el cumpleaños', () => {
    expect(edadReal(nacimiento, new Date(2026, 4, 19))).toBe(17);
    expect(edadReal(nacimiento, new Date(2026, 4, 20))).toBe(18);
    expect(edadReal(nacimiento, new Date(2026, 3, 30))).toBe(17);
    expect(esMenor(nacimiento, new Date(2026, 4, 19))).toBe(true);
    expect(esMenor(nacimiento, new Date(2026, 5, 1))).toBe(false);
  });
});
