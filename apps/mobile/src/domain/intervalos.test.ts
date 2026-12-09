import { describe, expect, it } from 'vitest';

import {
  duracionPartidoMin,
  inicioDeSemana,
  inicioDelDia,
  intervaloEntrenamiento,
  intervaloPartido,
  solapan,
  sumarDias,
} from './intervalos';
import { tasaAsistencia, valorarAsistencia } from './stats/asistencia';

const h = (hora: number, min = 0) => new Date(2025, 8, 1, hora, min);

describe('intervalos semiabiertos [inicio, fin) (§9.4)', () => {
  it('se solapan si comparten algún instante', () => {
    expect(solapan({ inicio: h(18), fin: h(20) }, { inicio: h(19), fin: h(21) })).toBe(true);
    expect(solapan({ inicio: h(18), fin: h(20) }, { inicio: h(18, 30), fin: h(19) })).toBe(true);
  });

  it('el límite exacto no es solapamiento', () => {
    expect(solapan({ inicio: h(18), fin: h(20) }, { inicio: h(20), fin: h(21) })).toBe(false);
    expect(solapan({ inicio: h(20), fin: h(21) }, { inicio: h(18), fin: h(20) })).toBe(false);
  });

  it('un partido sin fin dura partes × minutos + 30', () => {
    const config = { partes: 2, minutos_por_parte: 25 };
    expect(duracionPartidoMin(config)).toBe(80);
    expect(intervaloPartido({ fecha_inicio: h(10), configuracion: config }).fin).toEqual(h(11, 20));
    expect(intervaloEntrenamiento({ fecha_inicio: h(18), fecha_fin: h(19) })).toEqual({
      inicio: h(18),
      fin: h(19),
    });
  });

  it('días y semanas en calendario local', () => {
    expect(inicioDelDia(h(18, 45))).toEqual(new Date(2025, 8, 1));
    expect(sumarDias(h(18), 30)).toEqual(new Date(2025, 9, 1, 18));
    expect(inicioDeSemana(new Date(2025, 8, 7, 22))).toEqual(new Date(2025, 8, 1)); // domingo → lunes
    expect(inicioDeSemana(new Date(2025, 8, 1, 9))).toEqual(new Date(2025, 8, 1));
  });
});

describe('tasa de asistencia (§9.1)', () => {
  const registros = [
    { estado: 'presente' as const },
    { estado: 'justificado' as const },
    { estado: 'ausente' as const },
    { estado: 'presente' as const },
  ];

  it('los justificados cuentan en el denominador salvo configuración', () => {
    expect(tasaAsistencia(registros)).toBe(0.5);
    expect(tasaAsistencia(registros, false)).toBeCloseTo(2 / 3);
    expect(tasaAsistencia([])).toBeNull();
    expect(tasaAsistencia([{ estado: 'justificado' }], false)).toBeNull();
  });

  it('valoración: ≥ 80 % buena · 60–79 % mejorable · < 60 % baja', () => {
    expect(valorarAsistencia(0.8)).toBe('buena');
    expect(valorarAsistencia(0.79)).toBe('mejorable');
    expect(valorarAsistencia(0.6)).toBe('mejorable');
    expect(valorarAsistencia(0.59)).toBe('baja');
  });
});
