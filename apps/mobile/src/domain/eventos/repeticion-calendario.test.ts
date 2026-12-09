import { describe, expect, it } from 'vitest';

import type { Entrenamiento, Partido, Temporada } from '../../models';
import {
  cambioReciente,
  claveDia,
  desdeClaveDia,
  equiposDePersona,
  eventosDelDia,
  filtrarEventos,
  filtrarHistorial,
  listaDeEquipo,
  marcasPorDia,
  proximosEventos,
  rangoHistorial,
  rangoVista,
  temporadasHistorial,
} from './calendario';
import {
  claveAgenda,
  coleccionDe,
  desdeEntrenamiento,
  desdePartido,
  esGestionable,
  esPasado,
  estaEnCurso,
  eventosCalendario,
  type EventoCalendario,
} from './evento';
import { diaSemana, MAX_OCURRENCIAS, ocurrencias } from './repeticion';

const audit = {
  creado_en: null,
  creado_por: 'u',
  actualizado_en: null,
  actualizado_por: 'u',
  eliminado_en: null,
  eliminado_por: null,
};

const entreno = (uid: string, inicio: Date, over: Partial<Entrenamiento> = {}): Entrenamiento => ({
  ...audit,
  uid,
  equipo_uid: 'eq-a',
  temporada_uid: 't1',
  fecha_inicio: inicio,
  fecha_fin: new Date(inicio.getTime() + 90 * 60_000),
  lugar: 'Campo 1',
  recurso_uids: ['c1'],
  estado: 'programado',
  ...over,
});

const partido = (uid: string, inicio: Date, over: Partial<Partido> = {}): Partido => ({
  ...audit,
  uid,
  equipo_uid: 'eq-b',
  temporada_uid: 't1',
  rival: 'CD Rival',
  condicion: 'local',
  fecha_inicio: inicio,
  lugar: 'Campo 2',
  recurso_uids: [],
  competicion: 'liga',
  configuracion: { partes: 2, minutos_por_parte: 45 },
  estado: 'programado',
  parte_actual: 0,
  reloj: { segundos_pausados: 0 },
  marcador: { propio: 0, rival: 0 },
  alineacion: [],
  asistencia_validada: false,
  acta_cerrada: false,
  ...over,
});

describe('repetición semanal', () => {
  const primera = { inicio: new Date(2026, 2, 10, 18), fin: new Date(2026, 2, 10, 19, 30) }; // martes

  it('sin repetición: solo la primera', () => {
    expect(ocurrencias(primera, null)).toEqual({ intervalos: [primera], truncado: false });
    expect(ocurrencias(primera, { dias: [], hasta: new Date(2026, 5, 1) }).intervalos).toHaveLength(
      1,
    );
  });

  it('martes y jueves durante dos semanas, con el «hasta» incluido', () => {
    const { intervalos } = ocurrencias(primera, { dias: [1, 3], hasta: new Date(2026, 2, 19, 12) });
    expect(
      intervalos.map((i) => [i.inicio.getDate(), i.inicio.getHours(), i.fin.getMinutes()]),
    ).toEqual([
      [10, 18, 30],
      [12, 18, 30],
      [17, 18, 30],
      [19, 18, 30],
    ]);
  });

  it('la primera se incluye aunque su día no esté marcado', () => {
    const { intervalos } = ocurrencias(primera, { dias: [4], hasta: new Date(2026, 2, 20) });
    expect(intervalos.map((i) => i.inicio.getDate())).toEqual([10, 13, 20]);
  });

  it('conserva la hora local al cambiar la hora oficial (29 de marzo de 2026)', () => {
    const { intervalos } = ocurrencias(primera, { dias: [1], hasta: new Date(2026, 3, 7) });
    expect(intervalos.every((i) => i.inicio.getHours() === 18 && i.fin.getHours() === 19)).toBe(
      true,
    );
    expect(intervalos).toHaveLength(5);
  });

  it(`corta en ${MAX_OCURRENCIAS} ocurrencias`, () => {
    const r = ocurrencias(primera, { dias: [0, 1, 2, 3, 4, 5, 6], hasta: new Date(2027, 0, 1) });
    expect(r.truncado).toBe(true);
    expect(r.intervalos).toHaveLength(MAX_OCURRENCIAS);
  });

  it('día de la semana empezando en lunes', () => {
    expect(diaSemana(new Date(2026, 2, 9))).toBe(0); // lunes
    expect(diaSemana(new Date(2026, 2, 15))).toBe(6); // domingo
  });
});

describe('eventos del calendario', () => {
  const lunes = new Date(2026, 2, 9, 18);

  it('normaliza entrenamientos y partidos (el partido dura partes × min + 30)', () => {
    const e = desdeEntrenamiento(entreno('e1', lunes, { titulo: 'Táctica' }));
    expect(e).toMatchObject({
      tipo: 'entrenamiento',
      titulo: 'Táctica',
      cambio_importante_en: null,
    });
    expect(desdeEntrenamiento(entreno('e2', lunes)).titulo).toBe('');
    const p = desdePartido(partido('p1', lunes));
    expect(p).toMatchObject({ tipo: 'partido', titulo: 'CD Rival', condicion: 'local' });
    expect((p.fin.getTime() - p.inicio.getTime()) / 60_000).toBe(120);
  });

  it('ordena por hora (empate: entrenamiento antes que partido)', () => {
    const lista = eventosCalendario(
      [entreno('e1', lunes), entreno('e0', new Date(2026, 2, 9, 10))],
      [partido('p1', lunes)],
    );
    expect(lista.map((e) => e.uid)).toEqual(['e0', 'e1', 'p1']);
  });

  it('estados: en curso, pasado y gestionable', () => {
    const ahora = new Date(2026, 2, 9, 19);
    expect(estaEnCurso({ estado: 'descanso' })).toBe(true);
    expect(estaEnCurso({ estado: 'programado' })).toBe(false);
    expect(esPasado({ estado: 'programado', fin: ahora }, ahora)).toBe(true);
    expect(esPasado({ estado: 'finalizado', fin: new Date(2030, 0, 1) }, ahora)).toBe(true);
    expect(esPasado({ estado: 'programado', fin: new Date(2030, 0, 1) }, ahora)).toBe(false);
    expect(esGestionable({ estado: 'programado' })).toBe(true);
    expect(esGestionable({ estado: 'cancelado' })).toBe(false);
  });

  it('claves de agenda y colecciones', () => {
    expect(claveAgenda('partido', 'abc')).toBe('partido_abc');
    expect(coleccionDe('partido')).toBe('partidos');
    expect(coleccionDe('entrenamiento')).toBe('entrenamientos');
  });
});

describe('calendario', () => {
  it('claves de día YYYY-MM-DD y su inverso', () => {
    expect(claveDia(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(desdeClaveDia('2026-01-05')).toEqual(new Date(2026, 0, 5));
    expect(desdeClaveDia('2026-02-30')).toBeNull();
    expect(desdeClaveDia('hoy')).toBeNull();
  });

  it('rango de la vista semanal (lunes a lunes) y mensual (semanas completas)', () => {
    expect(rangoVista('semana', new Date(2026, 2, 12))).toEqual({
      inicio: new Date(2026, 2, 9),
      fin: new Date(2026, 2, 16),
    });
    // Marzo de 2026: del lunes 23-feb al lunes 6-abr.
    expect(rangoVista('mes', new Date(2026, 2, 12))).toEqual({
      inicio: new Date(2026, 1, 23),
      fin: new Date(2026, 3, 6),
    });
  });

  const eventos: EventoCalendario[] = eventosCalendario(
    [
      entreno('e1', new Date(2026, 2, 10, 18)),
      entreno('e2', new Date(2026, 2, 10, 23), { estado: 'cancelado' }),
      entreno('e3', new Date(2026, 2, 11, 18), { estado: 'cancelado' }),
    ],
    [partido('p1', new Date(2026, 2, 14, 10))],
  );

  it('eventos de un día (incluye los que cruzan la medianoche)', () => {
    expect(eventosDelDia(eventos, new Date(2026, 2, 10)).map((e) => e.uid)).toEqual(['e1', 'e2']);
    expect(eventosDelDia(eventos, new Date(2026, 2, 11)).map((e) => e.uid)).toEqual(['e2', 'e3']);
  });

  it('marcas por día con el recuento por tipo', () => {
    expect(marcasPorDia(eventos)).toEqual({
      '2026-03-10': { entrenamientos: 2, partidos: 0, soloCancelados: false },
      '2026-03-11': { entrenamientos: 1, partidos: 0, soloCancelados: true },
      '2026-03-14': { entrenamientos: 0, partidos: 1, soloCancelados: false },
    });
  });

  it('filtra por equipo, categoría y tipo', () => {
    const equipos = [
      { uid: 'eq-a', categoria_uid: 'alevin' },
      { uid: 'eq-b', categoria_uid: 'infantil' },
    ];
    const uids = (f: Parameters<typeof filtrarEventos>[1]) =>
      filtrarEventos(eventos, f, equipos).map((e) => e.uid);
    expect(uids({ equipo_uid: 'eq-b', categoria_uid: null, tipo: null })).toEqual(['p1']);
    expect(uids({ equipo_uid: null, categoria_uid: 'alevin', tipo: null })).toEqual([
      'e1',
      'e2',
      'e3',
    ]);
    expect(uids({ equipo_uid: null, categoria_uid: null, tipo: 'partido' })).toEqual(['p1']);
  });

  it('lista del equipo con «Ocultar pasados» y próximos eventos', () => {
    const ahora = new Date(2026, 2, 11, 12);
    expect(
      listaDeEquipo(eventos, {
        equipoUid: 'eq-a',
        tipo: 'entrenamiento',
        ocultarPasados: true,
        ahora,
      }).map((e) => e.uid),
    ).toEqual(['e3']);
    expect(
      listaDeEquipo(eventos, {
        equipoUid: 'eq-a',
        tipo: 'entrenamiento',
        ocultarPasados: false,
        ahora,
      }),
    ).toHaveLength(3);
    expect(proximosEventos(eventos, ahora, 5).map((e) => e.uid)).toEqual(['p1']);
  });

  it('cambio de última hora reciente durante 48 h', () => {
    const ahora = new Date(2026, 2, 12, 12);
    expect(cambioReciente({ cambio_importante_en: new Date(2026, 2, 11, 12) }, ahora)).toBe(true);
    expect(cambioReciente({ cambio_importante_en: new Date(2026, 2, 10, 12) }, ahora)).toBe(false);
    expect(cambioReciente({ cambio_importante_en: null }, ahora)).toBe(false);
  });
});

describe('historial (RF-013)', () => {
  const temporada = (uid: string, anio: number, over: Partial<Temporada> = {}): Temporada => ({
    ...audit,
    uid,
    nombre: `${anio}/${(anio + 1) % 100}`,
    slug: uid,
    fecha_inicio: new Date(anio, 7, 1),
    fecha_fin: new Date(anio + 1, 5, 30),
    estado: 'cerrada',
    es_activa: false,
    ...over,
  });
  const temporadas = [
    temporada('2022-23', 2022),
    temporada('2025-26', 2025, { es_activa: true, estado: 'abierta' }),
    temporada('2023-24', 2023),
    temporada('2024-25', 2024),
    temporada('2026-27', 2026, { estado: 'abierta' }),
  ];

  it('la activa y las 2 anteriores (nunca las futuras ni más antiguas)', () => {
    expect(temporadasHistorial(temporadas).map((t) => t.uid)).toEqual([
      '2025-26',
      '2024-25',
      '2023-24',
    ]);
    // Sin activa: las 3 más recientes.
    expect(
      temporadasHistorial(temporadas.map((t) => ({ ...t, es_activa: false }))).map((t) => t.uid),
    ).toEqual(['2026-27', '2025-26', '2024-25']);
    expect(temporadasHistorial([temporada('x', 2020, { eliminado_en: new Date() })])).toEqual([]);
  });

  it('rango efectivo recortado a las temporadas y a ahora', () => {
    const hist = temporadasHistorial(temporadas);
    const ahora = new Date(2026, 1, 15, 12);
    expect(rangoHistorial(hist, { temporada_uid: null, desde: null, hasta: null }, ahora)).toEqual({
      inicio: new Date(2023, 7, 1),
      fin: ahora,
    });
    expect(
      rangoHistorial(
        hist,
        { temporada_uid: '2024-25', desde: new Date(2025, 0, 10), hasta: null },
        ahora,
      ),
    ).toEqual({ inicio: new Date(2025, 0, 10), fin: new Date(2025, 6, 1) });
    expect(
      rangoHistorial(
        hist,
        { temporada_uid: null, desde: null, hasta: new Date(2024, 0, 31) },
        ahora,
      ),
    ).toEqual({ inicio: new Date(2023, 7, 1), fin: new Date(2024, 1, 1) });
    expect(
      rangoHistorial(hist, { temporada_uid: '2022-23', desde: null, hasta: null }, ahora),
    ).toBeNull();
    expect(
      rangoHistorial(
        hist,
        { temporada_uid: null, desde: new Date(2027, 0, 1), hasta: null },
        ahora,
      ),
    ).toBeNull();
  });

  it('solo eventos pasados, más recientes primero, con filtros', () => {
    const ahora = new Date(2026, 2, 12);
    const lista = eventosCalendario(
      [
        entreno('e1', new Date(2026, 2, 1, 18)),
        entreno('e2', new Date(2026, 2, 5, 18), { temporada_uid: 't0' }),
        entreno('futuro', new Date(2026, 2, 20, 18)),
      ],
      [partido('p1', new Date(2026, 2, 7, 10))],
    );
    expect(
      filtrarHistorial(lista, { temporada_uid: null, equipo_uid: null, tipo: null }, ahora).map(
        (e) => e.uid,
      ),
    ).toEqual(['p1', 'e2', 'e1']);
    expect(
      filtrarHistorial(
        lista,
        { temporada_uid: 't1', equipo_uid: 'eq-a', tipo: 'entrenamiento' },
        ahora,
      ).map((e) => e.uid),
    ).toEqual(['e1']);
  });

  it('equipos del rol activo en temporadas anteriores (staff, jugador o tutelado)', () => {
    const equipos = [
      {
        uid: 'a',
        entrenador_principal_uid: 'p-coach',
        entrenadores_uids: [],
        ayudantes_uids: [],
        jugadores_uids: [],
      },
      { uid: 'b', entrenadores_uids: [], ayudantes_uids: ['p-coach'], jugadores_uids: ['p-j1'] },
      { uid: 'c', entrenadores_uids: ['p-coach'], ayudantes_uids: [], jugadores_uids: ['p-j2'] },
    ];
    expect(equiposDePersona(equipos, 'entrenador', 'p-coach')).toEqual(['a', 'c']);
    expect(equiposDePersona(equipos, 'ayudante', 'p-coach')).toEqual(['b']);
    expect(equiposDePersona(equipos, 'jugador', 'p-j2')).toEqual(['c']);
    expect(equiposDePersona(equipos, 'familiar', 'p-fam', ['p-j1', 'p-j2'])).toEqual(['b', 'c']);
    expect(equiposDePersona(equipos, 'familiar', 'p-fam')).toEqual([]);
    expect(equiposDePersona(equipos, 'coordinador', 'p-x')).toEqual(['a', 'b', 'c']);
  });
});
