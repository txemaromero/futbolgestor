import { addDoc, getDocs, onSnapshot, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SERVER_TIMESTAMP } from '../../test/mocks/firebase-firestore';
import {
  nextBatch,
  nextTransaction,
  seeded,
  useStore,
  writesOf,
  type Store,
} from '../../test/utils/firestoreStore';
import {
  cargarBienestarEquipo,
  cargarCiclos,
  guardarFormulario,
  subscribeBienestarEvento,
  subscribeCiclo,
  subscribeFormulario,
} from './bienestar.service';
import {
  anadirSeguimiento,
  cargarLesionadosClub,
  darAlta,
  guardarIncidencia,
  reportarIncidencia,
  revisarIncidencia,
  subscribeIncidencia,
  subscribeSaludEquipos,
  subscribeSaludJugadores,
  subscribeSeguimiento,
} from './salud.service';

const C = 'clubs/c';
const inicio = new Date(2026, 2, 12, 18);
const evento = { tipo: 'entrenamiento' as const, uid: 'e1', equipo_uid: 'eq-1', inicio };
const ts = (d: Date) => Timestamp.fromDate(d);
const hoy = new Date(2026, 2, 10, 12);

let store: Store;
beforeEach(() => {
  store = {};
  useStore(store);
});

describe('bienestar: guardar formularios', () => {
  it('pre nuevo con la fase del ciclo en su documento privado', async () => {
    const tx = nextTransaction(store);
    await guardarFormulario('c', {
      actorUid: 'u-ana',
      evento,
      jugadorUid: 'p-ana',
      formulario: {
        fase: 'pre',
        datos: { calidad_sueno: 7, estres: 2, fatiga: 3, dolor_muscular: 1 },
      },
      faseMenstrual: 'lutea',
    });
    const w = writesOf(tx);
    expect(w[`set:${C}/bienestar/e1_p-ana_pre`]).toMatchObject({
      jugador_uid: 'p-ana',
      equipo_uid: 'eq-1',
      evento_tipo: 'entrenamiento',
      evento_uid: 'e1',
      fase: 'pre',
      fecha: ts(inicio),
      calidad_sueno: 7,
      creado_por: 'u-ana',
    });
    expect(w[`set:${C}/bienestar/e1_p-ana_pre/privado/ciclo`]).toMatchObject({
      jugador_uid: 'p-ana',
      equipo_uid: 'eq-1',
      evento_uid: 'e1',
      fase_menstrual: 'lutea',
    });
  });

  it('sin pregunta del ciclo no lo toca; sin fase elegida y sin documento, tampoco', async () => {
    let tx = nextTransaction(store);
    await guardarFormulario('c', {
      actorUid: 'u',
      evento,
      jugadorUid: 'p-ana',
      formulario: {
        fase: 'pre',
        datos: { calidad_sueno: 7, estres: 2, fatiga: 3, dolor_muscular: 1 },
      },
    });
    expect(Object.keys(writesOf(tx)).some((k) => k.includes('ciclo'))).toBe(false);
    tx = nextTransaction(store);
    await guardarFormulario('c', {
      actorUid: 'u',
      evento,
      jugadorUid: 'p-ana',
      formulario: {
        fase: 'pre',
        datos: { calidad_sueno: 7, estres: 2, fatiga: 3, dolor_muscular: 1 },
      },
      faseMenstrual: null,
    });
    expect(Object.keys(writesOf(tx)).some((k) => k.includes('ciclo'))).toBe(false);
  });

  it('editar: vacía los opcionales y deja el ciclo en «prefiero no decirlo»', async () => {
    store[`${C}/bienestar/e1_p-ana_pre`] = { fase: 'pre', horas_sueno: 7, ...seeded };
    store[`${C}/bienestar/e1_p-ana_pre/privado/ciclo`] = { fase_menstrual: 'lutea', ...seeded };
    const tx = nextTransaction(store);
    await guardarFormulario('c', {
      actorUid: 'u-ana',
      evento,
      jugadorUid: 'p-ana',
      formulario: {
        fase: 'pre',
        datos: { calidad_sueno: 5, estres: 5, fatiga: 5, dolor_muscular: 5 },
      },
      faseMenstrual: null,
    });
    const w = writesOf(tx);
    expect(w[`update:${C}/bienestar/e1_p-ana_pre`]).toMatchObject({
      calidad_sueno: 5,
      horas_sueno: null,
      molestias: null,
      actualizado_por: 'u-ana',
    });
    expect(w[`update:${C}/bienestar/e1_p-ana_pre/privado/ciclo`]).toMatchObject({
      fase_menstrual: 'prefiero_no_decir',
    });
  });

  it('post nuevo con RPE y duración', async () => {
    const tx = nextTransaction(store);
    await guardarFormulario('c', {
      actorUid: 'u',
      evento,
      jugadorUid: 'p-ana',
      formulario: { fase: 'post', datos: { rpe: 6, duracion_min: 90 } },
    });
    expect(writesOf(tx)[`set:${C}/bienestar/e1_p-ana_post`]).toMatchObject({
      fase: 'post',
      rpe: 6,
      duracion_min: 90,
    });
  });

  it('desde la cola: si se editó después en el servidor, no se sobrescribe', async () => {
    store[`${C}/bienestar/e1_p-ana_post`] = {
      fase: 'post',
      rpe: 4,
      ...seeded,
      actualizado_en: ts(new Date(2026, 2, 10, 21)),
    };
    const enviar = (accionEn: Date) =>
      guardarFormulario('c', {
        actorUid: 'u',
        evento,
        jugadorUid: 'p-ana',
        formulario: { fase: 'post', datos: { rpe: 8, duracion_min: 90 } },
        accionEn,
      });
    let tx = nextTransaction(store);
    await enviar(new Date(2026, 2, 10, 20));
    expect(writesOf(tx)).toEqual({});
    tx = nextTransaction(store);
    await enviar(new Date(2026, 2, 10, 22));
    expect(writesOf(tx)[`update:${C}/bienestar/e1_p-ana_post`]).toMatchObject({ rpe: 8 });
  });
});

describe('bienestar: lecturas', () => {
  it('formulario, ciclo y formularios del evento en sus rutas y filtros', () => {
    subscribeFormulario('c', 'e1', 'p-ana', 'post', vi.fn(), vi.fn());
    subscribeCiclo('c', 'e1', 'p-ana', vi.fn(), vi.fn());
    subscribeBienestarEvento('c', 'eq-1', 'e1', vi.fn(), vi.fn());
    const calls = vi.mocked(onSnapshot).mock.calls as unknown as [
      { path?: string; ref?: { path: string }; constraints?: { field: string; value: unknown }[] },
    ][];
    expect(calls[0]?.[0].path).toBe(`${C}/bienestar/e1_p-ana_post`);
    expect(calls[1]?.[0].path).toBe(`${C}/bienestar/e1_p-ana_pre/privado/ciclo`);
    expect(calls[2]?.[0].constraints).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'equipo_uid', value: 'eq-1' }),
        expect.objectContaining({ field: 'evento_uid', value: 'e1' }),
      ]),
    );
  });

  it('historial del equipo y ciclos de los formularios pre', async () => {
    store[`${C}/bienestar/a`] = { equipo_uid: 'eq-1', ...seeded };
    store[`${C}/bienestar/b`] = { equipo_uid: 'eq-2', ...seeded };
    expect((await cargarBienestarEquipo('c', 'eq-1', hoy)).map((b) => b.uid)).toEqual(['a']);
    store[`${C}/bienestar/e1_j1_pre/privado/ciclo`] = { fase_menstrual: 'folicular', ...seeded };
    const ciclos = await cargarCiclos('c', 'e1', ['j1', 'j2']);
    expect([...ciclos.entries()]).toEqual([['j1', 'folicular']]);
  });
});

describe('salud', () => {
  it('lesionados del club según su resumen de disponibilidad (BL-14)', async () => {
    store[`${C}/disponibilidad/p-otro`] = { jugador_uid: 'p-otro', lesion_activa: true };
    store[`${C}/disponibilidad/p-ana`] = { jugador_uid: 'p-ana', lesion_activa: false };
    expect(await cargarLesionadosClub('c')).toEqual(['p-otro']);
    const q = vi.mocked(getDocs).mock.calls[0]?.[0] as unknown as {
      ref: { path: string };
      constraints: { field: string; op: string; value: unknown }[];
    };
    expect(q.ref.path).toBe(`${C}/disponibilidad`);
    // Sin borrado lógico: no se filtra por `eliminado_en`.
    expect(q.constraints).toEqual([
      expect.objectContaining({ field: 'lesion_activa', op: '==', value: true }),
    ]);
    // Si no se puede leer (sin conexión), no impide convocar.
    vi.mocked(getDocs).mockRejectedValueOnce(
      Object.assign(new Error('x'), { code: 'unavailable' }),
    );
    expect(await cargarLesionadosClub('c')).toEqual([]);
  });

  it('lecturas: club, equipos, jugadores, incidencia y seguimiento', () => {
    subscribeSaludEquipos('c', 'all', vi.fn(), vi.fn());
    subscribeSaludEquipos('c', ['eq-1'], vi.fn(), vi.fn());
    subscribeSaludJugadores('c', ['p-ana', 'p-luis'], vi.fn(), vi.fn());
    subscribeIncidencia('c', 's1', vi.fn(), vi.fn());
    subscribeSeguimiento('c', 's1', vi.fn(), vi.fn());
    const calls = vi.mocked(onSnapshot).mock.calls as unknown as [
      {
        path?: string;
        ref?: { path: string };
        constraints?: { field?: string; value?: unknown }[];
      },
    ][];
    expect(calls).toHaveLength(6);
    const valor = (i: number, campo: string) =>
      calls[i]?.[0].constraints?.find((c) => c.field === campo)?.value;
    expect(valor(1, 'equipo_uid')).toBe('eq-1');
    expect([valor(2, 'jugador_uid'), valor(3, 'jugador_uid')]).toEqual(['p-ana', 'p-luis']);
    expect(calls[4]?.[0].path).toBe(`${C}/salud/s1`);
    expect(calls[5]?.[0].ref?.path).toBe(`${C}/salud/s1/seguimiento`);
  });

  it('jugadores sin incidencias combinadas: entrega cuando llegan todas', () => {
    const onData = vi.fn();
    subscribeSaludJugadores('c', ['a', 'b'], onData, vi.fn());
    const calls = vi.mocked(onSnapshot).mock.calls as unknown as [unknown, (s: unknown) => void][];
    calls[0]?.[1]({ docs: [{ id: 's1', data: () => seeded }] });
    expect(onData).not.toHaveBeenCalled();
    calls[1]?.[1]({ docs: [] });
    expect(onData).toHaveBeenCalledWith([expect.objectContaining({ uid: 's1' })], {
      fromCache: false,
    });
  });

  it('reporte privado: activo y sin revisar', async () => {
    await reportarIncidencia(
      'c',
      'u-ana',
      {
        jugador_uid: 'p-ana',
        equipo_uid: 'eq-1',
        tipo: 'molestia',
        zona: 'Rodilla',
        gravedad: 'leve',
      },
      'p-ana',
      hoy,
    );
    expect(vi.mocked(addDoc).mock.calls[0]?.[1]).toMatchObject({
      jugador_uid: 'p-ana',
      estado: 'activa',
      revisada: false,
      reportado_por: 'p-ana',
      fecha_inicio: ts(hoy),
      creado_por: 'u-ana',
    });
  });

  it('reporte con ID fijo (cola offline): un reenvío ya creado no es un error', async () => {
    const datos = {
      jugador_uid: 'p-ana',
      equipo_uid: 'eq-1',
      tipo: 'molestia' as const,
      zona: 'Rodilla',
      gravedad: 'leve' as const,
    };
    const enviar = () => reportarIncidencia('c', 'u-ana', datos, 'p-ana', hoy, 's-fijo');
    expect(await enviar()).toBe('s-fijo');
    expect(vi.mocked(setDoc).mock.calls[0]?.[0]).toMatchObject({ path: `${C}/salud/s-fijo` });
    // Ya existe: reescribirlo sería una edición, que las reglas no dejan al jugador.
    const denegado = Object.assign(new Error('x'), { code: 'permission-denied' });
    vi.mocked(setDoc).mockRejectedValueOnce(denegado);
    store[`${C}/salud/s-fijo`] = { ...datos, reportado_por: 'p-ana', ...seeded };
    expect(await enviar()).toBe('s-fijo');
    // Si no es este reporte (o no se puede leer), el error sigue.
    vi.mocked(setDoc).mockRejectedValueOnce(denegado);
    store[`${C}/salud/s-fijo`] = { ...datos, reportado_por: 'p-otro', ...seeded };
    await expect(enviar()).rejects.toMatchObject({ code: 'permission-denied' });
    // Sin ID fijo (con conexión) no hay nada que comprobar: el error sigue.
    vi.mocked(addDoc).mockRejectedValueOnce(denegado);
    await expect(reportarIncidencia('c', 'u-ana', datos, 'p-ana', hoy)).rejects.toMatchObject({
      code: 'permission-denied',
    });
  });

  it('el staff crea (revisada) y edita vaciando opcionales', async () => {
    const datos = {
      jugador_uid: 'p-ana',
      equipo_uid: 'eq-1',
      tipo: 'lesion' as const,
      zona: undefined,
      gravedad: 'grave' as const,
      descripcion: undefined,
      fecha_inicio: hoy,
      fecha_alta_prevista: null,
      estado: 'activa' as const,
    };
    await guardarIncidencia('c', 'u-coach', null, datos, 'p-coach');
    expect(vi.mocked(addDoc).mock.calls[0]?.[1]).toMatchObject({
      revisada: true,
      reportado_por: 'p-coach',
    });
    await guardarIncidencia('c', 'u-coach', 's1', datos, 'p-coach');
    expect(vi.mocked(updateDoc).mock.calls[0]?.[1]).toMatchObject({
      zona: null,
      descripcion: null,
      fecha_alta_prevista: null,
      revisada: true,
      actualizado_por: 'u-coach',
    });
  });

  it('revisar y dar de alta', async () => {
    await revisarIncidencia('c', 'u', 's1');
    await darAlta('c', 'u', 's1', hoy);
    expect(vi.mocked(updateDoc).mock.calls[0]?.[1]).toMatchObject({ revisada: true });
    expect(vi.mocked(updateDoc).mock.calls[1]?.[1]).toMatchObject({
      estado: 'alta',
      fecha_alta: ts(hoy),
      revisada: true,
    });
  });

  it('seguimiento: activa con progreso pasa a «en recuperación»; con 0 %, no', async () => {
    let batch = nextBatch();
    await anadirSeguimiento(
      'c',
      'u-coach',
      { uid: 's1', estado: 'activa' },
      { nota: 'Fisio', progreso_pct: 30, registrado_por: 'p-coach' },
      hoy,
    );
    let w = writesOf(batch);
    expect(w[`set:${C}/salud/s1/seguimiento`]).toMatchObject({
      fecha: ts(hoy),
      nota: 'Fisio',
      progreso_pct: 30,
      registrado_por: 'p-coach',
    });
    expect(w[`update:${C}/salud/s1`]).toMatchObject({ estado: 'en_recuperacion', revisada: true });
    batch = nextBatch();
    await anadirSeguimiento(
      'c',
      'u-coach',
      { uid: 's1', estado: 'activa' },
      { nota: 'Reposo', progreso_pct: 0, registrado_por: 'p-coach' },
      hoy,
    );
    w = writesOf(batch);
    expect(w[`update:${C}/salud/s1`]).not.toHaveProperty('estado');
    expect(batch.commit).toHaveBeenCalled();
    expect(SERVER_TIMESTAMP).toBeDefined();
  });
});
