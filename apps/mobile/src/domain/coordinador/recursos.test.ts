import { describe, expect, it } from 'vitest';

import { inicioDeSemana } from '../intervalos';
import { ocupacionDelDia, ocupaciones, ocupacionSemanal, solapamientosRecurso } from './recursos';

const d = (dia: number, hora: number, min = 0) => new Date(2025, 8, dia, hora, min);

const entrenamientos = [
  {
    uid: 'e1',
    equipo_uid: 'eq-1',
    fecha_inicio: d(1, 18),
    fecha_fin: d(1, 19, 30),
    recurso_uids: ['campo-1', 'vest-1'],
    titulo: 'Táctica',
    estado: 'programado' as const,
  },
  {
    uid: 'e2',
    equipo_uid: 'eq-2',
    fecha_inicio: d(1, 19),
    fecha_fin: d(1, 20, 30),
    recurso_uids: ['campo-1'],
    estado: 'programado' as const,
  },
  {
    uid: 'e3',
    equipo_uid: 'eq-2',
    fecha_inicio: d(2, 18),
    fecha_fin: d(2, 19),
    recurso_uids: ['campo-1'],
    estado: 'cancelado' as const,
  },
];
const partidos = [
  {
    uid: 'p1',
    equipo_uid: 'eq-1',
    fecha_inicio: d(6, 10),
    configuracion: { partes: 2, minutos_por_parte: 45 },
    recurso_uids: ['campo-1'],
    rival: 'CD Rival',
    estado: 'programado' as const,
  },
];

describe('ocupación de recursos (RF-008)', () => {
  const todas = ocupaciones(entrenamientos, partidos);

  it('una ocupación por recurso y evento; los cancelados no ocupan', () => {
    expect(todas.map((o) => `${o.recurso_uid}:${o.evento_uid}`)).toEqual([
      'campo-1:e1',
      'vest-1:e1',
      'campo-1:e2',
      'campo-1:p1',
    ]);
    // El partido sin hora de fin dura partes × minutos + 30 (§9.4).
    const partido = todas.find((o) => o.evento_uid === 'p1');
    expect(partido?.fin).toEqual(d(6, 12));
    expect(partido?.titulo).toBe('CD Rival');
    expect(todas[2]?.titulo).toBe('');
  });

  it('vista semanal de lunes a domingo', () => {
    const lunes = inicioDeSemana(d(3, 12));
    expect(lunes).toEqual(new Date(2025, 8, 1));
    const semana = ocupacionSemanal('campo-1', todas, lunes);
    expect(semana).toHaveLength(7);
    expect(semana[0]?.ocupaciones.map((o) => o.evento_uid)).toEqual(['e1', 'e2']);
    expect(semana[5]?.ocupaciones.map((o) => o.evento_uid)).toEqual(['p1']);
    expect(semana[1]?.ocupaciones).toEqual([]);
  });

  it('detecta dobles reservas del mismo recurso', () => {
    expect(solapamientosRecurso(todas).map(([a, b]) => [a.evento_uid, b.evento_uid])).toEqual([
      ['e1', 'e2'],
    ]);
  });

  it('porcentaje de horario útil ocupado (unión de franjas)', () => {
    const semana = ocupacionSemanal('campo-1', todas, d(1, 0));
    // 18:00–20:30 = 2,5 h de 15 h útiles.
    expect(ocupacionDelDia(semana[0]!)).toBeCloseTo(2.5 / 15);
    expect(ocupacionDelDia(semana[1]!)).toBe(0);
    const fueraDeHorario = {
      dia: d(9, 0),
      ocupaciones: [{ ...todas[0]!, inicio: d(9, 5), fin: d(9, 7) }],
    };
    expect(ocupacionDelDia(fueraDeHorario)).toBe(0);
  });
});
