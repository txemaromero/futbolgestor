import { getDocs, onSnapshot, Timestamp } from 'firebase/firestore';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SERVER_TIMESTAMP } from '../../test/mocks/firebase-firestore';
import {
  nextTransaction,
  seeded,
  useStore,
  writesOf,
  type Store,
} from '../../test/utils/firestoreStore';
import {
  guardarAsistencia,
  subscribeAsistenciaJugador,
  subscribeAsistencias,
} from './asistencia.service';
import {
  cancelarConvocatoria,
  cargarContextoEquipo,
  cargarRespuestasYAsistencia,
  cerrarConvocatoria,
  guardarConvocatoria,
  responderConvocatoria,
  subscribeConvocatoria,
  subscribeMisConvocatorias,
  subscribeRespuesta,
  subscribeRespuestas,
  type DatosConvocatoria,
} from './convocatorias.service';
import { subscribeSaludSinRevisar } from './salud.service';
import { compartirTexto } from './share.service';

const C = 'clubs/c';
const ts = (d: Date) => Timestamp.fromDate(d);
const inicio = new Date(2026, 2, 14, 10);

const partido = {
  equipo_uid: 'eq-1',
  temporada_uid: 't',
  rival: 'CD Rival',
  fecha_inicio: inicio,
  lugar: 'Campo 1',
  estado: 'programado',
  configuracion: { partes: 2, minutos_por_parte: 45 },
  acta_cerrada: false,
  ...seeded,
};

const datos = (over: Partial<DatosConvocatoria> = {}): DatosConvocatoria => ({
  evento_tipo: 'partido',
  evento_uid: 'p1',
  titulo: 'CD Rival',
  mensaje: 'Llevad las dos equipaciones',
  jugadores_uids: ['j1', 'j2'],
  jugadores_externos_uids: ['x1'],
  cierre_respuestas_en: new Date(2026, 2, 13, 20),
  ...over,
});

let store: Store;
beforeEach(() => {
  store = {
    [`${C}/partidos/p1`]: partido,
    [`${C}/entrenamientos/e1`]: {
      ...partido,
      fecha_fin: new Date(2026, 2, 14, 11),
      estado: 'programado',
    },
  };
  useStore(store);
});

describe('guardar y publicar (CU-02)', () => {
  it('borrador nuevo: copia del evento, enlace en el evento y sin respuestas', async () => {
    const tx = nextTransaction(store);
    const r = await guardarConvocatoria('c', 'u-coach', datos(), { publicar: false });
    expect(r).toEqual({ convId: 'partido_p1', estado: 'borrador', nuevas: [] });
    const w = writesOf(tx);
    expect(w[`set:${C}/convocatorias/partido_p1`]).toMatchObject({
      evento_tipo: 'partido',
      equipo_uid: 'eq-1',
      temporada_uid: 't',
      fecha_evento: ts(inicio),
      lugar: 'Campo 1',
      estado: 'borrador',
      publicada_en: null,
      notificacion_fallida_uids: [],
      jugadores_externos_uids: ['x1'],
      creado_por: 'u-coach',
    });
    expect(w[`update:${C}/partidos/p1`]).toMatchObject({ convocatoria_uid: 'partido_p1' });
    expect(Object.keys(w).some((k) => k.includes('/respuestas/'))).toBe(false);
  });

  it('publicar crea las respuestas pendientes de todos los convocados (también externos)', async () => {
    const tx = nextTransaction(store);
    const r = await guardarConvocatoria('c', 'u-coach', datos(), { publicar: true });
    expect(r.nuevas).toEqual(['j1', 'j2', 'x1']);
    const w = writesOf(tx);
    expect(w[`set:${C}/convocatorias/partido_p1`]).toMatchObject({
      estado: 'publicada',
      publicada_en: SERVER_TIMESTAMP,
    });
    expect(w[`set:${C}/convocatorias/partido_p1/respuestas/x1`]).toMatchObject({
      equipo_uid: 'eq-1',
      jugador_uid: 'x1',
      estado: 'pendiente',
      respondido_por: null,
      respondido_en: null,
    });
  });

  it('editar una publicada: solo crea las respuestas de los añadidos y vacía el mensaje', async () => {
    store[`${C}/partidos/p1`] = { ...partido, convocatoria_uid: 'partido_p1' };
    store[`${C}/convocatorias/partido_p1`] = {
      ...datos(),
      estado: 'publicada',
      fecha_evento: inicio,
      ...seeded,
    };
    store[`${C}/convocatorias/partido_p1/respuestas/j1`] = { estado: 'confirmada', ...seeded };
    const tx = nextTransaction(store);
    const r = await guardarConvocatoria(
      'c',
      'u-coach',
      datos({ jugadores_uids: ['j1', 'j3'], jugadores_externos_uids: [], mensaje: undefined }),
      { publicar: false },
    );
    expect(r).toEqual({ convId: 'partido_p1', estado: 'publicada', nuevas: ['j3'] });
    const w = writesOf(tx);
    expect(w[`update:${C}/convocatorias/partido_p1`]).toMatchObject({
      estado: 'publicada',
      mensaje: null,
      jugadores_uids: ['j1', 'j3'],
    });
    expect(w[`update:${C}/convocatorias/partido_p1`]).not.toHaveProperty('publicada_en');
    expect(w).not.toHaveProperty(`set:${C}/convocatorias/partido_p1/respuestas/j1`);
    expect(w).not.toHaveProperty(`update:${C}/partidos/p1`);
  });

  it('borrador existente que se publica: marca publicada_en', async () => {
    store[`${C}/convocatorias/partido_p1`] = { ...datos(), estado: 'borrador', ...seeded };
    const tx = nextTransaction(store);
    await guardarConvocatoria('c', 'u-coach', datos(), { publicar: true });
    expect(writesOf(tx)[`update:${C}/convocatorias/partido_p1`]).toMatchObject({
      estado: 'publicada',
      publicada_en: SERVER_TIMESTAMP,
    });
  });

  it('evento no programado o convocatoria cerrada o cancelada: conflicto', async () => {
    store[`${C}/partidos/p1`] = { ...partido, estado: 'finalizado' };
    nextTransaction(store);
    await expect(guardarConvocatoria('c', 'u', datos(), { publicar: true })).rejects.toMatchObject({
      code: 'conflict',
    });
    store[`${C}/partidos/p1`] = partido;
    store[`${C}/convocatorias/partido_p1`] = { ...datos(), estado: 'cancelada', ...seeded };
    nextTransaction(store);
    await expect(guardarConvocatoria('c', 'u', datos(), { publicar: true })).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('cancelar y cerrar solo desde los estados válidos', async () => {
    store[`${C}/convocatorias/partido_p1`] = { ...datos(), estado: 'borrador', ...seeded };
    let tx = nextTransaction(store);
    await cancelarConvocatoria('c', 'u-coach', 'partido_p1');
    expect(writesOf(tx)[`update:${C}/convocatorias/partido_p1`]).toMatchObject({
      estado: 'cancelada',
    });
    nextTransaction(store);
    await expect(cerrarConvocatoria('c', 'u-coach', 'partido_p1')).rejects.toMatchObject({
      code: 'conflict',
    });
    store[`${C}/convocatorias/partido_p1`] = { ...datos(), estado: 'publicada', ...seeded };
    tx = nextTransaction(store);
    await cerrarConvocatoria('c', 'u-coach', 'partido_p1');
    expect(writesOf(tx)[`update:${C}/convocatorias/partido_p1`]).toMatchObject({
      estado: 'cerrada',
    });
  });
});

describe('responder (CU-03)', () => {
  beforeEach(() => {
    // Antes del cierre de las respuestas (13-mar 20:00).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 10, 12));
    store[`${C}/convocatorias/partido_p1`] = {
      ...datos(),
      equipo_uid: 'eq-1',
      estado: 'publicada',
      ...seeded,
    };
    store[`${C}/convocatorias/partido_p1/respuestas/j1`] = {
      equipo_uid: 'eq-1',
      jugador_uid: 'j1',
      estado: 'pendiente',
      respondido_por: null,
      respondido_en: null,
      ...seeded,
    };
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const responder = (
    respuesta: Parameters<typeof responderConvocatoria>[1]['respuesta'],
    jugador = 'j1',
  ) =>
    responderConvocatoria('c', {
      actorUid: 'u-fam',
      convId: 'partido_p1',
      jugadorUid: jugador,
      respondidoPor: 'p-fam',
      respuesta,
      equipoSalud: 'eq-propio',
    });

  it('confirmar en un toque: actualiza la respuesta y borra motivo y comentario', async () => {
    const tx = nextTransaction(store);
    const r = await responder({ estado: 'confirmada', motivo: 'otro' });
    expect(r).toEqual({ incidencia: false });
    expect(writesOf(tx)[`update:${C}/convocatorias/partido_p1/respuestas/j1`]).toMatchObject({
      estado: 'confirmada',
      motivo: null,
      comentario: null,
      respondido_por: 'p-fam',
      respondido_en: SERVER_TIMESTAMP,
      actualizado_por: 'u-fam',
    });
  });

  it('«No puedo» por lesión crea una molestia sin revisar, una sola vez', async () => {
    let tx = nextTransaction(store);
    const r = await responder({ estado: 'rechazada', motivo: 'lesion', comentario: 'Tobillo' });
    expect(r.incidencia).toBe(true);
    expect(writesOf(tx)[`set:${C}/salud`]).toMatchObject({
      jugador_uid: 'j1',
      equipo_uid: 'eq-propio',
      tipo: 'molestia',
      gravedad: 'leve',
      descripcion: 'Tobillo',
      estado: 'activa',
      origen_evento_uid: 'p1',
      reportado_por: 'p-fam',
      revisada: false,
    });
    store[`${C}/convocatorias/partido_p1/respuestas/j1`] = {
      ...store[`${C}/convocatorias/partido_p1/respuestas/j1`],
      estado: 'rechazada',
      motivo: 'lesion',
    };
    tx = nextTransaction(store);
    expect(await responder({ estado: 'rechazada', motivo: 'lesion' })).toEqual({
      incidencia: false,
    });
    expect(writesOf(tx)).not.toHaveProperty(`set:${C}/salud`);
  });

  it('sin respuesta previa la crea; sin convocatoria, no encontrada', async () => {
    const tx = nextTransaction(store);
    await responder({ estado: 'rechazada', motivo: 'estudios' }, 'x1');
    expect(writesOf(tx)[`set:${C}/convocatorias/partido_p1/respuestas/x1`]).toMatchObject({
      estado: 'rechazada',
      motivo: 'estudios',
      creado_por: 'u-fam',
    });
    delete store[`${C}/convocatorias/partido_p1`];
    nextTransaction(store);
    await expect(responder({ estado: 'confirmada' })).rejects.toMatchObject({ code: 'not-found' });
  });

  it('fuera de plazo se rechaza con su motivo (p. ej. al sincronizar la cola offline)', async () => {
    vi.setSystemTime(new Date(2026, 2, 13, 21));
    const tx = nextTransaction(store);
    await expect(responder({ estado: 'confirmada' })).rejects.toMatchObject({
      code: 'conflict',
      messageKey: 'convocatorias.respuesta.cerrada',
    });
    expect(writesOf(tx)).toEqual({});
  });

  it('desde la cola: si alguien respondió después, gana el servidor (last-write-wins)', async () => {
    const ruta = `${C}/convocatorias/partido_p1/respuestas/j1`;
    store[ruta] = {
      ...store[ruta],
      estado: 'rechazada',
      respondido_en: Timestamp.fromDate(new Date(2026, 2, 10, 11)),
    };
    const conAccion = (accionEn: Date) =>
      responderConvocatoria('c', {
        actorUid: 'u-ana',
        convId: 'partido_p1',
        jugadorUid: 'j1',
        respondidoPor: 'p-ana',
        respuesta: { estado: 'confirmada' },
        equipoSalud: null,
        accionEn,
      });
    let tx = nextTransaction(store);
    expect(await conAccion(new Date(2026, 2, 10, 10))).toEqual({
      incidencia: false,
      omitida: true,
    });
    expect(writesOf(tx)).toEqual({});
    // Hecha después de lo que hay en el servidor: se aplica.
    tx = nextTransaction(store);
    expect(await conAccion(new Date(2026, 2, 10, 11, 30))).toEqual({ incidencia: false });
    expect(writesOf(tx)[`update:${ruta}`]).toMatchObject({ estado: 'confirmada' });
  });
});

describe('lecturas', () => {
  it('mis convocatorias: una consulta por jugadores y otra por externos, unidas por fecha', () => {
    const onData = vi.fn();
    subscribeMisConvocatorias('c', ['p-ana'], new Date(2026, 2, 1), onData, vi.fn());
    const calls = vi.mocked(onSnapshot).mock.calls as unknown as [
      { constraints: { field?: string; op?: string; value?: unknown }[] },
      (s: unknown) => void,
    ][];
    expect(calls).toHaveLength(2);
    expect(calls[0]?.[0].constraints).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'jugadores_uids', op: 'array-contains', value: 'p-ana' }),
        expect.objectContaining({ field: 'estado', op: 'in' }),
      ]),
    );
    const conv = (id: string, dia: number) => ({
      id,
      data: () => ({
        ...datos(),
        estado: 'publicada',
        fecha_evento: new Date(2026, 2, dia),
        ...seeded,
      }),
    });
    calls[0]?.[1]({ docs: [conv('b', 20), conv('a', 15)] });
    expect(onData).not.toHaveBeenCalled();
    calls[1]?.[1]({ docs: [conv('c', 10), conv('a', 15)] });
    expect(onData.mock.calls[0]?.[0].map((c: { uid: string }) => c.uid)).toEqual(['c', 'a', 'b']);
  });

  it('familiar con varios tutelados usa array-contains-any; sin jugadores, lista vacía', async () => {
    subscribeMisConvocatorias('c', ['a', 'b'], new Date(0), vi.fn(), vi.fn());
    const [q] = vi.mocked(onSnapshot).mock.calls[0] as unknown as [
      { constraints: { op?: string }[] },
    ];
    expect(q.constraints.some((c) => c.op === 'array-contains-any')).toBe(true);
    vi.useFakeTimers();
    const vacio = vi.fn();
    subscribeMisConvocatorias('c', [], new Date(0), vacio, vi.fn());
    await vi.runAllTimersAsync();
    expect(vacio).toHaveBeenCalledWith([]);
    const cancelado = vi.fn();
    subscribeMisConvocatorias('c', [], new Date(0), cancelado, vi.fn())();
    await vi.runAllTimersAsync();
    expect(cancelado).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('suscripciones de convocatoria, respuestas y asistencia en sus rutas', () => {
    subscribeConvocatoria('c', 'k', vi.fn(), vi.fn());
    subscribeRespuestas('c', 'k', vi.fn(), vi.fn());
    subscribeRespuesta('c', 'k', 'j1', vi.fn(), vi.fn());
    subscribeAsistencias('c', 'partido', 'p1', vi.fn(), vi.fn());
    subscribeAsistenciaJugador('c', 'entrenamiento', 'e1', 'j1', vi.fn(), vi.fn());
    const rutas = vi.mocked(onSnapshot).mock.calls.map(([r]) => {
      const ref = r as unknown as { path?: string; ref?: { path: string } };
      return ref.path ?? ref.ref?.path;
    });
    expect(rutas).toEqual([
      `${C}/convocatorias/k`,
      `${C}/convocatorias/k/respuestas`,
      `${C}/convocatorias/k/respuestas/j1`,
      `${C}/partidos/p1/asistencia`,
      `${C}/entrenamientos/e1/asistencia/j1`,
    ]);
  });

  it('contexto del equipo y respuestas y asistencia de un evento', async () => {
    store[`${C}/salud/s1`] = { equipo_uid: 'eq-1', tipo: 'lesion', ...seeded };
    store[`${C}/sanciones/n1`] = { equipo_uid: 'eq-2', ...seeded };
    // Resumen de disponibilidad (BL-14): sin auditoría; solo cuentan los lesionados.
    store[`${C}/disponibilidad/x1`] = { jugador_uid: 'x1', lesion_activa: true };
    store[`${C}/disponibilidad/x2`] = { jugador_uid: 'x2', lesion_activa: false };
    store[`${C}/convocatorias/k/respuestas/j1`] = { estado: 'rechazada', ...seeded };
    store[`${C}/entrenamientos/e0/asistencia/j2`] = { estado: 'justificado', ...seeded };
    const ctx = await cargarContextoEquipo('c', 'eq-1');
    expect(ctx.salud.map((s) => s.uid)).toEqual(['s1']);
    expect(ctx.sanciones).toEqual([]);
    expect(ctx.lesionados).toEqual(['x1']);
    const r = await cargarRespuestasYAsistencia('c', {
      tipo: 'entrenamiento',
      uid: 'e0',
      convocatoria_uid: 'k',
    });
    expect(r.respuestas.map((x) => x.uid)).toEqual(['j1']);
    expect(r.asistencias.map((x) => x.uid)).toEqual(['j2']);
    vi.mocked(getDocs).mockClear();
    await cargarRespuestasYAsistencia('c', { tipo: 'partido', uid: 'p1' });
    expect(vi.mocked(getDocs)).toHaveBeenCalledTimes(1);
  });
});

describe('asistencia (CU-04)', () => {
  const filas = [
    { jugador_uid: 'j1', estado: 'presente' as const },
    { jugador_uid: 'j2', estado: 'ausente' as const, motivo: 'lesion' as const },
    { jugador_uid: 'j3', estado: 'justificado' as const, motivo: 'estudios' as const },
  ];

  it('entrenamiento: registros nuevos o cambiados, evento y lesión escalada', async () => {
    store[`${C}/entrenamientos/e1/asistencia/j1`] = { estado: 'presente', ...seeded };
    store[`${C}/entrenamientos/e1/asistencia/j3`] = { estado: 'ausente', ...seeded };
    const tx = nextTransaction(store);
    const r = await guardarAsistencia('c', {
      actorUid: 'u-asist',
      actorPersonaUid: 'p-asist',
      tipo: 'entrenamiento',
      eventoUid: 'e1',
      filas,
    });
    expect(r).toEqual({
      resumen: { presentes: 1, ausentes: 1, justificados: 1, ausentesLesion: 1 },
      lesiones: ['j2'],
    });
    const w = writesOf(tx);
    expect(w).not.toHaveProperty(`update:${C}/entrenamientos/e1/asistencia/j1`);
    expect(w[`set:${C}/entrenamientos/e1/asistencia/j2`]).toMatchObject({
      equipo_uid: 'eq-1',
      estado: 'ausente',
      motivo: 'lesion',
      registrado_por: 'p-asist',
      registrado_en: SERVER_TIMESTAMP,
    });
    expect(w[`update:${C}/entrenamientos/e1/asistencia/j3`]).toMatchObject({
      estado: 'justificado',
      motivo: 'estudios',
      nota: null,
    });
    // Resumen sin motivos para las estadísticas (ADR-0055): toda la lista, también sin cambios.
    expect(w[`update:${C}/entrenamientos/e1`]).toMatchObject({
      asistencia_registrada_en: SERVER_TIMESTAMP,
      asistencia_registrada_por: 'p-asist',
      asistencia_resumen: { j1: 'presente', j2: 'ausente', j3: 'justificado' },
    });
    expect(w[`set:${C}/salud`]).toMatchObject({
      jugador_uid: 'j2',
      equipo_uid: 'eq-1',
      tipo: 'lesion',
      origen_evento_uid: 'e1',
      reportado_por: 'p-asist',
      revisada: false,
    });
  });

  it('desde la cola: las filas que alguien cambió después se quedan como están', async () => {
    store[`${C}/entrenamientos/e1/asistencia/j1`] = {
      estado: 'ausente',
      motivo: 'enfermedad',
      registrado_en: Timestamp.fromDate(new Date(2026, 2, 10, 19)),
      ...seeded,
    };
    store[`${C}/entrenamientos/e1/asistencia/j3`] = {
      estado: 'ausente',
      registrado_en: Timestamp.fromDate(new Date(2026, 2, 10, 17)),
      ...seeded,
    };
    const tx = nextTransaction(store);
    const r = await guardarAsistencia('c', {
      actorUid: 'u-asist',
      actorPersonaUid: 'p-asist',
      tipo: 'entrenamiento',
      eventoUid: 'e1',
      filas,
      accionEn: new Date(2026, 2, 10, 18),
    });
    const w = writesOf(tx);
    // j1: el servidor es posterior (19:00) → no se toca; j3: anterior (17:00) → se aplica.
    expect(w).not.toHaveProperty(`update:${C}/entrenamientos/e1/asistencia/j1`);
    expect(w[`update:${C}/entrenamientos/e1/asistencia/j3`]).toMatchObject({
      estado: 'justificado',
    });
    // El resumen del evento refleja lo que queda en el servidor.
    expect(w[`update:${C}/entrenamientos/e1`]).toMatchObject({
      asistencia_resumen: { j1: 'ausente', j2: 'ausente', j3: 'justificado' },
    });
    expect(r.resumen).toEqual({ presentes: 0, ausentes: 2, justificados: 1, ausentesLesion: 1 });
  });

  it('partido: valida la asistencia; con el acta cerrada o cancelado, conflicto', async () => {
    const tx = nextTransaction(store);
    await guardarAsistencia('c', {
      actorUid: 'u-coach',
      actorPersonaUid: 'p-coach',
      tipo: 'partido',
      eventoUid: 'p1',
      filas: filas.slice(0, 1),
    });
    expect(writesOf(tx)[`update:${C}/partidos/p1`]).toMatchObject({
      asistencia_validada: true,
      asistencia_resumen: { j1: 'presente' },
    });
    store[`${C}/partidos/p1`] = { ...partido, acta_cerrada: true };
    nextTransaction(store);
    const params = {
      actorUid: 'u',
      actorPersonaUid: 'p',
      tipo: 'partido' as const,
      eventoUid: 'p1',
      filas,
    };
    await expect(guardarAsistencia('c', params)).rejects.toMatchObject({ code: 'conflict' });
    store[`${C}/partidos/p1`] = { ...partido, estado: 'cancelado' };
    nextTransaction(store);
    await expect(guardarAsistencia('c', params)).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('salud sin revisar y compartir', () => {
  it('coordinador: una consulta; staff: una por equipo, unidas', () => {
    const onData = vi.fn();
    subscribeSaludSinRevisar('c', 'all', onData, vi.fn());
    subscribeSaludSinRevisar('c', ['eq-1', 'eq-2'], onData, vi.fn());
    const calls = vi.mocked(onSnapshot).mock.calls as unknown as [
      { constraints: { field?: string; value?: unknown }[] },
      (s: unknown) => void,
    ][];
    expect(calls).toHaveLength(3);
    expect(calls[1]?.[0].constraints).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'equipo_uid', value: 'eq-1' })]),
    );
    const snap = (id: string) => ({ docs: [{ id, data: () => ({ revisada: false, ...seeded }) }] });
    calls[1]?.[1](snap('s1'));
    expect(onData).not.toHaveBeenCalled();
    calls[2]?.[1](snap('s2'));
    expect(onData.mock.calls[0]?.[0].map((x: { uid: string }) => x.uid)).toEqual(['s1', 's2']);
  });

  it('staff sin equipos: lista vacía; compartir indica si se compartió', async () => {
    vi.useFakeTimers();
    const onData = vi.fn();
    subscribeSaludSinRevisar('c', [], onData, vi.fn());
    await vi.runAllTimersAsync();
    expect(onData).toHaveBeenCalledWith([], { fromCache: false });
    vi.useRealTimers();
    expect(await compartirTexto('Hola')).toBe(true);
  });
});
