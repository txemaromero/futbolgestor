import { describe, expect, it } from 'vitest';

import { claveLista, rangoEnVentanaCalendario } from './cache';
import {
  claveAsistencia,
  claveBienestar,
  claveReporte,
  claveRespuesta,
  conReintento,
  decidirTrasError,
  encolar,
  esperaTrasFallo,
  ganaLaAccion,
  listasParaEnviar,
  proximoVencimiento,
  quitar,
  TIPOS_OPERACION,
} from './cola';
import { deserializar, serializar } from './serializacion';

const t0 = new Date(2026, 2, 10, 18, 0);
const min = (m: number) => new Date(t0.getTime() + m * 60_000);
const op = (id: string, clave: string, accion = 0, proximo = accion) => ({
  id,
  clave,
  accionEn: min(accion),
  proximoIntento: min(proximo),
  intentos: 0,
});

describe('serialización para AsyncStorage', () => {
  it('conserva las fechas en cualquier nivel y el resto tal cual', () => {
    const valor = {
      fecha: t0,
      lista: [{ en: min(5), n: 1 }],
      nulo: null,
      texto: 'a',
      anidado: { b: true },
    };
    const vuelta = deserializar<typeof valor>(serializar(valor));
    expect(vuelta).toEqual(valor);
    expect(vuelta?.fecha).toBeInstanceOf(Date);
    expect(vuelta?.lista[0]?.en).toBeInstanceOf(Date);
  });

  it('una fecha no válida se guarda como null; un texto roto o vacío no se lee', () => {
    expect(deserializar(serializar({ f: new Date(Number.NaN) }))).toEqual({ f: null });
    expect(deserializar('{roto')).toBeUndefined();
    expect(deserializar(null)).toBeUndefined();
    expect(deserializar('')).toBeUndefined();
  });

  it('un objeto con más claves que la marca no es una fecha', () => {
    expect(deserializar('{"__fecha":"2026-01-01T00:00:00.000Z","otra":1}')).toEqual({
      __fecha: '2026-01-01T00:00:00.000Z',
      otra: 1,
    });
  });
});

describe('cola offline', () => {
  it('claves por objetivo', () => {
    expect(claveRespuesta('partido_p1', 'j1')).toBe('respuesta_convocatoria:partido_p1:j1');
    expect(claveAsistencia('entrenamiento', 'e1')).toBe('asistencia:entrenamiento:e1');
    expect(claveBienestar('e1_j1_pre')).toBe('bienestar:e1_j1_pre');
    expect(claveReporte('s9')).toBe('reporte_salud:s9');
    expect(TIPOS_OPERACION).toHaveLength(4);
  });

  it('una operación nueva sobre el mismo objetivo sustituye a la anterior (idempotencia)', () => {
    let cola = encolar([], op('a', 'k1'));
    cola = encolar(cola, op('b', 'k2'));
    cola = encolar(cola, op('c', 'k1'));
    expect(cola.map((o) => o.id)).toEqual(['b', 'c']);
    expect(quitar(cola, ['b']).map((o) => o.id)).toEqual(['c']);
  });

  it('se envían las que ya tocan, en el orden en que se hicieron', () => {
    const cola = [op('tarde', 'k1', 5), op('futura', 'k2', 1, 30), op('pronto', 'k3', 2)];
    expect(listasParaEnviar(cola, min(10)).map((o) => o.id)).toEqual(['pronto', 'tarde']);
    expect(proximoVencimiento(cola)).toEqual(min(2));
    expect(proximoVencimiento([])).toBeNull();
  });

  it('backoff exponencial de 5 s a 5 minutos', () => {
    expect([1, 2, 3, 4, 7, 20].map((n) => esperaTrasFallo(n) / 1000)).toEqual([
      5, 10, 20, 40, 300, 300,
    ]);
    expect(esperaTrasFallo(0)).toBe(5000);
    const reintento = conReintento({ intentos: 2, proximoIntento: t0 }, t0);
    expect(reintento).toEqual({ intentos: 3, proximoIntento: new Date(t0.getTime() + 20_000) });
  });

  it('la red, la cuota y la sesión se reintentan; lo que rechaza el servidor, no', () => {
    expect(decidirTrasError('network', 50)).toBe('reintentar');
    expect(decidirTrasError('quota', 1)).toBe('reintentar');
    expect(decidirTrasError('unauthenticated', 1)).toBe('reintentar');
    for (const codigo of ['permission-denied', 'not-found', 'conflict', 'invalid-data'] as const) {
      expect(decidirTrasError(codigo, 1)).toBe('rechazar');
    }
    expect(decidirTrasError('unknown', 7)).toBe('reintentar');
    expect(decidirTrasError('unknown', 8)).toBe('rechazar');
  });

  it('last-write-wins: gana la acción si el servidor no tiene nada posterior', () => {
    expect(ganaLaAccion(null, t0)).toBe(true);
    expect(ganaLaAccion(undefined, t0)).toBe(true);
    expect(ganaLaAccion(min(-1), t0)).toBe(true);
    expect(ganaLaAccion(t0, t0)).toBe(true);
    expect(ganaLaAccion(min(1), t0)).toBe(false);
  });
});

describe('qué se guarda en caché', () => {
  const hoy = new Date(2026, 2, 10, 12);
  it('del calendario, los rangos que tocan los ±30 días de hoy', () => {
    expect(rangoEnVentanaCalendario(new Date(2026, 2, 1), new Date(2026, 3, 1), hoy)).toBe(true);
    expect(rangoEnVentanaCalendario(new Date(2026, 3, 1), new Date(2026, 4, 1), hoy)).toBe(true);
    expect(rangoEnVentanaCalendario(new Date(2026, 0, 1), new Date(2026, 1, 1), hoy)).toBe(false);
    expect(rangoEnVentanaCalendario(new Date(2026, 4, 1), new Date(2026, 5, 1), hoy)).toBe(false);
    expect(rangoEnVentanaCalendario(new Date(2026, 1, 1), new Date(2026, 1, 10), hoy, 40)).toBe(
      true,
    );
  });

  it('clave estable de una lista de IDs', () => {
    expect(claveLista(['b', 'a', 'b'])).toBe('a,b');
    expect(claveLista('all')).toBe('*');
    expect(claveLista([])).toBe('');
  });
});
