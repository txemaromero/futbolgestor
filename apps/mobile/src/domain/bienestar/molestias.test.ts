import { describe, expect, it } from 'vitest';

import { alertasJugador } from '../stats/bienestar';
import { molestiasRepetidas } from './molestias';

const AHORA = new Date(2026, 2, 15, 12);
const dia = (d: number, h = 18) => new Date(2026, 2, d, h);
const pre = (d: number | Date, ...zonas: string[]) => ({
  fecha: typeof d === 'number' ? dia(d) : d,
  molestias: zonas.map((zona) => ({ zona, intensidad: 5 })),
});
const opciones = { veces: 3, dias: 14 };

describe('molestias repetidas (BL-25)', () => {
  it('la misma zona en al menos 3 formularios de los últimos 14 días, las más repetidas primero', () => {
    const pres = [
      pre(3, 'rodilla_der', 'tobillo_izq'),
      pre(6, 'rodilla_der'),
      pre(9, 'rodilla_der', 'tobillo_izq'),
      pre(12, 'tobillo_izq', 'rodilla_der'),
      pre(13, 'gemelo_izq'),
    ];
    expect(molestiasRepetidas(pres, AHORA, opciones)).toEqual([
      { zona: 'rodilla_der', veces: 4 },
      { zona: 'tobillo_izq', veces: 3 },
    ]);
  });

  it('un formulario cuenta una vez por zona, aunque la repita', () => {
    const pres = [pre(10, 'pie_der', 'pie_der'), pre(11, 'pie_der'), pre(12, 'pie_izq')];
    expect(molestiasRepetidas(pres, AHORA, opciones)).toEqual([]);
  });

  it('solo cuentan los de la ventana: ni los de hace más de 14 días ni los futuros', () => {
    // Desde el 15 a las 12:00, el 1 a las 11:00 cae a más de 14 días; a las 13:00, dentro.
    const pres = [pre(dia(1, 11), 'cabeza'), pre(5, 'cabeza'), pre(8, 'cabeza'), pre(16, 'cabeza')];
    expect(molestiasRepetidas(pres, AHORA, opciones)).toEqual([]);
    expect(molestiasRepetidas([...pres, pre(dia(1, 13), 'cabeza')], AHORA, opciones)).toEqual([
      { zona: 'cabeza', veces: 3 },
    ]);
    expect(molestiasRepetidas([...pres, pre(14, 'cabeza')], AHORA, opciones)).toEqual([
      { zona: 'cabeza', veces: 3 },
    ]);
  });

  it('el texto de «Otra zona» (o lo escrito antes de la lista) no se compara', () => {
    const pres = [pre(10, 'Rodilla'), pre(11, 'Rodilla'), pre(12, 'Rodilla'), { fecha: dia(13) }];
    expect(molestiasRepetidas(pres, AHORA, opciones)).toEqual([]);
  });

  it('con los umbrales del club: 3 veces en 14 días', () => {
    const pres = [pre(10, 'codo_der'), pre(11, 'codo_der'), pre(12, 'codo_der')];
    expect(molestiasRepetidas(pres, AHORA)).toEqual([{ zona: 'codo_der', veces: 3 }]);
  });

  it('es una alerta del jugador', () => {
    expect(alertasJugador({ molestiasRepetidas: 1 })).toEqual(['molestias_repetidas']);
    expect(alertasJugador({ molestiasRepetidas: 0 })).toEqual([]);
  });
});
