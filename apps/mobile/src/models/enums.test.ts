import { describe, expect, it } from 'vitest';

import {
  GRUPO_POR_POSICION,
  JUGADORES_POR_MODALIDAD,
  MODALIDADES,
  PARTES_POR_DEFECTO,
  POSICIONES,
  ROLES,
} from './enums';

describe('enumeraciones de dominio (§6)', () => {
  it('cinco roles', () => {
    expect(ROLES).toEqual(['coordinador', 'entrenador', 'ayudante', 'jugador', 'familiar']);
  });

  it('las 15 posiciones tienen grupo POR/DEF/CEN/DEL', () => {
    expect(POSICIONES).toHaveLength(15);
    const grupos = new Set(Object.values(GRUPO_POR_POSICION));
    expect([...grupos].sort()).toEqual(['CEN', 'DEF', 'DEL', 'POR']);
    expect(GRUPO_POR_POSICION.portero).toBe('POR');
    expect(GRUPO_POR_POSICION.delantero_centro).toBe('DEL');
  });

  it('jugadores en campo y partes por defecto por modalidad (§6, §8.3)', () => {
    expect(MODALIDADES.map((m) => JUGADORES_POR_MODALIDAD[m])).toEqual([11, 8, 7, 5]);
    expect(
      MODALIDADES.map(
        (m) => `${PARTES_POR_DEFECTO[m].partes}x${PARTES_POR_DEFECTO[m].minutos_por_parte}`,
      ),
    ).toEqual(['2x45', '2x30', '2x25', '2x20']);
  });
});
