import { describe, expect, it } from 'vitest';

import { coincideBusqueda, compararTexto, normalizarTexto } from '../texto';
import {
  buscarCategorias,
  categoriaDesdeInput,
  ordenarDivisiones,
  ordenarEquipos,
  parseEntero,
  textoOpcional,
  validarCategoria,
  validarDivision,
  validarEquipo,
  validarRecurso,
} from './estructura';

describe('texto', () => {
  it('normaliza y busca sin tildes ni mayúsculas', () => {
    expect(normalizarTexto('  Álvaro   PÉREZ ')).toBe('alvaro perez');
    expect(coincideBusqueda('perez alv', 'Álvaro', 'Pérez')).toBe(true);
    expect(coincideBusqueda('', 'x')).toBe(true);
    expect(coincideBusqueda('7', 'Ana', null, 7)).toBe(true);
    expect(coincideBusqueda('luis', 'Ana', undefined)).toBe(false);
    expect(['Zoe', 'Ñandú', 'Álex', 'Nora'].sort(compararTexto)).toEqual([
      'Álex',
      'Nora',
      'Ñandú',
      'Zoe',
    ]);
  });
});

describe('números de formulario', () => {
  it('parseEntero acepta enteros en rango', () => {
    expect(parseEntero(' 12 ', 0, 99)).toBe(12);
    expect(parseEntero('-1', 0, 99)).toBeNull();
    expect(parseEntero('1.5', 0, 99)).toBeNull();
    expect(parseEntero('', 0, 99)).toBeNull();
    expect(textoOpcional('  ')).toBeUndefined();
    expect(textoOpcional(' a ')).toBe('a');
  });
});

describe('categorías', () => {
  const ok = {
    nombre: 'Alevín',
    edad_min: '10',
    edad_max: '11',
    genero: 'mixto' as const,
    modalidad: 'F7' as const,
    orden: '1',
  };

  it('valida nombre, edades por año natural y orden', () => {
    expect(validarCategoria(ok)).toEqual({});
    expect(
      validarCategoria({ ...ok, nombre: '', edad_min: '2', edad_max: 'x', orden: '' }),
    ).toEqual({
      nombre: 'validation.required',
      edad_min: 'coordinador.categorias.errors.edad',
      edad_max: 'coordinador.categorias.errors.edad',
      orden: 'coordinador.errors.numero',
    });
    expect(validarCategoria({ ...ok, edad_min: '12' }).edad_max).toBe(
      'coordinador.categorias.errors.rango',
    );
    expect(validarCategoria({ ...ok, nombre: 'x'.repeat(61) }).nombre).toBe('validation.tooLong');
    expect(categoriaDesdeInput({ ...ok, nombre: ' Alevín ' })).toEqual({
      nombre: 'Alevín',
      edad_min: 10,
      edad_max: 11,
      genero: 'mixto',
      modalidad: 'F7',
      orden: 1,
    });
  });

  it('buscador por nombre, modalidad o edad, en orden', () => {
    const cats = [
      { nombre: 'Infantil', modalidad: 'F11' as const, edad_min: 12, edad_max: 13, orden: 2 },
      { nombre: 'Alevín', modalidad: 'F7' as const, edad_min: 10, edad_max: 11, orden: 1 },
      { nombre: 'Benjamín', modalidad: 'F7' as const, edad_min: 8, edad_max: 9, orden: 1 },
    ];
    expect(buscarCategorias(cats, '').map((c) => c.nombre)).toEqual([
      'Alevín',
      'Benjamín',
      'Infantil',
    ]);
    expect(buscarCategorias(cats, 'alevin').map((c) => c.nombre)).toEqual(['Alevín']);
    expect(buscarCategorias(cats, 'f11').map((c) => c.nombre)).toEqual(['Infantil']);
    expect(buscarCategorias(cats, '13').map((c) => c.nombre)).toEqual(['Infantil']);
  });
});

describe('divisiones, equipos y recursos', () => {
  it('divisiones', () => {
    expect(
      validarDivision({ nombre: 'Preferente', categoria_uid: 'c', nivel: '1', es_activa: true }),
    ).toEqual({});
    expect(
      validarDivision({ nombre: '', categoria_uid: null, nivel: '101', es_activa: true }),
    ).toEqual({
      nombre: 'validation.required',
      categoria_uid: 'validation.required',
      nivel: 'coordinador.errors.numero',
    });
    expect(
      validarDivision({ nombre: 'x'.repeat(81), categoria_uid: 'c', nivel: '0', es_activa: true })
        .nombre,
    ).toBe('validation.tooLong');
    expect(
      ordenarDivisiones([
        { nombre: 'B', nivel: 2 },
        { nombre: 'A', nivel: 2 },
        { nombre: 'Z', nivel: 1 },
      ]).map((d) => d.nombre),
    ).toEqual(['Z', 'A', 'B']);
  });

  it('equipos: el máximo no puede quedar por debajo de la plantilla', () => {
    const ok = {
      nombre: 'Infantil A',
      categoria_uid: 'c',
      division_uid: null,
      sistema_juego_uid: null,
      max_jugadores: '',
      es_activo: true,
    };
    expect(validarEquipo(ok, { jugadoresActuales: 10 })).toEqual({});
    expect(
      validarEquipo({ ...ok, max_jugadores: '8' }, { jugadoresActuales: 10 }).max_jugadores,
    ).toBe('coordinador.equipos.errors.maxMenorQuePlantilla');
    expect(
      validarEquipo({ ...ok, max_jugadores: '0' }, { jugadoresActuales: 0 }).max_jugadores,
    ).toBe('coordinador.errors.numero');
    expect(
      validarEquipo({ ...ok, nombre: '', categoria_uid: null }, { jugadoresActuales: 0 }),
    ).toEqual({
      nombre: 'validation.required',
      categoria_uid: 'validation.required',
    });
    expect(validarEquipo({ ...ok, nombre: 'x'.repeat(81) }, { jugadoresActuales: 0 }).nombre).toBe(
      'validation.tooLong',
    );
    const cats = [
      { uid: 'c2', orden: 2 },
      { uid: 'c1', orden: 1 },
    ];
    expect(
      ordenarEquipos(
        [
          { nombre: 'B', categoria_uid: 'c1' },
          { nombre: 'A', categoria_uid: 'c2' },
          { nombre: 'C', categoria_uid: 'x' },
          { nombre: 'A', categoria_uid: 'c1' },
        ],
        cats,
      ).map((e) => `${e.categoria_uid}${e.nombre}`),
    ).toEqual(['c1A', 'c1B', 'c2A', 'xC']);
  });

  it('recursos', () => {
    const ok = {
      tipo: 'campo' as const,
      nombre: 'Campo 1',
      ubicacion: '',
      notas: '',
      es_activo: true,
    };
    expect(validarRecurso(ok)).toEqual({});
    expect(
      validarRecurso({ ...ok, nombre: '', ubicacion: 'x'.repeat(201), notas: 'x'.repeat(1001) }),
    ).toEqual({
      nombre: 'validation.required',
      ubicacion: 'validation.tooLong',
      notas: 'validation.tooLong',
    });
    expect(validarRecurso({ ...ok, nombre: 'x'.repeat(81) }).nombre).toBe('validation.tooLong');
  });
});
