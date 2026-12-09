import { describe, expect, it } from 'vitest';

import type { EventoCalendario } from '../eventos/evento';
import {
  actualizarFila,
  alternarFila,
  filasCambiadas,
  filasIniciales,
  fijarEstado,
  nadiePresente,
  nuevasLesiones,
  ordenarParaPaseLista,
  resumenAsistencia,
} from './asistencia';
import {
  admiteRespuestas,
  ausentesEventoAnterior,
  cambiosConvocados,
  cierrePorDefecto,
  convocadosDe,
  convocatoriaId,
  estadoVisible,
  eventoAnterior,
  generaIncidencia,
  indicadoresJugadores,
  normalizarRespuesta,
  pocosJugadores,
  propuestaConvocatoria,
  resumenRespuestas,
  tituloConvocatoria,
  validarConvocatoria,
  type ConvocatoriaInput,
} from './convocatoria';

const evento = new Date(2026, 2, 14, 10);
const ahora = new Date(2026, 2, 10, 9);

describe('convocatoria (CU-02)', () => {
  it('ID determinista por evento y cierre por defecto', () => {
    expect(convocatoriaId('partido', 'p1')).toBe('partido_p1');
    expect(cierrePorDefecto(evento, 0)).toEqual(evento);
    expect(cierrePorDefecto(evento, 24)).toEqual(new Date(2026, 2, 13, 10));
    expect(cierrePorDefecto(evento, -5)).toEqual(evento);
  });

  it('admite respuestas solo publicada y antes del cierre; después se ve cerrada', () => {
    const conv = { estado: 'publicada' as const, cierre_respuestas_en: new Date(2026, 2, 13, 10) };
    expect(admiteRespuestas(conv, ahora)).toBe(true);
    expect(admiteRespuestas(conv, new Date(2026, 2, 13, 10))).toBe(false);
    expect(admiteRespuestas({ ...conv, cierre_respuestas_en: null }, ahora)).toBe(true);
    expect(admiteRespuestas({ ...conv, estado: 'borrador' }, ahora)).toBe(false);
    expect(estadoVisible(conv, new Date(2026, 2, 13, 11))).toBe('cerrada');
    expect(estadoVisible(conv, ahora)).toBe('publicada');
    expect(estadoVisible({ ...conv, estado: 'cancelada' }, ahora)).toBe('cancelada');
  });

  it('convocados sin repetir y título guardado', () => {
    expect(
      convocadosDe({ jugadores_uids: ['a', 'b'], jugadores_externos_uids: ['c', 'a'] }),
    ).toEqual(['a', 'b', 'c']);
    expect(tituloConvocatoria({ tipo: 'partido', titulo: 'CD Rival' }, 'Infantil A')).toBe(
      'CD Rival',
    );
    expect(tituloConvocatoria({ tipo: 'entrenamiento', titulo: '' }, 'Infantil A')).toBe(
      'Infantil A',
    );
  });

  const input = (over: Partial<ConvocatoriaInput> = {}): ConvocatoriaInput => ({
    jugadores_uids: ['a'],
    jugadores_externos_uids: [],
    mensaje: '',
    cierre_respuestas_en: new Date(2026, 2, 13, 20),
    ...over,
  });

  it('valida jugadores, mensaje y cierre', () => {
    const p = { fechaEvento: evento, ahora, publicar: true };
    expect(validarConvocatoria(input(), p)).toEqual({});
    expect(validarConvocatoria(input({ jugadores_uids: [] }), p)).toEqual({
      jugadores_uids: 'convocatorias.errores.sinJugadores',
    });
    expect(
      validarConvocatoria(input({ jugadores_uids: [], jugadores_externos_uids: ['x'] }), p),
    ).toEqual({});
    expect(
      validarConvocatoria(
        input({
          jugadores_uids: Array.from({ length: 61 }, (_, i) => `j${i}`),
          jugadores_externos_uids: Array.from({ length: 21 }, (_, i) => `x${i}`),
          mensaje: 'x'.repeat(1001),
          cierre_respuestas_en: new Date(2026, 2, 14, 11),
        }),
        p,
      ),
    ).toEqual({
      jugadores_uids: 'validation.tooLong',
      jugadores_externos_uids: 'validation.tooLong',
      mensaje: 'validation.tooLong',
      cierre_respuestas_en: 'convocatorias.errores.cierreDespues',
    });
    // Un cierre ya pasado solo impide publicar (el borrador se puede guardar).
    const pasado = input({ cierre_respuestas_en: new Date(2026, 2, 9) });
    expect(validarConvocatoria(pasado, p).cierre_respuestas_en).toBe(
      'convocatorias.errores.cierrePasado',
    );
    expect(validarConvocatoria(pasado, { ...p, publicar: false })).toEqual({});
    expect(validarConvocatoria(input({ cierre_respuestas_en: null }), p)).toEqual({});
  });

  it('aviso de pocos jugadores según la modalidad', () => {
    expect(pocosJugadores(10, 'F11')).toBe(11);
    expect(pocosJugadores(11, 'F11')).toBeNull();
    expect(pocosJugadores(6, 'F7')).toBe(7);
    expect(pocosJugadores(4, 'FS')).toBe(5);
    expect(pocosJugadores(1, null)).toBeNull();
  });

  it('cambios de convocados al editar', () => {
    expect(cambiosConvocados(['a', 'b'], ['b', 'c'])).toEqual({ anadidos: ['c'], quitados: ['a'] });
  });
});

describe('respuestas (CU-03)', () => {
  it('resumen: confirmados, rechazados con motivo, pendientes y porcentaje', () => {
    const r = resumenRespuestas(
      ['a', 'b', 'c', 'd'],
      [
        { uid: 'a', estado: 'confirmada' },
        { uid: 'b', estado: 'rechazada', motivo: 'lesion', comentario: 'Tobillo' },
        { uid: 'c', estado: 'pendiente' },
        { uid: 'fuera', estado: 'confirmada' },
      ],
    );
    expect(r).toEqual({
      confirmados: ['a'],
      rechazados: [{ uid: 'b', motivo: 'lesion', comentario: 'Tobillo' }],
      pendientes: ['c', 'd'],
      total: 4,
      respondidos: 2,
      porcentaje: 0.5,
    });
    expect(resumenRespuestas([], []).porcentaje).toBeNull();
  });

  it('confirmar descarta motivo y comentario; rechazar los recorta', () => {
    expect(normalizarRespuesta({ estado: 'confirmada', motivo: 'otro', comentario: 'x' })).toEqual({
      estado: 'confirmada',
    });
    expect(normalizarRespuesta({ estado: 'rechazada', comentario: '  ' })).toEqual({
      estado: 'rechazada',
    });
    expect(
      normalizarRespuesta({
        estado: 'rechazada',
        motivo: 'estudios',
        comentario: ` ${'x'.repeat(600)}`,
      }),
    ).toEqual({ estado: 'rechazada', motivo: 'estudios', comentario: 'x'.repeat(500) });
  });

  it('la incidencia de salud por lesión se crea solo la primera vez (CL-03)', () => {
    const lesion = { estado: 'rechazada' as const, motivo: 'lesion' as const };
    expect(generaIncidencia(null, lesion)).toBe(true);
    expect(generaIncidencia({ estado: 'pendiente' }, lesion)).toBe(true);
    expect(generaIncidencia({ estado: 'rechazada', motivo: 'enfermedad' }, lesion)).toBe(true);
    expect(generaIncidencia({ estado: 'rechazada', motivo: 'lesion' }, lesion)).toBe(false);
    expect(generaIncidencia(null, { estado: 'rechazada', motivo: 'permiso' })).toBe(false);
    expect(generaIncidencia(null, { estado: 'confirmada' })).toBe(false);
  });
});

describe('indicadores por jugador', () => {
  it('lesión activa, sanción del equipo y ausencia en el evento anterior', () => {
    const ind = indicadoresJugadores(['a', 'b', 'c'], {
      equipoUid: 'eq-1',
      salud: [
        { jugador_uid: 'a', tipo: 'lesion', estado: 'activa', eliminado_en: null },
        { jugador_uid: 'b', tipo: 'molestia', estado: 'activa', eliminado_en: null },
      ],
      sanciones: [
        { jugador_uid: 'b', equipo_uid: 'eq-1', partidos_restantes: 2, eliminado_en: null },
        { jugador_uid: 'b', equipo_uid: 'eq-2', partidos_restantes: 5, eliminado_en: null },
        { jugador_uid: 'c', equipo_uid: 'eq-1', partidos_restantes: 0, eliminado_en: null },
      ],
      ausentesAnterior: new Set(['c']),
    });
    expect(ind).toEqual({
      a: { lesion: true, sancion: 0, ausenteAnterior: false },
      b: { lesion: false, sancion: 2, ausenteAnterior: false },
      c: { lesion: false, sancion: 0, ausenteAnterior: true },
    });
  });

  it('un externo lesionado según su resumen de disponibilidad (BL-14)', () => {
    const ind = indicadoresJugadores(['a', 'x'], {
      equipoUid: 'eq-1',
      salud: [],
      sanciones: [],
      ausentesAnterior: new Set(),
      lesionados: new Set(['x']),
    });
    expect(ind.x?.lesion).toBe(true);
    expect(ind.a?.lesion).toBe(false);
  });

  it('propuesta de una convocatoria nueva (BL-13): sin lesionados y, en partidos, sin sancionados', () => {
    const ind = {
      a: { lesion: true, sancion: 0, ausenteAnterior: false },
      b: { lesion: false, sancion: 2, ausenteAnterior: false },
      c: { lesion: false, sancion: 0, ausenteAnterior: true },
      d: { lesion: true, sancion: 1, ausenteAnterior: false },
    };
    const plantilla = ['d', 'c', 'b', 'a', 'e'];
    expect(propuestaConvocatoria(plantilla, ind, 'partido')).toEqual({
      convocados: ['c', 'e'],
      fuera: ['d', 'b', 'a'],
    });
    // La sanción se cumple en partidos: a un entrenamiento se le propone igual.
    expect(propuestaConvocatoria(plantilla, ind, 'entrenamiento')).toEqual({
      convocados: ['c', 'b', 'e'],
      fuera: ['d', 'a'],
    });
    // Sin datos de salud ni sanciones, toda la plantilla.
    expect(propuestaConvocatoria(plantilla, {}, 'partido')).toEqual({
      convocados: plantilla,
      fuera: [],
    });
  });

  const ev = (
    uid: string,
    dia: number,
    over: Partial<EventoCalendario> = {},
  ): EventoCalendario => ({
    uid,
    tipo: 'entrenamiento',
    equipo_uid: 'eq-1',
    temporada_uid: 't',
    inicio: new Date(2026, 2, dia, 18),
    fin: new Date(2026, 2, dia, 19),
    titulo: '',
    lugar: 'Campo',
    estado: 'finalizado',
    recurso_uids: [],
    ...over,
  });

  it('evento anterior del equipo (no cancelado) y quién faltó', () => {
    const eventos = [
      ev('e1', 3),
      ev('e2', 5),
      ev('e3', 7, { estado: 'cancelado' }),
      ev('otro', 6, { equipo_uid: 'eq-2' }),
      ev('e4', 12, { estado: 'programado' }),
    ];
    expect(
      eventoAnterior(eventos, {
        uid: 'e4',
        tipo: 'entrenamiento',
        equipo_uid: 'eq-1',
        inicio: new Date(2026, 2, 12, 18),
      })?.uid,
    ).toBe('e2');
    expect(
      eventoAnterior(eventos, {
        uid: 'e1',
        tipo: 'entrenamiento',
        equipo_uid: 'eq-1',
        inicio: new Date(2026, 2, 3, 18),
      }),
    ).toBeNull();
    expect(
      [
        ...ausentesEventoAnterior(
          [
            { uid: 'a', estado: 'rechazada' },
            { uid: 'b', estado: 'confirmada' },
          ],
          [
            { uid: 'c', estado: 'justificado' },
            { uid: 'b', estado: 'ausente' },
          ],
        ),
      ].sort(),
    ).toEqual(['a', 'c']);
  });
});

describe('pase de lista (CU-04)', () => {
  const respuestas = new Map([
    ['r1', { estado: 'rechazada' as const, motivo: 'lesion' as const }],
    ['c1', { estado: 'confirmada' as const }],
    ['p1', { estado: 'pendiente' as const }],
    ['c2', { estado: 'confirmada' as const }],
  ]);

  it('orden: confirmados, pendientes (también sin respuesta) y los que rechazaron', () => {
    expect(ordenarParaPaseLista(['r1', 'p1', 'c1', 'x', 'c2'], respuestas)).toEqual([
      'c1',
      'c2',
      'p1',
      'x',
      'r1',
    ]);
  });

  it('por defecto presentes salvo los que rechazaron (ausentes con su motivo); lo guardado manda', () => {
    expect(filasIniciales(['r1', 'p1', 'c1'], respuestas, new Map())).toEqual([
      { jugador_uid: 'c1', estado: 'presente' },
      { jugador_uid: 'p1', estado: 'presente' },
      { jugador_uid: 'r1', estado: 'ausente', motivo: 'lesion' },
    ]);
    expect(
      filasIniciales(
        ['c1'],
        respuestas,
        new Map([
          ['c1', { estado: 'justificado' as const, motivo: 'estudios' as const, nota: 'Examen' }],
        ]),
      ),
    ).toEqual([{ jugador_uid: 'c1', estado: 'justificado', motivo: 'estudios', nota: 'Examen' }]);
    expect(
      filasIniciales(['r2'], new Map([['r2', { estado: 'rechazada' as const }]]), new Map()),
    ).toEqual([{ jugador_uid: 'r2', estado: 'ausente' }]);
  });

  it('tocar alterna presente ↔ ausente; fijar estado con motivo (presente sin motivo)', () => {
    const f = { jugador_uid: 'a', estado: 'presente' as const, nota: 'n' };
    expect(alternarFila(f)).toEqual({ jugador_uid: 'a', estado: 'ausente', nota: 'n' });
    expect(alternarFila({ jugador_uid: 'a', estado: 'justificado', motivo: 'permiso' })).toEqual({
      jugador_uid: 'a',
      estado: 'presente',
    });
    expect(fijarEstado(f, 'justificado', 'estudios')).toEqual({
      jugador_uid: 'a',
      estado: 'justificado',
      motivo: 'estudios',
      nota: 'n',
    });
    expect(
      fijarEstado({ jugador_uid: 'a', estado: 'ausente', motivo: 'lesion' }, 'presente', 'lesion'),
    ).toEqual({
      jugador_uid: 'a',
      estado: 'presente',
    });
    expect(
      actualizarFila([f, { jugador_uid: 'b', estado: 'presente' }], 'b', alternarFila)[1],
    ).toEqual({
      jugador_uid: 'b',
      estado: 'ausente',
    });
  });

  const filas = [
    { jugador_uid: 'a', estado: 'presente' as const },
    { jugador_uid: 'b', estado: 'ausente' as const, motivo: 'lesion' as const },
    { jugador_uid: 'c', estado: 'justificado' as const, motivo: 'lesion' as const },
    { jugador_uid: 'd', estado: 'ausente' as const },
  ];

  it('resumen «N presentes, N ausentes (lesión), N justificados» y nadie presente', () => {
    expect(resumenAsistencia(filas)).toEqual({
      presentes: 1,
      ausentes: 2,
      justificados: 1,
      ausentesLesion: 1,
    });
    expect(nadiePresente(filas)).toBe(false);
    expect(nadiePresente(filas.slice(1))).toBe(true);
    expect(nadiePresente([])).toBe(false);
  });

  it('lesiones nuevas a escalar y filas cambiadas respecto a lo guardado', () => {
    const guardadas = new Map([
      ['c', { estado: 'justificado' as const, motivo: 'lesion' as const }],
      ['a', { estado: 'presente' as const }],
    ]);
    expect(nuevasLesiones(filas, guardadas)).toEqual(['b']);
    expect(filasCambiadas(filas, guardadas).map((f) => f.jugador_uid)).toEqual(['b', 'd']);
    expect(
      filasCambiadas([{ jugador_uid: 'a', estado: 'presente', nota: 'x' }], guardadas),
    ).toHaveLength(1);
  });
});
