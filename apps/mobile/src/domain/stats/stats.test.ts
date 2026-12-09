import { describe, expect, it } from 'vitest';

import type { EstadoAsistencia, Salud } from '../../models';
import {
  asistenciaMensual,
  conteoAsistencia,
  eventosConAsistencia,
  eventosEntre,
  extremosRanking,
  mediaAsistencia,
  posicionRanking,
  rankingAsistencia,
  tasaAsistencia,
  tendencia,
  ultimosEventosJugador,
  valorarAsistencia,
  type EventoAsistencia,
} from './asistencia';
import {
  competitivasEquipo,
  competitivasJugador,
  partidosCerrados,
  resultado,
  serieMinutos,
  type StatsJugador,
} from './competitivas';
import {
  asistenciaEquipo,
  formulariosEsperados,
  lesionActivaEn,
  lesionadosEn,
  lesionesActivas,
  ratioCompletado,
  tablaClub,
  totalClub,
} from './equipo';
import { analisisJugador, estadoForma, evolucionRpe, formaGrupo } from './forma';
import { escaparHtml, informeHtml } from './informe';
import { enRango, fechaReferencia, inicioCarga, inicioRango } from './rango';

/**
 * Fase 8 (§8.8, §9.1–9.2): criterios de aceptación — Hooper, ACWR (con crónica 0), riesgo,
 * alertas y ranking — y el resto de cálculos de las pantallas de estadísticas.
 */

const HOY = new Date(2026, 2, 15, 12); // domingo 15/03/2026
const dia = (d: number, h = 18) => new Date(2026, 2, d, h);

function evento(
  uid: string,
  inicio: Date,
  resumen: Record<string, EstadoAsistencia>,
  tipo: EventoAsistencia['tipo'] = 'entrenamiento',
): EventoAsistencia {
  return { uid, tipo, equipo_uid: 'eq1', inicio, titulo: uid, resumen };
}

const pre = (
  jugador: string,
  fecha: Date,
  v: { s?: number; e?: number; f?: number; d?: number } = {},
) => ({
  jugador_uid: jugador,
  fecha,
  calidad_sueno: v.s ?? 8,
  estres: v.e ?? 2,
  fatiga: v.f ?? 3,
  dolor_muscular: v.d ?? 2,
});
const post = (jugador: string, fecha: Date, rpe: number, duracion = 60) => ({
  jugador_uid: jugador,
  fecha,
  rpe,
  duracion_min: duracion,
  evento_uid: `ev-${fecha.getTime()}`,
});

describe('rango (filtro de temporada, trimestre y mes)', () => {
  const temporada = { fecha_inicio: new Date(2025, 6, 1) };

  it('inicio de cada rango', () => {
    expect(inicioRango('mes', HOY, temporada)).toEqual(new Date(2026, 1, 13, 12));
    expect(inicioRango('trimestre', HOY, temporada)).toEqual(new Date(2025, 11, 15, 12));
    expect(inicioRango('temporada', HOY, temporada)).toEqual(temporada.fecha_inicio);
    expect(inicioRango('temporada', HOY, null)).toEqual(new Date(2025, 2, 15, 12));
  });

  it('la carga cubre las ventanas fijas (gráfica de 3 meses, 30 días y 28 días)', () => {
    // Mes: la gráfica empieza el 1 de enero, antes que los 30 días.
    expect(inicioCarga('mes', HOY, temporada)).toEqual(new Date(2026, 0, 1));
    expect(inicioCarga('temporada', HOY, temporada)).toEqual(temporada.fecha_inicio);
    expect(enRango(dia(10), dia(10), dia(11))).toBe(true);
    expect(enRango(dia(12), dia(10), dia(11))).toBe(false);
  });

  it('referencia: hoy dentro de la temporada; si ya terminó, el final de su último día', () => {
    const fin = { fecha_fin: new Date(2026, 5, 30, 12) }; // se guarda a mediodía
    expect(fechaReferencia(HOY, fin)).toEqual({ fecha: HOY, finTemporada: false });
    // El último día por la tarde aún es «hoy»: la temporada no ha terminado.
    const tarde = new Date(2026, 5, 30, 20);
    expect(fechaReferencia(tarde, fin)).toEqual({ fecha: tarde, finTemporada: false });
    expect(fechaReferencia(new Date(2026, 6, 1, 0, 0), fin)).toEqual({
      fecha: new Date(2026, 5, 30, 23, 59, 59, 999),
      finTemporada: true,
    });
    const diciembre = new Date(2026, 11, 3, 10);
    expect(fechaReferencia(diciembre, null)).toEqual({ fecha: diciembre, finTemporada: false });
  });
});

describe('asistencia (§9.1)', () => {
  const eventos = [
    evento('e1', dia(2), { a: 'presente', b: 'presente', c: 'ausente', d: 'presente' }),
    evento('e2', dia(4), { a: 'presente', b: 'justificado', c: 'ausente', d: 'presente' }),
    evento('e3', dia(9), { a: 'presente', b: 'presente', c: 'presente' }),
    evento('p1', dia(7, 10), { a: 'presente', b: 'ausente', d: 'presente' }, 'partido'),
  ];

  it('tasa: los justificados cuentan en el denominador salvo configuración', () => {
    const r = (estado: EstadoAsistencia) => ({ estado });
    expect(tasaAsistencia([r('presente'), r('justificado')])).toBe(0.5);
    expect(tasaAsistencia([r('presente'), r('justificado')], false)).toBe(1);
    expect(tasaAsistencia([])).toBeNull();
    expect(tasaAsistencia([r('justificado')], false)).toBeNull();
  });

  it('valoración del equipo: ≥ 80 % buena · 60–79 % mejorable · < 60 % baja', () => {
    expect(valorarAsistencia(0.8)).toBe('buena');
    expect(valorarAsistencia(0.79)).toBe('mejorable');
    expect(valorarAsistencia(0.6)).toBe('mejorable');
    expect(valorarAsistencia(0.59)).toBe('baja');
  });

  it('conteo del jugador: convocado, presente, ausente, justificado y tasa', () => {
    expect(conteoAsistencia(eventos, 'b')).toEqual({
      convocado: 4,
      presente: 2,
      ausente: 1,
      justificado: 1,
      tasa: 0.5,
    });
    expect(conteoAsistencia(eventos, 'x')).toEqual({
      convocado: 0,
      presente: 0,
      ausente: 0,
      justificado: 0,
      tasa: null,
    });
  });

  it('ranking: de mayor a menor tasa; a igual tasa, más presencias primero', () => {
    const ranking = rankingAsistencia(eventos, ['c', 'b', 'a', 'd', 'sin-datos']);
    // a: 4/4 · d: 3/3 · b: 2/4 · c: 1/3
    expect(ranking.map((f) => f.jugador_uid)).toEqual(['a', 'd', 'b', 'c']);
    expect(ranking[0]).toEqual({ jugador_uid: 'a', tasa: 1, presente: 4, convocado: 4 });
    expect(posicionRanking(ranking, 'a')).toBe(1);
    expect(posicionRanking(ranking, 'd')).toBe(2);
    expect(posicionRanking(ranking, 'c')).toBe(4);
    expect(posicionRanking(ranking, 'sin-datos')).toBeNull();
  });

  it('ranking: empate total → mismo puesto y orden estable por jugador', () => {
    const empate = [evento('e', dia(2), { y: 'presente', x: 'presente', z: 'ausente' })];
    const ranking = rankingAsistencia(empate, ['y', 'x', 'z']);
    expect(ranking.map((f) => f.jugador_uid)).toEqual(['x', 'y', 'z']);
    expect(posicionRanking(ranking, 'x')).toBe(1);
    expect(posicionRanking(ranking, 'y')).toBe(1);
    expect(posicionRanking(ranking, 'z')).toBe(3);
  });

  it('media del equipo = media de las tasas individuales; extremos sin repetir', () => {
    const ranking = rankingAsistencia(eventos, ['a', 'b', 'c', 'd']);
    expect(mediaAsistencia(ranking)).toBeCloseTo((1 + 1 + 0.5 + 1 / 3) / 4);
    expect(mediaAsistencia([])).toBeNull();
    const { mejores, peores } = extremosRanking(ranking, 3);
    expect(mejores.map((f) => f.jugador_uid)).toEqual(['a', 'd', 'b']);
    // Con 4 jugadores, el peor ya no repite a los mejores.
    expect(peores.map((f) => f.jugador_uid)).toEqual(['c']);
    expect(extremosRanking(ranking, 1).peores.map((f) => f.jugador_uid)).toEqual(['c']);
  });

  it('mensual: los 3 últimos meses naturales, del más antiguo al actual', () => {
    const conEnero = [...eventos, evento('ene', new Date(2026, 0, 20), { a: 'ausente' })];
    const meses = asistenciaMensual(conEnero, 'a', HOY);
    expect(meses.map((m) => m.mes)).toEqual([
      new Date(2026, 0, 1),
      new Date(2026, 1, 1),
      new Date(2026, 2, 1),
    ]);
    expect(meses.map((m) => m.tasa)).toEqual([0, null, 1]);
    expect(meses[2]).toMatchObject({ presente: 4, convocado: 4 });
  });

  it('últimos eventos del jugador (el más reciente primero) y filtro por fechas', () => {
    expect(ultimosEventosJugador(eventos, 'd', 2).map((e) => [e.uid, e.estado])).toEqual([
      ['p1', 'presente'],
      ['e2', 'presente'],
    ]);
    expect(eventosEntre(eventos, dia(3), dia(8)).map((e) => e.uid)).toEqual(['e2', 'p1']);
  });

  it('eventos con lista: sin cancelados, eliminados ni eventos sin resumen', () => {
    const base = { equipo_uid: 'eq1', estado: 'finalizado' };
    const lista = eventosConAsistencia(
      [
        { ...base, uid: 'ok', fecha_inicio: dia(3), titulo: 'Técnica', asistencia_resumen: {} },
        { ...base, uid: 'sin', fecha_inicio: dia(2) },
        { ...base, uid: 'canc', fecha_inicio: dia(2), estado: 'cancelado', asistencia_resumen: {} },
        { ...base, uid: 'del', fecha_inicio: dia(2), eliminado_en: dia(2), asistencia_resumen: {} },
      ],
      [{ ...base, uid: 'par', fecha_inicio: dia(1), rival: 'CD Lago', asistencia_resumen: {} }],
    );
    expect(lista.map((e) => [e.uid, e.tipo, e.titulo])).toEqual([
      ['par', 'partido', 'CD Lago'],
      ['ok', 'entrenamiento', 'Técnica'],
    ]);
  });

  it('tendencia: mejora, empeora o igual (con margen y «menos es mejor»)', () => {
    expect(tendencia(0.9, 0.8)).toBe('mejora');
    expect(tendencia(0.7, 0.8)).toBe('empeora');
    expect(tendencia(0.801, 0.8)).toBe('igual');
    expect(tendencia(3, 5, { menosEsMejor: true, margen: 0.1 })).toBe('mejora');
    expect(tendencia(null, 0.8)).toBeNull();
  });
});

describe('competitivas', () => {
  const s = (p: Partial<StatsJugador>): StatsJugador => ({
    jugador_uid: 'a',
    convocado: true,
    titular: false,
    minutos: 0,
    goles: 0,
    asistencias: 0,
    amarillas: 0,
    rojas: 0,
    ...p,
  });
  const partido = (uid: string, d: number, propio: number, rival: number, acta = true) => ({
    uid,
    equipo_uid: 'eq1',
    fecha_inicio: dia(d, 10),
    rival: `Rival ${uid}`,
    marcador: { propio, rival },
    acta_cerrada: acta,
    estado: acta ? ('finalizado' as const) : ('programado' as const),
  });

  it('del jugador: convocado, titular, jugados, minutos, goles y tarjetas', () => {
    expect(
      competitivasJugador([
        s({ titular: true, minutos: 90, goles: 2, amarillas: 1 }),
        s({ minutos: 20, asistencias: 1 }),
        s({}),
        s({ titular: true, minutos: 60, amarillas: 2, rojas: 1 }),
      ]),
    ).toEqual({
      convocado: 4,
      titular: 2,
      jugados: 3,
      minutos: 170,
      goles: 2,
      asistencias: 1,
      amarillas: 3,
      rojas: 1,
    });
  });

  it('del equipo: PJ, G, E, P, GF, GC solo con actas cerradas; TA y TR de las estadísticas', () => {
    const partidos = [
      partido('p1', 1, 2, 1),
      partido('p2', 8, 0, 0),
      partido('p3', 14, 1, 3),
      partido('p4', 21, 5, 0, false),
    ];
    expect(
      competitivasEquipo(partidos, [s({ amarillas: 2, rojas: 1 }), s({ amarillas: 1 })]),
    ).toEqual({ pj: 3, g: 1, e: 1, p: 1, gf: 3, gc: 4, ta: 3, tr: 1 });
    expect(resultado({ propio: 1, rival: 1 })).toBe('empatado');
    expect(partidosCerrados(partidos).map((p) => p.uid)).toEqual(['p1', 'p2', 'p3']);
  });

  it('serie de minutos: últimos N partidos convocado, en orden cronológico', () => {
    const partidos = [partido('p3', 14, 1, 3), partido('p1', 1, 2, 1), partido('p2', 8, 0, 0)];
    const stats = new Map([
      ['p1', s({ minutos: 90 })],
      ['p2', s({ convocado: false })],
      ['p3', s({ minutos: 45 })],
    ]);
    expect(serieMinutos(partidos, stats).map((p) => [p.partido_uid, p.minutos])).toEqual([
      ['p1', 90],
      ['p3', 45],
    ]);
    expect(serieMinutos(partidos, stats, 1).map((p) => p.partido_uid)).toEqual(['p3']);
  });
});

describe('análisis deportivo (§9.2): Hooper, ACWR, riesgo y alertas', () => {
  const base = {
    lesionActiva: false,
    asistencia30d: 0.9,
    formulariosPendientes: 0,
    ahora: HOY,
  };

  it('Hooper con el último pre (y su semáforo)', () => {
    const a = analisisJugador({
      ...base,
      pres: [pre('a', dia(1), { s: 2, e: 8, f: 8, d: 8 }), pre('a', dia(14), { s: 8 })],
      posts: [],
    });
    // (10 − 8) + 2 + 3 + 2 = 9 → bueno
    expect(a.hooper).toBe(9);
    expect(a.semaforo).toBe('bueno');
  });

  it('ACWR con crónica 0 → «Sin datos suficientes» (ratio null), sin riesgo por carga', () => {
    const a = analisisJugador({ ...base, pres: [], posts: [] });
    expect(a.acwr).toEqual({ aguda: 0, cronica: 0, ratio: null });
    expect(a.nivelAcwr).toBeNull();
    expect(a.fueraDeRango).toBe(false);
    expect(a.riesgo).toBe('bajo');
    expect(a.hooper).toBeNull();
    expect(a.cargaMuscular).toBeNull();
    expect(a.alertas).toEqual([]);
  });

  it('ACWR fuera de rango: carga aguda alta → precaución o riesgo alto', () => {
    // Crónica: 4 semanas con una sesión de 300 (= 300/semana); aguda: 2 sesiones = 600 → 2.0.
    const posts = [
      post('a', dia(14), 5),
      post('a', dia(12), 5),
      post('a', dia(5), 5),
      post('a', new Date(2026, 1, 25, 18), 5),
      post('a', new Date(2026, 1, 18, 18), 5),
    ];
    const a = analisisJugador({ ...base, pres: [], posts });
    expect(a.acwr.aguda).toBe(600);
    expect(a.acwr.ratio).toBeCloseTo(600 / (1500 / 4));
    expect(a.nivelAcwr).toBe('alto');
    expect(a.fueraDeRango).toBe(true);
    expect(a.riesgo).toBe('alto');
    expect(a.alertas).toContain('riesgo_lesion');
  });

  it('riesgo = máximo entre ACWR, Hooper y lesión activa', () => {
    const moderado = analisisJugador({
      ...base,
      pres: [pre('a', dia(14), { s: 4, e: 5, f: 5, d: 4 })], // 6+5+5+4 = 20 → moderado
      posts: [],
    });
    expect(moderado.semaforo).toBe('moderado');
    expect(moderado.riesgo).toBe('moderado');
    const lesion = analisisJugador({ ...base, lesionActiva: true, pres: [], posts: [] });
    expect(lesion.riesgo).toBe('alto');
    expect(lesion.alertas).toEqual(['riesgo_lesion']);
  });

  it('alertas: carga baja, Hooper alto, asistencia < 60 % y ≥ 2 formularios pendientes', () => {
    // Crónica de 4 semanas con 2 sesiones/semana y nada en los últimos 7 días → carga baja.
    const posts = [8, 10, 15, 17, 22, 24].map((d) => post('a', new Date(2026, 1, d + 4, 18), 5));
    const a = analisisJugador({
      pres: [pre('a', dia(14), { s: 1, e: 7, f: 7, d: 6 })], // 9+7+7+6 = 29 → alto
      posts,
      lesionActiva: false,
      asistencia30d: 0.5,
      formulariosPendientes: 2,
      ahora: HOY,
    });
    expect(a.acwr.aguda).toBe(0);
    expect(a.nivelAcwr).toBe('baja');
    expect(a.alertas).toEqual([
      'carga_baja',
      'riesgo_lesion',
      'hooper_alto',
      'asistencia_baja',
      'formularios_pendientes',
    ]);
    expect(a.cargaMuscular).toBe(6);
  });

  it('molestias repetidas en la misma zona: alerta en el análisis del jugador (BL-25)', () => {
    const conMolestia = (d: number) => ({
      ...pre('a', dia(d)),
      molestias: [{ zona: 'isquiotibiales_der', intensidad: 4 }],
    });
    const a = analisisJugador({
      ...base,
      pres: [conMolestia(5), conMolestia(9), conMolestia(13)],
      posts: [],
    });
    expect(a.alertas).toContain('molestias_repetidas');
    // Los futuros no cuentan.
    const b = analisisJugador({
      ...base,
      pres: [conMolestia(5), conMolestia(9), conMolestia(20)],
      posts: [],
    });
    expect(b.alertas).not.toContain('molestias_repetidas');
  });

  it('sin asistencia registrada en 30 días no hay alerta de asistencia', () => {
    const a = analisisJugador({ ...base, asistencia30d: null, pres: [], posts: [] });
    expect(a.alertas).not.toContain('asistencia_baja');
  });

  it('los registros futuros no cuentan para el Hooper', () => {
    const a = analisisJugador({
      ...base,
      pres: [pre('a', dia(14)), pre('a', dia(20), { s: 0, e: 10, f: 10, d: 10 })],
      posts: [],
    });
    expect(a.hooper).toBe(9);
  });
});

describe('estado de forma y evolución del RPE', () => {
  it('estado de forma: últimos 5 registros pre (sueño, fatiga) y post (RPE)', () => {
    const pres = [1, 2, 3, 4, 5, 6].map((d) => pre('a', dia(d), { s: d, f: 10 - d }));
    const posts = [1, 2, 3].map((d) => post('a', dia(d), d * 2));
    expect(estadoForma(pres, posts)).toEqual({
      registros: 8,
      calidad_sueno: 4, // 2..6
      fatiga: 6,
      rpe: 4,
    });
    expect(estadoForma([], [])).toEqual({
      registros: 0,
      calidad_sueno: null,
      fatiga: null,
      rpe: null,
    });
  });

  it('evolución del RPE: últimas 10 sesiones en orden cronológico', () => {
    const posts = Array.from({ length: 12 }, (_, i) => post('a', dia(i + 1), i % 10));
    const serie = evolucionRpe(posts);
    expect(serie).toHaveLength(10);
    expect(serie[0]?.fecha).toEqual(dia(3));
    expect(serie[9]?.fecha).toEqual(dia(12));
  });

  it('forma del grupo: media de las individuales y reparto del riesgo', () => {
    const g = formaGrupo({
      jugadores: ['a', 'b', 'c', 'd'],
      pres: [pre('a', dia(14), { s: 8, f: 2 }), pre('b', dia(14), { s: 6, f: 6, e: 6, d: 6 })],
      // Una sesión por semana durante 4 semanas: ACWR 1 (óptimo).
      posts: [dia(14), dia(7), new Date(2026, 1, 28, 18), new Date(2026, 1, 21, 18)].map((f) =>
        post('a', f, 6),
      ),
      lesionados: new Set(['c']),
      ahora: HOY,
    });
    expect(g.jugadores).toBe(3);
    expect(g.calidad_sueno).toBe(7);
    expect(g.fatiga).toBe(4);
    expect(g.rpe).toBe(6);
    // a: Hooper 8 y ACWR 1 → bajo · b: 4+6+6+6 = 22 → alto · c: lesión → alto
    expect(g.riesgo).toEqual({ bajo: 1, moderado: 0, alto: 2 });
  });
});

describe('equipo y club', () => {
  const eventos = [
    evento('e1', dia(2), { a: 'presente', b: 'presente' }),
    evento('e2', dia(4), { a: 'presente', b: 'ausente' }),
    evento('p1', dia(7, 10), { a: 'presente', b: 'presente' }, 'partido'),
  ];

  it('asistencia del equipo con su valoración y extremos', () => {
    const r = asistenciaEquipo(eventos, ['a', 'b']);
    expect(r.entrenamientos).toBe(2);
    expect(r.media).toBeCloseTo((1 + 2 / 3) / 2);
    expect(r.valoracion).toBe('buena');
    expect(r.mejores.map((f) => f.jugador_uid)).toEqual(['a', 'b']);
    expect(r.peores).toEqual([]);
    expect(asistenciaEquipo([], ['a'])).toMatchObject({ media: null, valoracion: null });
  });

  it('formularios esperados (pre y post de cada presente) y porcentaje completado', () => {
    // e1 (a, b), e2 (a), p1 (a, b) → 5 presentes × 2 = 10.
    expect(formulariosEsperados(eventos)).toBe(10);
    expect(ratioCompletado(10, 2)).toBe(0.2);
    expect(ratioCompletado(10, 14)).toBe(1);
    expect(ratioCompletado(0, 3)).toBeNull();
  });

  it('lesiones activas del equipo (sin altas, molestias ni eliminadas)', () => {
    const s = (
      equipo_uid: string,
      tipo: Salud['tipo'],
      estado: Salud['estado'],
      eliminado_en: Date | null = null,
    ) => ({
      jugador_uid: 'j',
      equipo_uid,
      tipo,
      estado,
      fecha_inicio: dia(1),
      fecha_alta: estado === 'alta' ? dia(5) : null,
      eliminado_en,
    });
    const salud = [
      s('eq1', 'lesion', 'activa'),
      s('eq1', 'lesion', 'en_recuperacion'),
      s('eq1', 'lesion', 'alta'),
      s('eq1', 'molestia', 'activa'),
      s('eq1', 'lesion', 'activa', dia(1)),
      s('eq2', 'lesion', 'activa'),
    ];
    expect(lesionesActivas(salud, 'eq1', dia(10))).toBe(2);
  });

  it('lesiones abiertas en una fecha: las de entonces, aunque hoy tengan el alta (BL-19)', () => {
    const lesion = (
      jugador_uid: string,
      fecha_inicio: Date,
      fecha_alta: Date | null,
    ): Parameters<typeof lesionActivaEn>[0] => ({
      jugador_uid,
      equipo_uid: 'eq1',
      tipo: 'lesion',
      estado: fecha_alta ? 'alta' : 'activa',
      fecha_inicio,
      fecha_alta,
      eliminado_en: null,
    });
    // Final de la temporada: 30 de junio a las 23:59.
    const fin = new Date(2026, 5, 30, 23, 59, 59, 999);
    const salud = [
      lesion('alta-despues', new Date(2026, 5, 20), new Date(2026, 6, 1, 9)),
      lesion('alta-ese-dia', new Date(2026, 5, 20), new Date(2026, 5, 30, 18)),
      lesion('sin-alta', new Date(2026, 4, 2), null),
      lesion('despues', new Date(2026, 6, 3), null),
    ];
    expect([...lesionadosEn(salud, fin)].sort()).toEqual(['alta-despues', 'sin-alta']);
    // Hoy, solo las que no tienen el alta; una de hoy cuenta aunque se registrara más tarde.
    const hoy = new Date(2026, 6, 3, 9);
    expect([...lesionadosEn(salud, hoy)].sort()).toEqual(['despues', 'sin-alta']);
    expect(lesionActivaEn({ ...lesion('x', dia(1), null), estado: 'alta' }, dia(2))).toBe(false);
    expect(lesionesActivas(salud, 'eq1', fin)).toBe(2);
  });

  it('tabla del club por categoría y equipo, con totales', () => {
    const filas = tablaClub({
      equipos: [
        { uid: 'eq2', nombre: 'Cadete A', categoria_uid: 'cad', jugadores_uids: ['x'] },
        { uid: 'eq1', nombre: 'Infantil B', categoria_uid: 'inf', jugadores_uids: ['a', 'b'] },
        { uid: 'eq3', nombre: 'Infantil A', categoria_uid: 'inf', jugadores_uids: [] },
      ],
      categorias: [
        { uid: 'cad', nombre: 'Cadete', orden: 3 },
        { uid: 'inf', nombre: 'Infantil', orden: 2 },
      ],
      eventos,
      partidos: [
        {
          uid: 'p1',
          equipo_uid: 'eq1',
          fecha_inicio: dia(7, 10),
          rival: 'R',
          marcador: { propio: 3, rival: 1 },
          acta_cerrada: true,
          estado: 'finalizado',
        },
      ],
      salud: [
        {
          jugador_uid: 'a',
          equipo_uid: 'eq1',
          tipo: 'lesion',
          estado: 'activa',
          fecha_inicio: dia(2),
          eliminado_en: null,
        },
      ],
      bienestarEnviados: new Map([['eq1', 1]]),
      fecha: dia(10),
    });
    expect(filas.map((f) => [f.categoria, f.nombre])).toEqual([
      ['Infantil', 'Infantil A'],
      ['Infantil', 'Infantil B'],
      ['Cadete', 'Cadete A'],
    ]);
    expect(filas[1]).toMatchObject({
      equipo_uid: 'eq1',
      valoracion: 'buena',
      pj: 1,
      g: 1,
      lesionesActivas: 1,
      bienestar: 0.1,
    });
    expect(filas[0]).toMatchObject({ asistencia: null, valoracion: null, pj: 0, bienestar: null });
    const total = totalClub(filas);
    expect(total.pj).toBe(1);
    expect(total.asistencia).toBeCloseTo(filas[1]?.asistencia ?? 0);
    expect(total.lesionesActivas).toBe(1);
    expect(totalClub([])).toMatchObject({ asistencia: null, valoracion: null, bienestar: null });
  });
});

describe('informe PDF', () => {
  it('compone las secciones con datos y escapa el HTML', () => {
    const html = informeHtml({
      titulo: 'Ana <López>',
      subtitulo: 'Temporada',
      secciones: [
        { titulo: 'Asistencia', filas: [['Tasa', '80 %']] },
        { titulo: 'Vacía', filas: [] },
      ],
      pie: 'futbolgestor',
    });
    expect(html).toContain('<h1>Ana &lt;López&gt;</h1>');
    expect(html).toContain('<tr><th>Tasa</th><td>80 %</td></tr>');
    expect(html).not.toContain('Vacía');
    expect(escaparHtml(`"'&`)).toBe('&quot;&#39;&amp;');
  });
});
