import { describe, expect, it } from 'vitest';

import type { EntradaAlineacion } from '../../models';
import {
  actasDelPartido,
  ajustarSanciones,
  cambiosEstadisticas,
  jugadoresAfectados,
  jugoSegunFila,
  ordenCierre,
  reproducirSanciones,
  type ActaJugador,
  type SancionGuardada,
} from './correccionActa';
import type { DatosEstadisticas } from './estadisticas';
import { comprobarAnulacion, type IncidenciaPartido } from './incidencias';

/**
 * BL-16 (ADR-0079): anular una incidencia con el acta cerrada recalcula las estadísticas del
 * partido y las sanciones de los afectados, reproduciendo las actas del equipo en orden.
 */
const al = (uid: string, titular: boolean, orden: number): EntradaAlineacion => ({
  jugador_uid: uid,
  numero_camiseta: orden + 1,
  posicion: 'mediocentro',
  es_titular: titular,
  orden,
});
const alineacion = [al('a', true, 0), al('b', true, 1), al('r1', false, 0)];
let n = 0;
const inc = (i: Partial<IncidenciaPartido>): IncidenciaPartido => ({
  uid: `i${++n}`,
  tipo: 'gol',
  equipo: 'propio',
  parte: 1,
  minuto: 10,
  minuto_anadido: 0,
  anulada: false,
  registrado_en: new Date(2026, 2, 14, 10, 0, n),
  ...i,
});

const acta = (partido: string, amarillas = 0, rojas = 0, jugo = true): ActaJugador => ({
  partido_uid: partido,
  amarillas,
  rojas,
  jugo,
});
const cfg = { amarillas_para_sancion: 3, partidos_sancion_roja: 2 };
const CIERRE_P = new Date(2026, 2, 14, 12);
const guardada = (uid: string, partidos: number, extra: Partial<SancionGuardada> = {}) => ({
  uid,
  partidos_restantes: partidos,
  origen_partido_uid: uid.split('_')[0],
  creado_en: new Date(2026, 1, 1),
  eliminado_en: null,
  ...extra,
});

describe('anular sin dejar el partido incoherente', () => {
  it('se anula si nada depende de ella; si no, primero la que depende', () => {
    const cambio = inc({ tipo: 'sustitucion', sale_uid: 'a', entra_uid: 'r1', minuto: 20 });
    const gol = inc({ tipo: 'gol', jugador_uid: 'r1', minuto: 25 });
    const amarilla = inc({ tipo: 'amarilla', jugador_uid: 'b', minuto: 5 });
    const segunda = inc({ tipo: 'segunda_amarilla', jugador_uid: 'b', minuto: 30 });
    const incs = [cambio, gol, amarilla, segunda];
    expect(comprobarAnulacion(gol, alineacion, incs)).toEqual({ ok: true });
    expect(comprobarAnulacion(cambio, alineacion, incs)).toEqual({
      ok: false,
      error: 'incoherente',
      incidenciaUid: gol.uid,
    });
    // La segunda amarilla sin la primera no cuadra; al revés, sí.
    expect(comprobarAnulacion(amarilla, alineacion, incs)).toMatchObject({
      ok: false,
      incidenciaUid: segunda.uid,
    });
    expect(comprobarAnulacion(segunda, alineacion, incs)).toEqual({ ok: true });
    // Anulado el gol, ya se puede anular el cambio.
    const sinGol = incs.map((i) => (i.uid === gol.uid ? { ...i, anulada: true } : i));
    expect(comprobarAnulacion(cambio, alineacion, sinGol)).toEqual({ ok: true });
  });
});

describe('estadísticas del partido', () => {
  const fila = (uid: string, extra: Partial<DatosEstadisticas> = {}): DatosEstadisticas => ({
    jugador_uid: uid,
    convocado: true,
    titular: true,
    minutos: 60,
    goles: 0,
    goles_propia: 0,
    asistencias: 0,
    amarillas: 0,
    rojas: 0,
    ...extra,
  });

  it('solo las filas que cambian y solo sus campos', () => {
    const guardadas = [fila('a', { goles: 2 }), fila('b', { minutos: 20, rojas: 1 }), fila('c')];
    const recalculadas = [fila('a', { goles: 1 }), fila('b', { minutos: 60 }), fila('c')];
    expect(cambiosEstadisticas(guardadas, recalculadas)).toEqual([
      { jugador_uid: 'a', cambios: { goles: 1 } },
      { jugador_uid: 'b', cambios: { minutos: 60, rojas: 0 } },
    ]);
  });

  it('afectados: cambian sus tarjetas o deja de constar que jugó (no un gol)', () => {
    const antes = actasDelPartido(
      'p1',
      [fila('a', { goles: 1 }), fila('b', { amarillas: 1 }), fila('r1', { titular: false })],
      new Set(['a', 'b', 'r1']),
    );
    const despues = actasDelPartido(
      'p1',
      [fila('a'), fila('b'), fila('r1', { titular: false })],
      new Set(['a', 'b']),
    );
    expect(antes.get('r1')).toEqual(acta('p1'));
    expect(despues.get('r1')).toEqual(acta('p1', 0, 0, false));
    expect(jugadoresAfectados(antes, despues)).toEqual(['b', 'r1']);
  });

  it('si jugó otro partido según su fila; el suplente sin minutos, sin saberse', () => {
    expect(jugoSegunFila(null)).toBe(false);
    expect(jugoSegunFila({ titular: true, minutos: 0 })).toBe(true);
    expect(jugoSegunFila({ titular: false, minutos: 12 })).toBe(true);
    expect(jugoSegunFila({ titular: false, minutos: 0 })).toBeNull();
  });

  it('actas en el orden en que se cerraron', () => {
    const p = (uid: string, cerrada: Date | null, dia: number) => ({
      uid,
      acta_cerrada_en: cerrada,
      fecha_inicio: new Date(2026, 2, dia),
    });
    const lista = [
      p('p3', new Date(2026, 2, 20), 3),
      p('p1', new Date(2026, 2, 10), 9),
      p('p2', null, 15),
    ];
    expect(ordenCierre(lista).map((x) => x.uid)).toEqual(['p1', 'p2', 'p3']);
  });
});

describe('sanciones reproducidas (ADR-0052)', () => {
  it('como al cerrar cada acta: descuento a quien no jugó y después las nuevas', () => {
    const s = reproducirSanciones(
      'j',
      [
        acta('p1', 0, 1), // roja directa: 2 partidos
        acta('p2', 1, 0, false), // no juega: 1 (la amarilla es de otra cosa, p. ej. el banquillo)
        acta('p3', 1), // juega: no se descuenta
        acta('p4', 1, 0, false), // 3.ª amarilla: nace la de acumulación; la roja, cumplida
        acta('p5', 0, 0, false), // cumple la de acumulación
      ],
      cfg,
    );
    expect([...s.values()]).toEqual([
      {
        uid: 'p1_j_roja',
        motivo: 'roja',
        origen_partido_uid: 'p1',
        partidos_restantes: 0,
        jugador_uid: 'j',
      },
      {
        uid: 'p4_j_acumulacion_amarillas',
        motivo: 'acumulacion_amarillas',
        origen_partido_uid: 'p4',
        partidos_restantes: 0,
        jugador_uid: 'j',
      },
    ]);
  });

  it('la doble amarilla es 1 partido y sus amarillas no cuentan para el ciclo', () => {
    const s = reproducirSanciones('j', [acta('p1', 2), acta('p2', 2, 1, false)], cfg);
    expect(s.get('p2_j_roja')?.partidos_restantes).toBe(1);
    expect(s.has('p2_j_acumulacion_amarillas')).toBe(false);
  });
});

describe('ajustar las sanciones guardadas', () => {
  const ajustar = (
    antes: ActaJugador[],
    despues: ActaJugador[],
    guardadas: SancionGuardada[],
    partido = 'p2',
  ) =>
    ajustarSanciones({
      jugadorUid: 'j',
      antes,
      despues,
      guardadas,
      config: cfg,
      partido: { uid: partido, acta_cerrada_en: CIERRE_P },
    });

  it('roja anulada: su sanción se anula, aunque ya se haya cumplido', () => {
    expect(
      ajustar(
        [acta('p1'), acta('p2', 0, 1), acta('p3', 0, 0, false)],
        [acta('p1'), acta('p2'), acta('p3', 0, 0, false)],
        [guardada('p2_j_roja', 1)],
      ),
    ).toEqual([{ tipo: 'anular', uid: 'p2_j_roja' }]);
    expect(
      ajustar(
        [acta('p2', 0, 1), acta('p3', 0, 0, false), acta('p4', 0, 0, false)],
        [acta('p2'), acta('p3', 0, 0, false), acta('p4', 0, 0, false)],
        [guardada('p2_j_roja', 0)],
      ),
    ).toEqual([{ tipo: 'anular', uid: 'p2_j_roja' }]);
  });

  it('segunda amarilla anulada: fuera la roja; la amarilla que queda cruza el ciclo', () => {
    // Dos amarillas antes; en p2, doble amarilla. Sin la segunda, la 3.ª amarilla del ciclo.
    // En p3 entró en el último minuto (jugó): la nueva sanción sigue entera.
    expect(
      ajustar(
        [acta('p1', 2), acta('p2', 2, 1), acta('p3')],
        [acta('p1', 2), acta('p2', 1, 0), acta('p3')],
        [guardada('p2_j_roja', 1)],
      ),
    ).toEqual([
      { tipo: 'anular', uid: 'p2_j_roja' },
      {
        tipo: 'crear',
        sancion: {
          uid: 'p2_j_acumulacion_amarillas',
          jugador_uid: 'j',
          motivo: 'acumulacion_amarillas',
          origen_partido_uid: 'p2',
          partidos_restantes: 1,
        },
      },
    ]);
  });

  it('una que nace ya cumplida (no jugó después) no se crea', () => {
    expect(
      ajustar(
        [acta('p1', 2), acta('p2', 2, 1), acta('p3', 0, 0, false)],
        [acta('p1', 2), acta('p2', 1, 0), acta('p3', 0, 0, false)],
        [guardada('p2_j_roja', 0)],
      ),
    ).toEqual([{ tipo: 'anular', uid: 'p2_j_roja' }]);
  });

  it('amarilla anulada: el ciclo se cruza más tarde; si estaba anulada, se restaura', () => {
    // Antes: 3.ª amarilla en p3 (cumplida en p4). Sin la de p1, la 3.ª llega en p5.
    const antes = [
      acta('p1', 1),
      acta('p2', 1),
      acta('p3', 1),
      acta('p4', 0, 0, false),
      acta('p5', 1),
    ];
    const despues = [acta('p1'), ...antes.slice(1)];
    expect(ajustar(antes, despues, [guardada('p3_j_acumulacion_amarillas', 0)], 'p1')).toEqual([
      { tipo: 'anular', uid: 'p3_j_acumulacion_amarillas' },
      {
        tipo: 'crear',
        sancion: expect.objectContaining({
          uid: 'p5_j_acumulacion_amarillas',
          partidos_restantes: 1,
        }),
      },
    ]);
    // La de p5 ya existió y una corrección anterior la anuló: se restaura.
    expect(
      ajustar(
        antes,
        despues,
        [
          guardada('p3_j_acumulacion_amarillas', 0),
          guardada('p5_j_acumulacion_amarillas', 1, { eliminado_en: new Date(2026, 2, 1) }),
        ],
        'p1',
      ),
    ).toEqual([
      { tipo: 'anular', uid: 'p3_j_acumulacion_amarillas' },
      { tipo: 'restaurar', uid: 'p5_j_acumulacion_amarillas', partidos_restantes: 1 },
    ]);
  });

  it('cambio anulado: ya no jugó, se descuenta; respeta lo ajustado a mano', () => {
    // Roja en p1 (2 partidos). En p2 constaba que entró: no se descontó.
    const antes = [acta('p1', 0, 1), acta('p2')];
    const despues = [acta('p1', 0, 1), acta('p2', 0, 0, false)];
    expect(ajustar(antes, despues, [guardada('p1_j_roja', 2)])).toEqual([
      { tipo: 'actualizar', uid: 'p1_j_roja', partidos_restantes: 1 },
    ]);
    // El coordinador la había subido a 3 a mano: queda en 2.
    expect(ajustar(antes, despues, [guardada('p1_j_roja', 3)])).toEqual([
      { tipo: 'actualizar', uid: 'p1_j_roja', partidos_restantes: 2 },
    ]);
    // Ya cumplida a mano: nada.
    expect(ajustar(antes, despues, [guardada('p1_j_roja', 0)])).toEqual([]);
  });

  it('las de a mano: el descuento del partido si se crearon antes del cierre y siguen vigentes', () => {
    const antes = [acta('p1'), acta('p2')];
    const despues = [acta('p1'), acta('p2', 0, 0, false)];
    const manual = (uid: string, partidos: number, creado: Date) =>
      guardada(uid, partidos, { origen_partido_uid: undefined, creado_en: creado });
    expect(
      ajustar(antes, despues, [
        manual('m-antes', 2, new Date(2026, 2, 1)),
        manual('m-despues', 2, new Date(2026, 2, 15)),
        manual('m-cumplida', 0, new Date(2026, 2, 1)),
        guardada('m-anulada', 2, {
          origen_partido_uid: undefined,
          eliminado_en: new Date(2026, 2, 2),
        }),
      ]),
    ).toEqual([{ tipo: 'actualizar', uid: 'm-antes', partidos_restantes: 1 }]);
    // Si sigue constando que jugó, las de a mano no cambian.
    expect(
      ajustar(
        [acta('p1'), acta('p2', 1)],
        [acta('p1'), acta('p2')],
        [manual('m-antes', 2, new Date(2026, 2, 1))],
      ),
    ).toEqual([]);
  });
});
