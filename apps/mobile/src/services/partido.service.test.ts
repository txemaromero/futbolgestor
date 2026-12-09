import { getDocFromServer, Timestamp, updateDoc } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockDocSnapshot, SERVER_TIMESTAMP } from '../../test/mocks/firebase-firestore';
import {
  nextBatch,
  nextTransaction,
  seeded,
  useStore,
  writesOf,
  type Store,
} from '../../test/utils/firestoreStore';
import type { IncidenciaPartido } from '../domain/partido/incidencias';
import type { EntradaAlineacion, Partido } from '../models';
import {
  anularConActaCerrada,
  anularIncidencia,
  aplicarAccion,
  cerrarActa,
  corregirMinutoIncidencia,
  guardarConfiguracion,
  guardarPreparacion,
  registrarIncidencia,
} from './partido.service';
import { medirDesfaseReloj } from './reloj.service';

const C = 'clubs/c';
const P = `${C}/partidos/p1`;
const actor = { actorUid: 'u-coach', personaUid: 'p-coach' };
const inicio = new Date(2026, 2, 14, 10, 0, 0);
const ts = (d: Date) => Timestamp.fromDate(d);

const partidoDoc = (extra: Record<string, unknown> = {}) => ({
  equipo_uid: 'eq-1',
  temporada_uid: 't1',
  rival: 'CD Rival',
  condicion: 'local',
  fecha_inicio: ts(inicio),
  configuracion: { partes: 2, minutos_por_parte: 30 },
  estado: 'programado',
  parte_actual: 0,
  reloj: { segundos_pausados: 0 },
  marcador: { propio: 0, rival: 0 },
  alineacion: [],
  asistencia_validada: true,
  acta_cerrada: false,
  ...seeded,
  ...extra,
});

let store: Store;
beforeEach(() => {
  store = {};
  useStore(store);
});

describe('estado del partido (transacción)', () => {
  it('iniciar: en curso, parte 1, reloj del servidor e `inicio_parte` determinista', async () => {
    store[P] = partidoDoc();
    const tx = nextTransaction(store);
    await aplicarAccion('c', actor, 'p1', 'iniciar', inicio);
    const w = writesOf(tx);
    expect(w[`update:${P}`]).toMatchObject({
      estado: 'en_curso',
      parte_actual: 1,
      reloj: { parte_iniciada_en: SERVER_TIMESTAMP, pausado_desde: null, segundos_pausados: 0 },
      actualizado_por: 'u-coach',
    });
    expect(w[`set:${P}/incidencias/inicio-parte-1`]).toMatchObject({
      equipo_uid: 'eq-1',
      tipo: 'inicio_parte',
      equipo: 'propio',
      parte: 1,
      minuto: 0,
      minuto_anadido: 0,
      anulada: false,
      registrado_por: 'p-coach',
      registrado_en: SERVER_TIMESTAMP,
    });
  });

  it('pausa de hidratación: congela el reloj y la registra en su minuto', async () => {
    store[P] = partidoDoc({
      estado: 'en_curso',
      parte_actual: 1,
      reloj: { parte_iniciada_en: ts(inicio), segundos_pausados: 0 },
    });
    const tx = nextTransaction(store);
    await aplicarAccion('c', actor, 'p1', 'pausar', new Date(inicio.getTime() + 20 * 60_000));
    const w = writesOf(tx);
    expect(w[`update:${P}`]).toMatchObject({
      estado: 'descanso',
      reloj: { pausado_desde: SERVER_TIMESTAMP, segundos_pausados: 0 },
    });
    expect(w[`set:${P}/incidencias`]).toMatchObject({ tipo: 'pausa_hidratacion', minuto: 21 });
  });

  it('reanudar suma la pausa; terminar la última parte finaliza el partido', async () => {
    store[P] = partidoDoc({
      estado: 'descanso',
      parte_actual: 2,
      reloj: {
        parte_iniciada_en: ts(inicio),
        pausado_desde: ts(new Date(inicio.getTime() + 600_000)),
        segundos_pausados: 30,
      },
    });
    let tx = nextTransaction(store);
    await aplicarAccion('c', actor, 'p1', 'reanudar', new Date(inicio.getTime() + 720_000));
    expect(writesOf(tx)[`update:${P}`]).toMatchObject({
      estado: 'en_curso',
      reloj: { pausado_desde: null, segundos_pausados: 150 },
    });
    expect(tx.set).not.toHaveBeenCalled();

    tx = nextTransaction(store);
    await aplicarAccion('c', actor, 'p1', 'fin_parte', new Date(inicio.getTime() + 720_000));
    const w = writesOf(tx);
    // Ya estaba pausado: el reloj se queda como estaba.
    expect(w[`update:${P}`]).toMatchObject({ estado: 'finalizado', parte_actual: 2 });
    expect(w[`set:${P}/incidencias/fin-parte-2`]).toMatchObject({
      tipo: 'fin_parte',
      parte: 2,
      minuto: 40,
    });
  });

  it('fin de la primera parte e inicio de la segunda (minuto 30)', async () => {
    store[P] = partidoDoc({
      estado: 'en_curso',
      parte_actual: 1,
      reloj: { parte_iniciada_en: ts(inicio), segundos_pausados: 0 },
    });
    let tx = nextTransaction(store);
    await aplicarAccion('c', actor, 'p1', 'fin_parte', new Date(inicio.getTime() + 32 * 60_000));
    let w = writesOf(tx);
    expect(w[`update:${P}`]).toMatchObject({
      estado: 'entre_partes',
      reloj: { pausado_desde: SERVER_TIMESTAMP },
    });
    expect(w[`set:${P}/incidencias/fin-parte-1`]).toMatchObject({ minuto: 30, minuto_anadido: 3 });

    store[P] = partidoDoc({ estado: 'entre_partes', parte_actual: 1 });
    tx = nextTransaction(store);
    await aplicarAccion('c', actor, 'p1', 'iniciar_parte', inicio);
    w = writesOf(tx);
    expect(w[`update:${P}`]).toMatchObject({ estado: 'en_curso', parte_actual: 2 });
    expect(w[`set:${P}/incidencias/inicio-parte-2`]).toMatchObject({ parte: 2, minuto: 30 });
  });

  it('transición imposible, acta cerrada o partido inexistente → error', async () => {
    store[P] = partidoDoc({ estado: 'finalizado', parte_actual: 2 });
    nextTransaction(store);
    await expect(aplicarAccion('c', actor, 'p1', 'fin_parte', inicio)).rejects.toMatchObject({
      code: 'conflict',
    });
    store[P] = partidoDoc({ acta_cerrada: true });
    nextTransaction(store);
    await expect(aplicarAccion('c', actor, 'p1', 'iniciar', inicio)).rejects.toMatchObject({
      code: 'conflict',
    });
    nextTransaction({});
    await expect(aplicarAccion('c', actor, 'p1', 'iniciar', inicio)).rejects.toMatchObject({
      code: 'not-found',
    });
  });
});

describe('preparación', () => {
  it('configuración con la duración nueva en la agenda; solo programado', async () => {
    store[P] = partidoDoc();
    store[`${C}/agenda/partido_p1`] = { fecha_fin: ts(inicio), ...seeded };
    let tx = nextTransaction(store);
    await guardarConfiguracion('c', 'u-coach', 'p1', { partes: 4, minutos_por_parte: 12 });
    const w = writesOf(tx);
    expect(w[`update:${P}`]).toMatchObject({ configuracion: { partes: 4, minutos_por_parte: 12 } });
    // 4 × 12 + 30 minutos de margen (§9.4).
    expect(w[`update:${C}/agenda/partido_p1`]).toMatchObject({
      fecha_fin: ts(new Date(inicio.getTime() + 78 * 60_000)),
    });

    delete store[`${C}/agenda/partido_p1`];
    tx = nextTransaction(store);
    await guardarConfiguracion('c', 'u-coach', 'p1', { partes: 2, minutos_por_parte: 25 });
    expect(Object.keys(writesOf(tx))).toEqual([`update:${P}`]);

    store[P] = partidoDoc({ estado: 'en_curso', parte_actual: 1 });
    nextTransaction(store);
    await expect(
      guardarConfiguracion('c', 'u-coach', 'p1', { partes: 2, minutos_por_parte: 25 }),
    ).rejects.toMatchObject({ code: 'conflict' });
  });

  it('alineación y sistema', async () => {
    const alineacion: EntradaAlineacion[] = [
      { jugador_uid: 'j1', numero_camiseta: 1, posicion: 'portero', es_titular: true, orden: 0 },
    ];
    await guardarPreparacion('c', 'u-coach', 'p1', { alineacion, sistema_juego_uid: 's1' });
    expect(vi.mocked(updateDoc).mock.calls[0]?.[1]).toMatchObject({
      alineacion,
      sistema_juego_uid: 's1',
      actualizado_por: 'u-coach',
    });
  });
});

const inc = (i: Partial<IncidenciaPartido>): IncidenciaPartido => ({
  uid: 'x',
  tipo: 'gol',
  equipo: 'propio',
  parte: 1,
  minuto: 10,
  minuto_anadido: 0,
  anulada: false,
  registrado_en: inicio,
  ...i,
});

describe('incidencias del staff', () => {
  it('registrar: incidencia y marcador derivado en el mismo batch', async () => {
    const batch = nextBatch();
    await registrarIncidencia(
      'c',
      actor,
      { uid: 'p1', equipo_uid: 'eq-1' },
      {
        tipo: 'gol',
        equipo: 'propio',
        parte: 1,
        minuto: 12,
        minuto_anadido: 0,
        jugador_uid: 'j9',
        asistencia_uid: 'j10',
      },
      [inc({ uid: 'a', tipo: 'gol', equipo: 'rival' }), inc({ uid: 'b', anulada: true })],
    );
    const w = writesOf(batch);
    expect(w[`set:${P}/incidencias`]).toMatchObject({
      equipo_uid: 'eq-1',
      tipo: 'gol',
      jugador_uid: 'j9',
      asistencia_uid: 'j10',
      anulada: false,
      registrado_por: 'p-coach',
      registrado_en: SERVER_TIMESTAMP,
      creado_por: 'u-coach',
    });
    expect(w[`update:${P}`]).toMatchObject({ marcador: { propio: 1, rival: 1 } });
    expect(batch.commit).toHaveBeenCalled();
  });

  it('deshacer: anula y recalcula el marcador sin ella', async () => {
    const batch = nextBatch();
    await anularIncidencia('c', 'u-coach', { uid: 'p1', equipo_uid: 'eq-1' }, 'g2', [
      inc({ uid: 'g1' }),
      inc({ uid: 'g2' }),
      inc({ uid: 'g3', tipo: 'gol_propia' }),
    ]);
    const w = writesOf(batch);
    expect(w[`update:${P}/incidencias/g2`]).toMatchObject({ anulada: true });
    expect(w[`update:${P}`]).toMatchObject({ marcador: { propio: 1, rival: 1 } });
  });

  it('corregir el minuto (BL-17): solo minuto y añadido, con la auditoría', async () => {
    await corregirMinutoIncidencia('c', 'u-coach', 'p1', 'g2', { minuto: 30, minuto_anadido: 2 });
    const [ref, datos] = vi.mocked(updateDoc).mock.calls.at(-1) as unknown as [
      { path: string },
      Record<string, unknown>,
    ];
    expect(ref.path).toBe(`${P}/incidencias/g2`);
    expect(Object.keys(datos).sort()).toEqual([
      'actualizado_en',
      'actualizado_por',
      'minuto',
      'minuto_anadido',
    ]);
    expect(datos).toMatchObject({ minuto: 30, minuto_anadido: 2, actualizado_por: 'u-coach' });
  });
});

describe('cierre del acta', () => {
  const alineacion: EntradaAlineacion[] = [
    { jugador_uid: 'j1', numero_camiseta: 1, posicion: 'portero', es_titular: true, orden: 0 },
    { jugador_uid: 'j2', numero_camiseta: 2, posicion: 'mediocentro', es_titular: true, orden: 1 },
    { jugador_uid: 'j3', numero_camiseta: 3, posicion: 'mediocentro', es_titular: false, orden: 0 },
  ];
  const partido = {
    uid: 'p1',
    equipo_uid: 'eq-1',
    temporada_uid: 't1',
    rival: 'CD Rival',
    configuracion: { partes: 2, minutos_por_parte: 30 },
    alineacion,
  } as unknown as Partido;

  it('batch: acta, estadísticas, sanciones nuevas y descuentos, y auditoría', async () => {
    // j2 llevaba 4 amarillas en un acta anterior; j9 cumple sanción (no juega hoy).
    store[`${C}/partidos/p0`] = {
      equipo_uid: 'eq-1',
      temporada_uid: 't1',
      acta_cerrada: true,
      ...seeded,
    };
    store[`${C}/partidos/p0/estadisticas_jugador/j2`] = {
      jugador_uid: 'j2',
      amarillas: 4,
      rojas: 0,
      ...seeded,
    };
    store[`${C}/sanciones/s-vieja`] = {
      jugador_uid: 'j9',
      equipo_uid: 'eq-1',
      motivo: 'roja',
      partidos_restantes: 2,
      origen_partido_uid: 'p0',
      ...seeded,
    };
    store[`${C}/sanciones/s-otro-equipo`] = {
      jugador_uid: 'j8',
      equipo_uid: 'eq-2',
      motivo: 'roja',
      partidos_restantes: 1,
      ...seeded,
    };
    const batch = nextBatch();
    const r = await cerrarActa('c', actor, {
      partido,
      incidencias: [
        inc({ uid: 'g1', jugador_uid: 'j1', minuto: 5 }),
        inc({ uid: 'a1', tipo: 'amarilla', jugador_uid: 'j2', minuto: 6 }),
        inc({ uid: 'r1', tipo: 'roja', jugador_uid: 'j1', minuto: 20, parte: 1 }),
        inc({
          uid: 's1',
          tipo: 'sustitucion',
          sale_uid: 'j2',
          entra_uid: 'j3',
          minuto: 40,
          parte: 2,
        }),
        inc({ uid: 'gr', tipo: 'gol', equipo: 'rival', minuto: 50, parte: 2 }),
      ],
      convocados: ['j1', 'j2', 'j3', 'j4'],
      config: { amarillas_para_sancion: 5, partidos_sancion_roja: 2 },
    });
    expect(r).toEqual({ sanciones: 2, descuentos: 1 });
    const w = writesOf(batch);
    expect(w[`update:${P}`]).toMatchObject({
      estado: 'finalizado',
      marcador: { propio: 1, rival: 1 },
      acta_cerrada: true,
      acta_cerrada_en: SERVER_TIMESTAMP,
      acta_cerrada_por: 'p-coach',
    });
    expect(w[`set:${P}/estadisticas_jugador/j1`]).toMatchObject({
      equipo_uid: 'eq-1',
      jugador_uid: 'j1',
      titular: true,
      minutos: 20,
      goles: 1,
      rojas: 1,
      creado_por: 'u-coach',
    });
    expect(w[`set:${P}/estadisticas_jugador/j3`]).toMatchObject({ titular: false, minutos: 20 });
    expect(w[`set:${P}/estadisticas_jugador/j4`]).toMatchObject({ convocado: true, minutos: 0 });
    expect(w[`set:${C}/sanciones/p1_j1_roja`]).toMatchObject({
      jugador_uid: 'j1',
      equipo_uid: 'eq-1',
      motivo: 'roja',
      partidos_restantes: 2,
      origen_partido_uid: 'p1',
    });
    expect(w[`set:${C}/sanciones/p1_j2_acumulacion_amarillas`]).toMatchObject({
      partidos_restantes: 1,
    });
    expect(w[`update:${C}/sanciones/s-vieja`]).toMatchObject({ partidos_restantes: 1 });
    expect(w[`update:${C}/sanciones/s-otro-equipo`]).toBeUndefined();
    expect(w[`set:${C}/auditoria`]).toMatchObject({
      accion: 'cierre_acta',
      entidad: 'partido',
      entidad_uid: 'p1',
      resumen: 'CD Rival: 1-1',
    });
    expect(batch.commit).toHaveBeenCalled();
  });

  it('sin amarillas no lee actas anteriores', async () => {
    nextBatch();
    const r = await cerrarActa('c', actor, {
      partido,
      incidencias: [],
      convocados: ['j1'],
      config: { amarillas_para_sancion: 5, partidos_sancion_roja: 1 },
    });
    expect(r).toEqual({ sanciones: 0, descuentos: 0 });
  });
});

describe('anular con el acta cerrada (coordinador, BL-16)', () => {
  // j1 y j2 titulares, j3 reserva. Partes de 30'. Ciclo de 2 amarillas; roja directa, 3.
  const alineacion: EntradaAlineacion[] = [
    { jugador_uid: 'j1', numero_camiseta: 1, posicion: 'portero', es_titular: true, orden: 0 },
    { jugador_uid: 'j2', numero_camiseta: 2, posicion: 'mediocentro', es_titular: true, orden: 1 },
    { jugador_uid: 'j3', numero_camiseta: 3, posicion: 'mediocentro', es_titular: false, orden: 0 },
  ];
  const config = { amarillas_para_sancion: 2, partidos_sancion_roja: 3 };
  const T = (dia: number) => new Date(2026, 2, dia, 12);
  const partido = {
    uid: 'p1',
    equipo_uid: 'eq-1',
    temporada_uid: 't1',
    rival: 'CD Rival',
    configuracion: { partes: 2, minutos_por_parte: 30 },
    alineacion,
    marcador: { propio: 1, rival: 1 },
    acta_cerrada: true,
    acta_cerrada_en: T(14),
    fecha_inicio: T(14),
  } as unknown as Partido;
  // j2: amarilla y segunda amarilla (expulsado en el 20').
  const incidencias = [
    inc({ uid: 'g1', jugador_uid: 'j1', minuto: 5 }),
    inc({ uid: 'a1', tipo: 'amarilla', jugador_uid: 'j2', minuto: 10 }),
    inc({ uid: 'a2', tipo: 'segunda_amarilla', jugador_uid: 'j2', minuto: 20 }),
    inc({ uid: 'gr', tipo: 'gol', equipo: 'rival', parte: 2, minuto: 50 }),
  ];
  const fila = (jugador: string, extra: Record<string, unknown>) => ({
    equipo_uid: 'eq-1',
    jugador_uid: jugador,
    convocado: true,
    titular: true,
    minutos: 60,
    goles: 0,
    goles_propia: 0,
    asistencias: 0,
    amarillas: 0,
    rojas: 0,
    ...seeded,
    ...extra,
  });
  const cerrado = (dia: number) => ({
    equipo_uid: 'eq-1',
    temporada_uid: 't1',
    acta_cerrada: true,
    acta_cerrada_en: ts(T(dia)),
    fecha_inicio: ts(T(dia)),
    ...seeded,
  });

  beforeEach(() => {
    // Lo que escribió el cierre: estadísticas de p1 y la roja de 1 partido por doble amarilla.
    store[P] = { ...partidoDoc(), ...cerrado(14) };
    store[`${P}/estadisticas_jugador/j1`] = fila('j1', { goles: 1 });
    store[`${P}/estadisticas_jugador/j2`] = fila('j2', { minutos: 20, amarillas: 2, rojas: 1 });
    store[`${P}/estadisticas_jugador/j3`] = fila('j3', { titular: false, minutos: 0 });
    store[`${C}/sanciones/p1_j2_roja`] = {
      jugador_uid: 'j2',
      equipo_uid: 'eq-1',
      motivo: 'roja',
      partidos_restantes: 1,
      origen_partido_uid: 'p1',
      ...seeded,
    };
    // Antes, p0: j2 vio una amarilla. Después, p2: j2 entró en el último minuto (sin minutos).
    store[`${C}/partidos/p0`] = cerrado(7);
    store[`${C}/partidos/p0/estadisticas_jugador/j2`] = fila('j2', { amarillas: 1 });
    store[`${C}/partidos/p2`] = cerrado(21);
    store[`${C}/partidos/p2/estadisticas_jugador/j2`] = fila('j2', { titular: false, minutos: 0 });
    store[`${C}/partidos/p2/incidencias/s9`] = {
      tipo: 'sustitucion',
      equipo: 'propio',
      sale_uid: 'j1',
      entra_uid: 'j2',
      anulada: false,
      ...seeded,
    };
  });

  it('segunda amarilla: estadísticas, fuera la roja y la sanción del ciclo (jugó en p2)', async () => {
    const batch = nextBatch();
    const r = await anularConActaCerrada('c', 'u-coord', {
      partido,
      incidenciaUid: 'a2',
      incidencias,
      config,
    });
    expect(r).toEqual({ estadisticas: 1, sanciones: 2 });
    const w = writesOf(batch);
    expect(w[`update:${P}/incidencias/a2`]).toMatchObject({
      anulada: true,
      actualizado_por: 'u-coord',
    });
    // El marcador no cambia: no se toca el partido.
    expect(w[`update:${P}`]).toBeUndefined();
    expect(w[`update:${P}/estadisticas_jugador/j2`]).toEqual({
      minutos: 60,
      amarillas: 1,
      rojas: 0,
      actualizado_en: SERVER_TIMESTAMP,
      actualizado_por: 'u-coord',
    });
    expect(w[`update:${P}/estadisticas_jugador/j1`]).toBeUndefined();
    expect(w[`update:${C}/sanciones/p1_j2_roja`]).toMatchObject({
      eliminado_en: SERVER_TIMESTAMP,
      eliminado_por: 'u-coord',
    });
    // 1 + 1 amarillas: cruza el ciclo en p1. En p2 jugó, así que no se ha cumplido.
    expect(w[`set:${C}/sanciones/p1_j2_acumulacion_amarillas`]).toMatchObject({
      jugador_uid: 'j2',
      equipo_uid: 'eq-1',
      motivo: 'acumulacion_amarillas',
      partidos_restantes: 1,
      origen_partido_uid: 'p1',
      creado_por: 'u-coord',
    });
    expect(w[`set:${C}/auditoria`]).toMatchObject({
      accion: 'correccion_acta',
      entidad: 'partido',
      entidad_uid: 'p1',
      resumen: "CD Rival · 20' · 1-1 → 1-1",
    });
    expect(batch.commit).toHaveBeenCalled();
  });

  it('si no consta que jugó después, la nueva sanción ya estaría cumplida: no se crea', async () => {
    store[`${C}/partidos/p2/incidencias/s9`] = { anulada: true, ...seeded };
    const batch = nextBatch();
    const r = await anularConActaCerrada('c', 'u-coord', {
      partido,
      incidenciaUid: 'a2',
      incidencias,
      config,
    });
    expect(r.sanciones).toBe(1);
    expect(writesOf(batch)[`set:${C}/sanciones/p1_j2_acumulacion_amarillas`]).toBeUndefined();
  });

  it('un gol: marcador y estadísticas, sin tocar las sanciones', async () => {
    const batch = nextBatch();
    const r = await anularConActaCerrada('c', 'u-coord', {
      partido,
      incidenciaUid: 'g1',
      incidencias,
      config,
    });
    expect(r).toEqual({ estadisticas: 1, sanciones: 0 });
    const w = writesOf(batch);
    expect(w[`update:${P}`]).toMatchObject({ marcador: { propio: 0, rival: 1 } });
    expect(w[`update:${P}/estadisticas_jugador/j1`]).toMatchObject({ goles: 0 });
    expect(Object.keys(w).filter((k) => k.includes('/sanciones/'))).toEqual([]);
    expect(w[`set:${C}/auditoria`]).toMatchObject({ resumen: "CD Rival · 5' · 1-1 → 0-1" });
  });

  it('con el acta abierta o la incidencia ya anulada, nada', async () => {
    const batch = nextBatch();
    await expect(
      anularConActaCerrada('c', 'u-coord', {
        partido: { ...partido, acta_cerrada: false },
        incidenciaUid: 'g1',
        incidencias,
        config,
      }),
    ).rejects.toMatchObject({ code: 'conflict' });
    await expect(
      anularConActaCerrada('c', 'u-coord', {
        partido,
        incidenciaUid: 'g1',
        incidencias: incidencias.map((i) => ({ ...i, anulada: true })),
        config,
      }),
    ).rejects.toMatchObject({ code: 'conflict' });
    expect(batch.commit).not.toHaveBeenCalled();
  });
});

describe('desfase del reloj', () => {
  it('hora del servidor − punto medio de la escritura en el dispositivo', async () => {
    const ahora = Date.now();
    vi.mocked(getDocFromServer).mockResolvedValueOnce(
      mockDocSnapshot('users/u1', { actualizado_en: Timestamp.fromMillis(ahora + 5000) }) as never,
    );
    const desfase = await medirDesfaseReloj('u1');
    expect(vi.mocked(updateDoc).mock.calls[0]?.[1]).toEqual({ actualizado_en: SERVER_TIMESTAMP });
    expect(desfase).toBeGreaterThan(4000);
    expect(desfase).toBeLessThanOrEqual(5000);
    vi.mocked(getDocFromServer).mockResolvedValueOnce(mockDocSnapshot('users/u1', {}) as never);
    expect(await medirDesfaseReloj('u1')).toBe(0);
  });
});
