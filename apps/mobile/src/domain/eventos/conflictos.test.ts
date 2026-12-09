import { describe, expect, it } from 'vitest';

import { intervaloPartido } from '../intervalos';
import {
  agruparConflictos,
  desdeAgenda,
  detectarConflictos,
  detectarConflictosSerie,
  franjaConsulta,
  lesionadosActivos,
  type ContextoConflictos,
  type EventoConflictos,
} from './conflictos';

const h = (hora: number, min = 0, dia = 12) => new Date(2026, 2, dia, hora, min);

function evento(over: Partial<EventoConflictos> & { uid: string | null }): EventoConflictos {
  return {
    tipo: 'entrenamiento',
    equipo_uid: 'eq-a',
    inicio: h(18),
    fin: h(19, 30),
    recurso_uids: [],
    ...over,
  };
}

const contexto: ContextoConflictos = {
  equipos: [
    {
      uid: 'eq-a',
      entrenador_principal_uid: 'coach-1',
      entrenadores_uids: ['coach-1'],
      ayudantes_uids: ['ayud-1'],
      jugadores_uids: ['j1', 'j2'],
    },
    {
      uid: 'eq-b',
      entrenadores_uids: ['coach-2', 'coach-1'],
      ayudantes_uids: [],
      jugadores_uids: ['j3'],
    },
    {
      uid: 'eq-c',
      entrenadores_uids: ['coach-3'],
      ayudantes_uids: ['ayud-1'],
      jugadores_uids: ['j4'],
    },
  ],
};

describe('detectarConflictos (§9.4)', () => {
  it('sin eventos solapados no hay conflictos', () => {
    expect(detectarConflictos(evento({ uid: null }), [], contexto)).toEqual([]);
  });

  describe('recurso', () => {
    it('mismo recurso en franjas solapadas', () => {
      const nuevo = evento({ uid: null, recurso_uids: ['campo-1', 'vest-1'] });
      const otro = evento({
        uid: 'e2',
        equipo_uid: 'eq-c',
        inicio: h(19),
        fin: h(20),
        recurso_uids: ['campo-1'],
      });
      expect(detectarConflictos(nuevo, [otro], contexto)).toEqual([
        expect.objectContaining({ tipo: 'recurso', recurso_uid: 'campo-1' }),
        // ayud-1 es staff de eq-a y eq-c
        expect.objectContaining({ tipo: 'staff', persona_uid: 'ayud-1' }),
      ]);
    });

    it('recursos distintos no chocan', () => {
      const nuevo = evento({ uid: null, equipo_uid: 'eq-b', recurso_uids: ['campo-1'] });
      const otro = evento({ uid: 'e2', equipo_uid: 'eq-c', recurso_uids: ['campo-2'] });
      expect(detectarConflictos(nuevo, [otro], contexto)).toEqual([]);
    });

    it('un recurso repetido en el evento cuenta una vez', () => {
      const nuevo = evento({ uid: null, equipo_uid: 'eq-b', recurso_uids: ['c1', 'c1'] });
      const otro = evento({ uid: 'e2', equipo_uid: 'eq-c', recurso_uids: ['c1'] });
      expect(detectarConflictos(nuevo, [otro], contexto)).toHaveLength(1);
    });
  });

  describe('intervalos límite [inicio, fin)', () => {
    const base = evento({ uid: 'e1', equipo_uid: 'eq-b', recurso_uids: ['c1'] });
    const con = (inicio: Date, fin: Date) =>
      detectarConflictos(
        base,
        [evento({ uid: 'e2', equipo_uid: 'eq-c', inicio, fin, recurso_uids: ['c1'] })],
        contexto,
      ).length;

    it('el que empieza justo cuando termina otro no se solapa', () => {
      expect(con(h(19, 30), h(21))).toBe(0);
      expect(con(h(16), h(18))).toBe(0);
    });

    it('un minuto de solape ya es conflicto', () => {
      expect(con(h(19, 29), h(21))).toBe(1);
      expect(con(h(16), h(18, 1))).toBe(1);
    });

    it('contenido, que contiene o idéntico', () => {
      expect(con(h(18, 15), h(18, 45))).toBe(1);
      expect(con(h(17), h(20))).toBe(1);
      expect(con(h(18), h(19, 30))).toBe(1);
    });

    it('partido sin hora de fin: partes × minutos + 30', () => {
      // 2 × 25 + 30 = 80 min → de 10:00 a 11:20
      const partido = {
        ...evento({ uid: 'p1', tipo: 'partido', equipo_uid: 'eq-c', recurso_uids: ['c1'] }),
        ...intervaloPartido({
          fecha_inicio: h(10),
          configuracion: { partes: 2, minutos_por_parte: 25 },
        }),
      };
      const entreno = (inicio: Date) =>
        evento({
          uid: null,
          equipo_uid: 'eq-b',
          inicio,
          fin: h(13),
          recurso_uids: ['c1'],
        });
      expect(detectarConflictos(entreno(h(11, 20)), [partido], contexto)).toEqual([]);
      expect(detectarConflictos(entreno(h(11, 19)), [partido], contexto)).toHaveLength(1);
    });
  });

  describe('staff', () => {
    it('mismo entrenador en eventos solapados de distintos equipos', () => {
      const nuevo = evento({ uid: null, equipo_uid: 'eq-a' });
      const otro = evento({ uid: 'e2', equipo_uid: 'eq-b' });
      expect(detectarConflictos(nuevo, [otro], contexto)).toEqual([
        expect.objectContaining({
          tipo: 'staff',
          persona_uid: 'coach-1',
          con: expect.objectContaining({ uid: 'e2', equipo_uid: 'eq-b' }),
        }),
      ]);
    });

    it('el mismo ayudante también cuenta', () => {
      const nuevo = evento({ uid: null, equipo_uid: 'eq-c' });
      const otro = evento({ uid: 'e2', equipo_uid: 'eq-a' });
      expect(detectarConflictos(nuevo, [otro], contexto).map((c) => c.tipo)).toEqual(['staff']);
    });

    it('sin staff común no hay conflicto de staff', () => {
      const nuevo = evento({ uid: null, equipo_uid: 'eq-b' });
      const otro = evento({ uid: 'e2', equipo_uid: 'eq-c' });
      expect(detectarConflictos(nuevo, [otro], contexto)).toEqual([]);
    });

    it('dos eventos del mismo equipo no generan conflicto de staff (sí de jugadores)', () => {
      const nuevo = evento({ uid: null, equipo_uid: 'eq-a' });
      const otro = evento({ uid: 'e2', equipo_uid: 'eq-a' });
      expect(detectarConflictos(nuevo, [otro], contexto).map((c) => c.tipo)).toEqual([
        'jugador',
        'jugador',
      ]);
    });
  });

  describe('jugador', () => {
    it('sin convocatoria, los convocados son la plantilla del equipo', () => {
      const nuevo = evento({ uid: null, equipo_uid: 'eq-a' });
      const otro = evento({ uid: 'e2', equipo_uid: 'eq-a', inicio: h(19), fin: h(21) });
      expect(
        detectarConflictos(nuevo, [otro], contexto).map((c) =>
          c.tipo === 'jugador' ? c.jugador_uid : c.tipo,
        ),
      ).toEqual(['j1', 'j2']);
    });

    it('convocados explícitos: jugador externo convocado a dos eventos', () => {
      const nuevo = evento({
        uid: null,
        tipo: 'partido',
        equipo_uid: 'eq-b',
        jugadores_uids: ['j3', 'j1'],
      });
      const otro = evento({ uid: 'e2', equipo_uid: 'eq-a', jugadores_uids: ['j1'] });
      expect(detectarConflictos(nuevo, [otro], contexto)).toEqual([
        // coach-1 está en eq-a y eq-b
        expect.objectContaining({ tipo: 'staff', persona_uid: 'coach-1' }),
        expect.objectContaining({ tipo: 'jugador', jugador_uid: 'j1' }),
      ]);
    });

    it('jugadores de equipos distintos no chocan', () => {
      const nuevo = evento({ uid: null, equipo_uid: 'eq-b' });
      const otro = evento({ uid: 'e2', equipo_uid: 'eq-c' });
      expect(detectarConflictos(nuevo, [otro], contexto)).toEqual([]);
    });
  });

  describe('lesión y sanción en la convocatoria de un partido', () => {
    const ctx: ContextoConflictos = {
      ...contexto,
      salud: [
        { jugador_uid: 'j1', tipo: 'lesion', estado: 'activa', eliminado_en: null },
        { jugador_uid: 'j2', tipo: 'lesion', estado: 'alta', eliminado_en: null },
        { jugador_uid: 'j2', tipo: 'molestia', estado: 'activa', eliminado_en: null },
        { jugador_uid: 'j3', tipo: 'lesion', estado: 'en_recuperacion', eliminado_en: null },
      ],
      sanciones: [
        { jugador_uid: 'j2', equipo_uid: 'eq-a', partidos_restantes: 1, eliminado_en: null },
        { jugador_uid: 'j2', equipo_uid: 'eq-a', partidos_restantes: 2, eliminado_en: null },
        { jugador_uid: 'j1', equipo_uid: 'eq-b', partidos_restantes: 3, eliminado_en: null },
        { jugador_uid: 'j1', equipo_uid: 'eq-a', partidos_restantes: 0, eliminado_en: null },
      ],
    };

    it('avisa de lesionados y sancionados convocados', () => {
      const partido = evento({
        uid: null,
        tipo: 'partido',
        equipo_uid: 'eq-a',
        jugadores_uids: ['j1', 'j2'],
      });
      expect(detectarConflictos(partido, [], ctx)).toEqual([
        { tipo: 'lesion', jugador_uid: 'j1' },
        { tipo: 'sancion', jugador_uid: 'j2', partidos_restantes: 3 },
      ]);
    });

    it('no aplica a entrenamientos ni a partidos sin convocatoria', () => {
      expect(
        detectarConflictos(evento({ uid: null, jugadores_uids: ['j1', 'j2'] }), [], ctx),
      ).toEqual([]);
      expect(
        detectarConflictos(evento({ uid: null, tipo: 'partido', equipo_uid: 'eq-a' }), [], ctx),
      ).toEqual([]);
    });

    it('los lesionados de otros equipos (su resumen de disponibilidad) también avisan (BL-14)', () => {
      const partido = evento({
        uid: null,
        tipo: 'partido',
        equipo_uid: 'eq-a',
        jugadores_uids: ['j1', 'j9'],
      });
      expect(detectarConflictos(partido, [], { ...ctx, lesionados: ['j9'] })).toContainEqual({
        tipo: 'lesion',
        jugador_uid: 'j9',
      });
      expect([...lesionadosActivos(ctx.salud, new Set(['j9', 'j1']))].sort()).toEqual([
        'j1',
        'j3',
        'j9',
      ]);
    });

    it('lesión activa = tipo lesión sin alta y no eliminada', () => {
      expect([...lesionadosActivos(ctx.salud)].sort()).toEqual(['j1', 'j3']);
      expect(lesionadosActivos()).toEqual(new Set());
      expect(
        lesionadosActivos([
          { jugador_uid: 'x', tipo: 'lesion', estado: 'activa', eliminado_en: new Date() },
        ]),
      ).toEqual(new Set());
    });
  });

  it('ignora los eventos cancelados y el propio evento al editarlo', () => {
    const base = evento({ uid: 'e1', equipo_uid: 'eq-b', recurso_uids: ['c1'] });
    const cancelado = evento({
      uid: 'e2',
      equipo_uid: 'eq-c',
      recurso_uids: ['c1'],
      cancelado: true,
    });
    const elMismo = evento({ uid: 'e1', equipo_uid: 'eq-b', recurso_uids: ['c1'] });
    // Mismo uid pero otro tipo: sí es otro evento.
    const otroTipo = evento({
      uid: 'e1',
      tipo: 'partido',
      equipo_uid: 'eq-c',
      recurso_uids: ['c1'],
    });
    expect(detectarConflictos(base, [cancelado, elMismo, otroTipo], contexto)).toEqual([
      expect.objectContaining({
        tipo: 'recurso',
        con: expect.objectContaining({ tipo: 'partido' }),
      }),
    ]);
    expect(detectarConflictos({ ...base, cancelado: true }, [otroTipo], contexto)).toEqual([]);
  });

  it('equipo desconocido: sin staff ni plantilla', () => {
    const nuevo = evento({ uid: null, equipo_uid: 'eq-x', recurso_uids: ['c1'] });
    const otro = evento({ uid: 'e2', equipo_uid: 'eq-y', recurso_uids: ['c1'] });
    expect(detectarConflictos(nuevo, [otro], contexto).map((c) => c.tipo)).toEqual(['recurso']);
  });

  it('ordena por tipo y, dentro de cada tipo, por hora del otro evento', () => {
    const nuevo = evento({
      uid: null,
      equipo_uid: 'eq-a',
      inicio: h(17),
      fin: h(21),
      recurso_uids: ['c1'],
    });
    const tarde = evento({
      uid: 'e3',
      equipo_uid: 'eq-c',
      inicio: h(20),
      fin: h(21),
      recurso_uids: ['c1'],
    });
    const pronto = evento({
      uid: 'e2',
      equipo_uid: 'eq-c',
      inicio: h(17),
      fin: h(18),
      recurso_uids: ['c1'],
    });
    const lista = detectarConflictos(nuevo, [tarde, pronto], contexto);
    expect(lista.map((c) => `${c.tipo}:${'con' in c ? c.con.uid : ''}`)).toEqual([
      'recurso:e2',
      'recurso:e3',
      'staff:e2',
      'staff:e3',
    ]);
  });
});

describe('agruparConflictos', () => {
  it('una fila por evento con recursos, staff y jugadores; lesiones y sanciones aparte', () => {
    const nuevo = evento({
      uid: null,
      tipo: 'partido',
      equipo_uid: 'eq-a',
      recurso_uids: ['c1'],
      jugadores_uids: ['j1', 'j2'],
    });
    const otro = evento({
      uid: 'e2',
      equipo_uid: 'eq-b',
      recurso_uids: ['c1'],
      jugadores_uids: ['j2'],
    });
    const conflictos = detectarConflictos(nuevo, [otro], {
      ...contexto,
      salud: [{ jugador_uid: 'j1', tipo: 'lesion', estado: 'activa', eliminado_en: null }],
      sanciones: [
        { jugador_uid: 'j2', equipo_uid: 'eq-a', partidos_restantes: 1, eliminado_en: null },
      ],
    });
    expect(agruparConflictos(conflictos)).toEqual({
      grupos: [
        {
          con: expect.objectContaining({ uid: 'e2' }),
          recursos: ['c1'],
          staff: ['coach-1'],
          jugadores: ['j2'],
        },
      ],
      lesionados: ['j1'],
      sancionados: [{ jugador_uid: 'j2', partidos_restantes: 1 }],
      total: 5,
    });
  });

  it('ordena los grupos por hora', () => {
    const nuevo = evento({
      uid: null,
      equipo_uid: 'eq-b',
      inicio: h(8),
      fin: h(22),
      recurso_uids: ['c1'],
    });
    const conflictos = detectarConflictos(
      nuevo,
      [
        evento({
          uid: 'tarde',
          equipo_uid: 'eq-c',
          inicio: h(20),
          fin: h(21),
          recurso_uids: ['c1'],
        }),
        evento({
          uid: 'pronto',
          equipo_uid: 'eq-c',
          inicio: h(9),
          fin: h(10),
          recurso_uids: ['c1'],
        }),
      ],
      contexto,
    );
    expect(agruparConflictos(conflictos).grupos.map((g) => g.con.uid)).toEqual(['pronto', 'tarde']);
  });
});

describe('detectarConflictosSerie', () => {
  it('suma los conflictos de cada ocurrencia', () => {
    const otro = evento({
      uid: 'e2',
      equipo_uid: 'eq-c',
      recurso_uids: ['c1'],
      inicio: h(18, 0, 19),
      fin: h(19, 0, 19),
    });
    const serie = [12, 19, 26].map((dia) =>
      evento({
        uid: null,
        equipo_uid: 'eq-b',
        recurso_uids: ['c1'],
        inicio: h(18, 0, dia),
        fin: h(19, 30, dia),
      }),
    );
    expect(detectarConflictosSerie(serie, [otro], contexto)).toHaveLength(1);
  });
});

describe('agenda y franja de consulta', () => {
  it('convierte la agenda en eventos para detectar conflictos', () => {
    expect(
      desdeAgenda({
        evento_uid: 'e1',
        evento_tipo: 'partido',
        equipo_uid: 'eq-a',
        fecha_inicio: h(10),
        fecha_fin: h(11, 20),
        recurso_uids: ['c1'],
        cancelado: true,
      }),
    ).toEqual({
      uid: 'e1',
      tipo: 'partido',
      equipo_uid: 'eq-a',
      inicio: h(10),
      fin: h(11, 20),
      recurso_uids: ['c1'],
      cancelado: true,
    });
  });

  it('lee un día antes del primer inicio y un día después del último fin', () => {
    expect(franjaConsulta([])).toBeNull();
    expect(
      franjaConsulta([
        { inicio: h(18, 0, 19), fin: h(19, 0, 19) },
        { inicio: h(18, 0, 12), fin: h(19, 0, 12) },
      ]),
    ).toEqual({ inicio: h(18, 0, 11), fin: h(19, 0, 20) });
  });
});
