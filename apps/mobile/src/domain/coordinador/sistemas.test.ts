import { describe, expect, it } from 'vitest';

import { JUGADORES_POR_MODALIDAD, MODALIDADES } from '../../models';
import {
  cambiarModalidad,
  cambiarPuesto,
  desplazarPosicion,
  idSistemaPredefinido,
  MARGEN_CAMPO,
  moverPosicion,
  posicionesIniciales,
  semillasPendientes,
  sistemasPredefinidos,
  validarSistema,
} from './sistemas';

describe('semillas de sistemas de juego (§6)', () => {
  const semillas = sistemasPredefinidos();

  it('incluye las 9 formaciones de §6 con IDs deterministas', () => {
    expect(semillas.map((s) => `${s.data.modalidad} ${s.data.nombre}`)).toEqual([
      'F11 1-4-4-2',
      'F11 1-4-3-3',
      'F11 1-4-2-3-1',
      'F11 1-3-5-2',
      'F11 1-3-4-3',
      'F8 1-3-3-1',
      'F8 1-2-3-2',
      'F7 1-3-2-1',
      'F7 1-2-3-1',
    ]);
    expect(semillas[0]?.id).toBe('predef-f11-1-4-4-2');
    expect(idSistemaPredefinido('F7', '1-2-3-1')).toBe('predef-f7-1-2-3-1');
  });

  it.each(sistemasPredefinidos().map((s) => [s.data.nombre, s] as const))(
    '%s es válida y cuadra con su modalidad',
    (_nombre, semilla) => {
      expect(semilla.data.num_jugadores).toBe(JUGADORES_POR_MODALIDAD[semilla.data.modalidad]);
      expect(semilla.data.predefinido).toBe(true);
      expect(validarSistema(semilla.data)).toEqual({});
    },
  );

  it('solo siembra las que faltan', () => {
    const pendientes = semillasPendientes([{ uid: 'predef-f11-1-4-4-2' }, { uid: 'otro' }]);
    expect(pendientes).toHaveLength(8);
    expect(pendientes.some((s) => s.id === 'predef-f11-1-4-4-2')).toBe(false);
  });

  it.each(MODALIDADES)('posiciones iniciales de %s', (modalidad) => {
    const pos = posicionesIniciales(modalidad);
    expect(pos).toHaveLength(JUGADORES_POR_MODALIDAD[modalidad]);
    expect(cambiarModalidad(modalidad)).toEqual(pos);
  });
});

describe('validarSistema', () => {
  const base = {
    nombre: '1-4-4-2',
    modalidad: 'F11' as const,
    posiciones: posicionesIniciales('F11'),
  };

  it('nombre obligatorio, corto y con dibujo coherente', () => {
    expect(validarSistema({ ...base, nombre: ' ' }).nombre).toBe('validation.required');
    expect(validarSistema({ ...base, nombre: 'x'.repeat(31) }).nombre).toBe('validation.tooLong');
    expect(validarSistema({ ...base, nombre: '1-4-4-3' }).nombre).toBe(
      'coordinador.sistemas.errors.dibujo',
    );
    expect(validarSistema({ ...base, nombre: 'Rombo ofensivo' })).toEqual({});
  });

  it('número de jugadores, un portero y coordenadas dentro del campo', () => {
    expect(validarSistema({ ...base, posiciones: base.posiciones.slice(1) }).posiciones).toBe(
      'coordinador.sistemas.errors.numero',
    );
    const sinPortero = cambiarPuesto(base.posiciones, 0, 'defensa_central');
    expect(validarSistema({ ...base, posiciones: sinPortero }).posiciones).toBe(
      'coordinador.sistemas.errors.portero',
    );
    const fuera = base.posiciones.map((p, i) => (i === 3 ? { ...p, x: 1.2 } : p));
    expect(validarSistema({ ...base, posiciones: fuera }).posiciones).toBe(
      'coordinador.sistemas.errors.coordenadas',
    );
    expect(validarSistema({ ...base, modalidad: 'X' as never }).modalidad).toBe(
      'validation.required',
    );
  });
});

describe('editor de posiciones', () => {
  const pos = posicionesIniciales('F7');

  it('mueve dentro del campo con margen', () => {
    const movidas = moverPosicion(pos, 2, 1.5, -1);
    expect(movidas[2]).toMatchObject({ x: 1 - MARGEN_CAMPO, y: MARGEN_CAMPO });
    expect(movidas[0]).toBe(pos[0]);
  });

  it('desplaza con las flechas y cambia el puesto', () => {
    const p = pos[1]!;
    expect(desplazarPosicion(pos, 1, 0.05, -0.05)[1]).toMatchObject({
      x: Math.round((p.x + 0.05) * 1000) / 1000,
      y: Math.round((p.y - 0.05) * 1000) / 1000,
    });
    expect(desplazarPosicion(pos, 99, 0.1, 0.1)).toEqual(pos);
    expect(cambiarPuesto(pos, 1, 'carrilero_derecho')[1]?.posicion).toBe('carrilero_derecho');
  });
});
