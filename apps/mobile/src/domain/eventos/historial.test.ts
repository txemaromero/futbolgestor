import { describe, expect, it } from 'vitest';

import type { Intervalo } from '../intervalos';
import { cargarPorTramos, tramoAnterior } from './historial';

const DIA = 86_400_000;
const dias = (t: Intervalo) => Math.round((t.fin.getTime() - t.inicio.getTime()) / DIA);
const opciones = { minimoPorTramo: 30, diasIniciales: 14, diasMaximos: 112 };

/** Un evento al día (a las 18:00) entre `desde` y `hasta`, y los tramos que se pidieron. */
function unoAlDia() {
  const pedidos: Intervalo[] = [];
  const cargar = async (t: Intervalo) => {
    pedidos.push(t);
    const n = Math.round((t.fin.getTime() - t.inicio.getTime()) / DIA);
    return Array.from({ length: n }, (_, i) => new Date(t.inicio.getTime() + i * DIA));
  };
  return { pedidos, cargar };
}

describe('tramoAnterior', () => {
  it('los días que acaban en `hasta`, sin pasar de `desde`', () => {
    const hasta = new Date(2026, 2, 10, 9);
    expect(tramoAnterior(new Date(2025, 7, 1), hasta, 14)).toEqual({
      inicio: new Date(2026, 1, 24, 9),
      fin: hasta,
    });
    expect(tramoAnterior(new Date(2026, 2, 1), hasta, 14)).toEqual({
      inicio: new Date(2026, 2, 1),
      fin: hasta,
    });
  });

  it('cuenta días del calendario aunque cambie la hora', () => {
    // El 29 de marzo de 2026 cambia la hora en Europa: el tramo sigue empezando a las 9:00.
    const t = tramoAnterior(new Date(2025, 0, 1), new Date(2026, 3, 5, 9), 14);
    expect(t.inicio).toEqual(new Date(2026, 2, 22, 9));
  });
});

describe('cargarPorTramos', () => {
  const hasta = new Date(2026, 2, 10, 9);
  const desde = new Date(2024, 6, 1);

  it('para en cuanto reúne el mínimo, con tramos que se duplican y sin huecos', async () => {
    const { pedidos, cargar } = unoAlDia();
    const r = await cargarPorTramos(cargar, (l) => l.length, desde, hasta, opciones);
    expect(pedidos.map(dias)).toEqual([14, 28]);
    expect(pedidos[0]?.fin).toEqual(hasta);
    expect(pedidos[1]?.fin).toEqual(pedidos[0]?.inicio);
    expect(r.lotes.flat()).toHaveLength(42);
    expect(r.siguiente).toEqual(pedidos[1]?.inicio);
  });

  it('sin eventos, sigue hasta el principio con tramos de como mucho 112 días', async () => {
    const pedidos: Intervalo[] = [];
    const r = await cargarPorTramos(
      async (t) => {
        pedidos.push(t);
        return 0;
      },
      (n) => n,
      new Date(2025, 0, 1),
      hasta,
      opciones,
    );
    expect(pedidos.slice(0, 5).map(dias)).toEqual([14, 28, 56, 112, 112]);
    expect(pedidos.at(-1)?.inicio).toEqual(new Date(2025, 0, 1));
    for (let i = 1; i < pedidos.length; i++) {
      expect(pedidos[i]?.fin).toEqual(pedidos[i - 1]?.inicio);
    }
    expect(r.siguiente).toBeNull();
  });

  it('la siguiente carga sigue donde lo dejó la anterior', async () => {
    const { cargar } = unoAlDia();
    const primera = await cargarPorTramos(cargar, (l) => l.length, desde, hasta, opciones);
    const { pedidos, cargar: cargar2 } = unoAlDia();
    await cargarPorTramos(cargar2, (l) => l.length, desde, primera.siguiente ?? hasta, opciones);
    expect(pedidos[0]?.fin).toEqual(primera.siguiente);
  });

  it('un rango vacío no lee nada', async () => {
    const { pedidos, cargar } = unoAlDia();
    const r = await cargarPorTramos(cargar, (l) => l.length, hasta, hasta, opciones);
    expect(pedidos).toEqual([]);
    expect(r).toEqual({ lotes: [], siguiente: null });
  });
});
