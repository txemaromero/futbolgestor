import { getDocs, onSnapshot, Timestamp } from 'firebase/firestore';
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
import { AppError } from '../domain/errors';
import {
  actualizarEntrenamiento,
  actualizarPartido,
  actualizarSerieEntrenamientos,
  cancelarEvento,
  cancelarSerie,
  cargarAgenda,
  cargarEventos,
  cargarSerie,
  cargarTramoHistorial,
  crearEntrenamientos,
  crearPartido,
  idsSerie,
  subscribeEvento,
  subscribeEventos,
  type DatosPartido,
} from './eventos.service';

const C = 'clubs/c';
const ts = (d: Date) => Timestamp.fromDate(d);
const inicio = new Date(2026, 2, 12, 18);
const fin = new Date(2026, 2, 12, 19, 30);

const entrenamiento = {
  equipo_uid: 'eq-1',
  temporada_uid: 't',
  fecha_inicio: inicio,
  fecha_fin: fin,
  lugar: 'Campo 1',
  recurso_uids: ['c1'],
  titulo: 'Táctica',
  estado: 'programado',
  ...seeded,
};

const partido = {
  equipo_uid: 'eq-1',
  temporada_uid: 't',
  rival: 'CD Rival',
  condicion: 'local',
  fecha_inicio: new Date(2026, 2, 14, 10),
  lugar: 'Campo 2',
  recurso_uids: [],
  competicion: 'liga',
  configuracion: { partes: 2, minutos_por_parte: 25 },
  estado: 'programado',
  parte_actual: 0,
  reloj: { segundos_pausados: 0 },
  marcador: { propio: 0, rival: 0 },
  alineacion: [],
  asistencia_validada: false,
  acta_cerrada: false,
  ...seeded,
};

let store: Store;
beforeEach(() => {
  store = {
    [`${C}/entrenamientos/e1`]: entrenamiento,
    [`${C}/agenda/entrenamiento_e1`]: { evento_uid: 'e1', ...seeded },
    [`${C}/partidos/p1`]: { ...partido, convocatoria_uid: 'conv-1' },
    [`${C}/convocatorias/conv-1`]: {
      estado: 'publicada',
      fecha_evento: new Date(2026, 2, 14, 10),
      lugar: 'Campo 2',
      ...seeded,
    },
  };
  useStore(store);
});

describe('lecturas', () => {
  it('coordinador: una consulta por colección con el rango de fechas', async () => {
    const desde = new Date(2026, 2, 9);
    const hasta = new Date(2026, 2, 16);
    const r = await cargarEventos('c', 'all', desde, hasta);
    expect(r.entrenamientos.map((e) => e.uid)).toEqual(['e1']);
    expect(r.partidos.map((p) => p.uid)).toEqual(['p1']);
    const consultas = vi.mocked(getDocs).mock.calls.map(
      ([q]) =>
        q as unknown as {
          ref: { path: string };
          constraints: { field: string; op: string; value: unknown }[];
        },
    );
    expect(consultas.map((q) => q.ref.path)).toEqual([`${C}/entrenamientos`, `${C}/partidos`]);
    expect(consultas[0]?.constraints).toEqual([
      expect.objectContaining({ field: 'eliminado_en', op: '==', value: null }),
      expect.objectContaining({ field: 'fecha_inicio', op: '>=', value: desde }),
      expect.objectContaining({ field: 'fecha_inicio', op: '<', value: hasta }),
    ]);
  });

  it('resto de roles: una consulta por equipo (igualdad en equipo_uid) sin duplicados', async () => {
    const r = await cargarEventos('c', ['eq-1', 'eq-2', 'eq-1'], new Date(0), new Date());
    expect(vi.mocked(getDocs)).toHaveBeenCalledTimes(4);
    expect(r.entrenamientos.map((e) => e.uid)).toEqual(['e1']);
    const equipos = vi
      .mocked(getDocs)
      .mock.calls.map(
        ([q]) =>
          (q as unknown as { constraints: { field: string; value: unknown }[] }).constraints.find(
            (c) => c.field === 'equipo_uid',
          )?.value,
      );
    expect(equipos).toEqual(['eq-1', 'eq-1', 'eq-2', 'eq-2']);
  });

  it('con un tipo, solo se consulta su colección', async () => {
    const r = await cargarEventos('c', ['eq-1'], new Date(0), new Date(), ['partido']);
    expect(r.entrenamientos).toEqual([]);
    expect(r.partidos.map((p) => p.uid)).toEqual(['p1']);
    const rutas = vi
      .mocked(getDocs)
      .mock.calls.map(([q]) => (q as unknown as { ref: { path: string } }).ref.path);
    expect(rutas).toEqual([`${C}/partidos`]);
  });

  it('historial por tramos: hacia atrás desde el final, sin huecos, hasta el principio (BL-10)', async () => {
    const hasta = new Date(2026, 2, 10, 9);
    const desde = new Date(2026, 1, 8, 9);
    const r = await cargarTramoHistorial('c', 'all', ['entrenamiento'], desde, hasta);
    const rangos = vi
      .mocked(getDocs)
      .mock.calls.map(([q]) =>
        (
          q as unknown as { constraints: { field: string; op: string; value: unknown }[] }
        ).constraints
          .filter((c) => c.field === 'fecha_inicio')
          .map((c) => `${c.op}${(c.value as Date).toISOString()}`),
      );
    // 14 días y, como el almacén de prueba no filtra por fechas, el resto hasta `desde`.
    expect(rangos).toEqual([
      [`>=${new Date(2026, 1, 24, 9).toISOString()}`, `<${hasta.toISOString()}`],
      [`>=${desde.toISOString()}`, `<${new Date(2026, 1, 24, 9).toISOString()}`],
    ]);
    expect(r.entrenamientos.map((e) => e.uid)).toEqual(['e1', 'e1']);
    expect(r.partidos).toEqual([]);
    expect(r.siguiente).toBeNull();
  });

  it('subscribeEventos entrega cuando han llegado todas las consultas y cancela todas', () => {
    const unsubs = [vi.fn(), vi.fn()];
    vi.mocked(onSnapshot)
      .mockReturnValueOnce(unsubs[0] as never)
      .mockReturnValueOnce(unsubs[1] as never);
    const onData = vi.fn();
    const stop = subscribeEventos('c', ['eq-1'], new Date(0), new Date(), onData, vi.fn());
    const calls = vi.mocked(onSnapshot).mock.calls as unknown as [unknown, (s: unknown) => void][];
    calls[0]?.[1]({ docs: [{ id: 'e1', data: () => entrenamiento }] });
    expect(onData).not.toHaveBeenCalled();
    calls[1]?.[1]({ docs: [{ id: 'p1', data: () => partido }] });
    expect(onData).toHaveBeenCalledWith({
      entrenamientos: [expect.objectContaining({ uid: 'e1' })],
      partidos: [expect.objectContaining({ uid: 'p1', rival: 'CD Rival' })],
    });
    stop();
    expect(unsubs[0]).toHaveBeenCalled();
    expect(unsubs[1]).toHaveBeenCalled();
  });

  it('sin equipos entrega una lista vacía de forma asíncrona', async () => {
    vi.useFakeTimers();
    const onData = vi.fn();
    subscribeEventos('c', [], new Date(0), new Date(), onData, vi.fn());
    expect(onData).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    expect(onData).toHaveBeenCalledWith({ entrenamientos: [], partidos: [] });
    const cancelado = vi.fn();
    subscribeEventos('c', [], new Date(0), new Date(), cancelado, vi.fn())();
    await vi.runAllTimersAsync();
    expect(cancelado).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('subscribeEvento escucha el documento de su colección', () => {
    subscribeEvento('c', 'partido', 'p1', vi.fn(), vi.fn());
    subscribeEvento('c', 'entrenamiento', 'e1', vi.fn(), vi.fn());
    const rutas = vi
      .mocked(onSnapshot)
      .mock.calls.map(([ref]) => (ref as unknown as { path: string }).path);
    expect(rutas).toEqual([`${C}/partidos/p1`, `${C}/entrenamientos/e1`]);
  });

  it('cargarAgenda filtra por temporada', async () => {
    store[`${C}/agenda/partido_p9`] = { temporada_uid: 'otra', ...seeded };
    store[`${C}/agenda/entrenamiento_e1`] = { temporada_uid: 't', ...seeded };
    const agenda = await cargarAgenda('c', 't', new Date(0), new Date());
    expect(agenda.map((a) => a.uid)).toEqual(['entrenamiento_e1']);
  });
});

describe('alta', () => {
  const datos = {
    equipo_uid: 'eq-1',
    temporada_uid: 't',
    lugar: 'Campo 1',
    recurso_uids: ['c1'],
    titulo: undefined,
    descripcion: 'Rondos',
    objetivos: undefined,
  };

  it('IDs de una serie: el del formulario y {id}-002…', () => {
    expect(idsSerie('abc', 3)).toEqual(['abc', 'abc-002', 'abc-003']);
  });

  it('crea la serie en un batch: cada entrenamiento con su agenda', async () => {
    const batch = nextBatch();
    const intervalos = [
      { inicio, fin },
      { inicio: new Date(2026, 2, 19, 18), fin: new Date(2026, 2, 19, 19, 30) },
    ];
    await crearEntrenamientos('c', 'u-coach', datos, intervalos, idsSerie('s1', 2));
    const w = writesOf(batch);
    expect(w[`set:${C}/entrenamientos/s1`]).toMatchObject({
      equipo_uid: 'eq-1',
      fecha_inicio: ts(inicio),
      fecha_fin: ts(fin),
      estado: 'programado',
      descripcion: 'Rondos',
      creado_por: 'u-coach',
      eliminado_en: null,
    });
    expect(w[`set:${C}/entrenamientos/s1`]).not.toHaveProperty('titulo');
    expect(w[`set:${C}/agenda/entrenamiento_s1-002`]).toMatchObject({
      evento_tipo: 'entrenamiento',
      evento_uid: 's1-002',
      equipo_uid: 'eq-1',
      temporada_uid: 't',
      fecha_inicio: ts(intervalos[1]?.inicio ?? inicio),
      recurso_uids: ['c1'],
      cancelado: false,
    });
    expect(batch.commit).toHaveBeenCalledTimes(1);
    expect(batch.set).toHaveBeenCalledTimes(4);
    // Los de la serie llevan su ID para editarlos o cancelarlos juntos (BL-11).
    expect(w[`set:${C}/entrenamientos/s1`]).toMatchObject({ serie_uid: 's1' });
    expect(w[`set:${C}/entrenamientos/s1-002`]).toMatchObject({ serie_uid: 's1' });
  });

  it('un entrenamiento suelto no es una serie', async () => {
    const batch = nextBatch();
    await crearEntrenamientos('c', 'u-coach', datos, [{ inicio, fin }], ['e9']);
    expect(writesOf(batch)[`set:${C}/entrenamientos/e9`]).not.toHaveProperty('serie_uid');
  });

  it('rechaza listas vacías o desparejadas', async () => {
    await expect(crearEntrenamientos('c', 'u', datos, [], [])).rejects.toBeInstanceOf(AppError);
    await expect(
      crearEntrenamientos('c', 'u', datos, [{ inicio, fin }], ['a', 'b']),
    ).rejects.toBeInstanceOf(AppError);
  });

  it('crea el partido con su estado inicial y una agenda de partes × min + 30', async () => {
    const batch = nextBatch();
    const datosPartido: DatosPartido = {
      equipo_uid: 'eq-1',
      temporada_uid: 't',
      rival: 'CD Rival',
      condicion: 'visitante',
      fecha_inicio: new Date(2026, 2, 14, 10),
      hora_concentracion: new Date(2026, 2, 14, 9),
      lugar: 'Fuera',
      recurso_uids: [],
      competicion: 'copa',
      jornada: undefined,
      configuracion: { partes: 2, minutos_por_parte: 25 },
      sistema_juego_uid: undefined,
    };
    await crearPartido('c', 'u-coach', datosPartido, 'p9');
    const w = writesOf(batch);
    expect(w[`set:${C}/partidos/p9`]).toMatchObject({
      estado: 'programado',
      parte_actual: 0,
      marcador: { propio: 0, rival: 0 },
      alineacion: [],
      asistencia_validada: false,
      acta_cerrada: false,
      hora_concentracion: ts(new Date(2026, 2, 14, 9)),
    });
    expect(w[`set:${C}/agenda/partido_p9`]).toMatchObject({
      fecha_inicio: ts(new Date(2026, 2, 14, 10)),
      fecha_fin: ts(new Date(2026, 2, 14, 11, 20)),
    });
  });
});

describe('edición y cambio de última hora', () => {
  const cambios = {
    lugar: 'Campo 1',
    recurso_uids: ['c2'],
    titulo: undefined,
    descripcion: undefined,
    objetivos: 'Presión',
  };

  it('sin convocatoria publicada: actualiza evento y agenda, sin auditoría ni marca', async () => {
    const tx = nextTransaction(store);
    const nuevo = { inicio: new Date(2026, 2, 12, 19), fin: new Date(2026, 2, 12, 20, 30) };
    const r = await actualizarEntrenamiento('c', 'u-coach', 'e1', cambios, nuevo, 'Infantil A');
    expect(r).toEqual({ cambioImportante: false });
    const w = writesOf(tx);
    expect(w[`update:${C}/entrenamientos/e1`]).toMatchObject({
      fecha_inicio: ts(nuevo.inicio),
      titulo: null,
      descripcion: null,
      objetivos: 'Presión',
      recurso_uids: ['c2'],
    });
    expect(w[`update:${C}/entrenamientos/e1`]).not.toHaveProperty('cambio_importante_en');
    expect(w[`update:${C}/agenda/entrenamiento_e1`]).toMatchObject({
      recurso_uids: ['c2'],
      fecha_fin: ts(nuevo.fin),
    });
    expect(Object.keys(w).some((k) => k.includes('auditoria'))).toBe(false);
  });

  it('con convocatoria publicada y otra hora: marca cambio_importante_en y audita', async () => {
    store[`${C}/entrenamientos/e1`] = { ...entrenamiento, convocatoria_uid: 'conv-1' };
    const tx = nextTransaction(store);
    const nuevo = { inicio: new Date(2026, 2, 12, 19), fin: new Date(2026, 2, 12, 20, 30) };
    const r = await actualizarEntrenamiento('c', 'u-coach', 'e1', cambios, nuevo, 'Infantil A');
    expect(r).toEqual({ cambioImportante: true });
    const w = writesOf(tx);
    expect(w[`update:${C}/entrenamientos/e1`]).toMatchObject({
      cambio_importante_en: SERVER_TIMESTAMP,
    });
    expect(w[`set:${C}/auditoria`]).toMatchObject({
      accion: 'cambio_ultima_hora',
      entidad: 'entrenamiento',
      entidad_uid: 'e1',
      actor_uid: 'u-coach',
      resumen:
        'Infantil A · 2026-03-12 18:00 → 2026-03-12 19:00 · fin 2026-03-12 19:30 → 2026-03-12 20:30',
    });
  });

  it('con convocatoria publicada pero sin cambiar fecha, hora ni lugar: no es cambio importante', async () => {
    store[`${C}/entrenamientos/e1`] = { ...entrenamiento, convocatoria_uid: 'conv-1' };
    nextTransaction(store);
    const r = await actualizarEntrenamiento('c', 'u', 'e1', cambios, { inicio, fin }, 'X');
    expect(r.cambioImportante).toBe(false);
  });

  it('convocatoria en borrador: no es cambio importante', async () => {
    store[`${C}/entrenamientos/e1`] = { ...entrenamiento, convocatoria_uid: 'conv-2' };
    store[`${C}/convocatorias/conv-2`] = {
      estado: 'borrador',
      fecha_evento: inicio,
      lugar: 'Campo 1',
      ...seeded,
    };
    nextTransaction(store);
    const r = await actualizarEntrenamiento(
      'c',
      'u',
      'e1',
      { ...cambios, lugar: 'Otro' },
      { inicio, fin },
      'X',
    );
    expect(r.cambioImportante).toBe(false);
  });

  it('partido: cambio de lugar con convocatoria publicada; crea la agenda si faltaba', async () => {
    const tx = nextTransaction(store);
    const r = await actualizarPartido(
      'c',
      'u-coach',
      'p1',
      {
        rival: 'CD Rival',
        condicion: 'local',
        fecha_inicio: partido.fecha_inicio,
        hora_concentracion: undefined,
        lugar: 'Campo 3',
        recurso_uids: [],
        competicion: 'liga',
        jornada: 4,
        configuracion: { partes: 2, minutos_por_parte: 30 },
        sistema_juego_uid: undefined,
      },
      'Infantil A · CD Rival',
    );
    expect(r.cambioImportante).toBe(true);
    const w = writesOf(tx);
    expect(w[`update:${C}/partidos/p1`]).toMatchObject({
      lugar: 'Campo 3',
      jornada: 4,
      hora_concentracion: null,
      sistema_juego_uid: null,
      cambio_importante_en: SERVER_TIMESTAMP,
    });
    expect(w[`set:${C}/agenda/partido_p1`]).toMatchObject({
      evento_tipo: 'partido',
      fecha_fin: ts(new Date(2026, 2, 14, 11, 30)),
      creado_por: 'u-coach',
    });
    expect(w[`set:${C}/auditoria`]).toMatchObject({
      resumen: 'Infantil A · CD Rival · Campo 2 → Campo 3',
    });
    // La convocatoria guarda una copia del lugar del evento.
    expect(w[`update:${C}/convocatorias/conv-1`]).toMatchObject({ lugar: 'Campo 3' });
  });

  it('un evento que ya no está programado (o no existe) da conflicto', async () => {
    store[`${C}/entrenamientos/e1`] = { ...entrenamiento, estado: 'cancelado' };
    nextTransaction(store);
    await expect(
      actualizarEntrenamiento('c', 'u', 'e1', cambios, { inicio, fin }, 'X'),
    ).rejects.toMatchObject({ code: 'conflict' });
    nextTransaction(store);
    await expect(
      cancelarEvento('c', 'u', 'partido', 'no-existe', 'Lluvia', 'X'),
    ).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('cancelación', () => {
  it('estado cancelado con motivo, agenda liberada y auditoría', async () => {
    const tx = nextTransaction(store);
    await cancelarEvento('c', 'u-coach', 'entrenamiento', 'e1', '  Lluvia ', 'Infantil A');
    const w = writesOf(tx);
    expect(w[`update:${C}/entrenamientos/e1`]).toMatchObject({
      estado: 'cancelado',
      motivo_cancelacion: 'Lluvia',
      actualizado_por: 'u-coach',
    });
    expect(w[`update:${C}/agenda/entrenamiento_e1`]).toMatchObject({ cancelado: true });
    expect(w[`set:${C}/auditoria`]).toMatchObject({
      accion: 'cancelacion_evento',
      entidad: 'entrenamiento',
      resumen: 'Infantil A · 2026-03-12 18:00 · Lluvia',
    });
  });

  it('cancela un partido (agenda con la duración del partido) y su convocatoria', async () => {
    const tx = nextTransaction(store);
    await cancelarEvento('c', 'u-coach', 'partido', 'p1', 'Campo impracticable', 'Infantil A');
    const w = writesOf(tx);
    expect(w[`set:${C}/agenda/partido_p1`]).toMatchObject({
      cancelado: true,
      fecha_fin: ts(new Date(2026, 2, 14, 11, 20)),
    });
    expect(w[`update:${C}/convocatorias/conv-1`]).toMatchObject({ estado: 'cancelada' });
  });

  it('una convocatoria ya cancelada no se toca', async () => {
    store[`${C}/convocatorias/conv-1`] = {
      ...store[`${C}/convocatorias/conv-1`],
      estado: 'cancelada',
    };
    const tx = nextTransaction(store);
    await cancelarEvento('c', 'u-coach', 'partido', 'p1', 'Lluvia', 'Infantil A');
    expect(writesOf(tx)).not.toHaveProperty(`update:${C}/convocatorias/conv-1`);
  });
});

describe('series (BL-11)', () => {
  /** Serie s1: martes 10, 17 y 24 de marzo (el 17, con convocatoria publicada) y el 31 jugado. */
  const sem = (d: number, extra: Record<string, unknown> = {}) => ({
    ...entrenamiento,
    fecha_inicio: new Date(2026, 2, d, 18),
    fecha_fin: new Date(2026, 2, d, 19, 30),
    serie_uid: 's1',
    ...extra,
  });
  beforeEach(() => {
    store[`${C}/entrenamientos/s1`] = sem(10);
    store[`${C}/agenda/entrenamiento_s1`] = { evento_uid: 's1', ...seeded };
    store[`${C}/entrenamientos/s1-002`] = sem(17, {
      convocatoria_uid: 'entrenamiento_s1-002',
      titulo: 'Porteros',
    });
    store[`${C}/agenda/entrenamiento_s1-002`] = { evento_uid: 's1-002', ...seeded };
    store[`${C}/convocatorias/entrenamiento_s1-002`] = {
      estado: 'publicada',
      fecha_evento: new Date(2026, 2, 17, 18),
      lugar: 'Campo 1',
      ...seeded,
    };
    store[`${C}/entrenamientos/s1-003`] = sem(24);
    store[`${C}/entrenamientos/s1-004`] = sem(31, { estado: 'finalizado' });
    store[`${C}/entrenamientos/otra`] = sem(26, { serie_uid: 's2' });
  });

  it('carga la serie por equipo y serie (igualdades que las reglas pueden evaluar)', async () => {
    const r = await cargarSerie('c', 'eq-1', 's1');
    expect(r.map((e) => e.uid).sort()).toEqual(['s1', 's1-002', 's1-003', 's1-004']);
    const q = vi.mocked(getDocs).mock.calls[0]?.[0] as unknown as {
      ref: { path: string };
      constraints: { field: string; op: string; value: unknown }[];
    };
    expect(q.ref.path).toBe(`${C}/entrenamientos`);
    expect(q.constraints).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'equipo_uid', op: '==', value: 'eq-1' }),
        expect.objectContaining({ field: 'serie_uid', op: '==', value: 's1' }),
      ]),
    );
  });

  describe('editar este y los siguientes', () => {
    const cambios = {
      dias: 1,
      horario: { inicio: new Date(2026, 0, 1, 17), fin: new Date(2026, 0, 1, 18, 30) },
      lugar: 'Campo 2',
      descripcion: 'Rondos',
    };

    it('a cada uno, los cambios en su día; la agenda y la convocatoria, al día', async () => {
      const tx = nextTransaction(store);
      const r = await actualizarSerieEntrenamientos(
        'c',
        'u-coach',
        ['s1', 's1-002', 's1-003'],
        cambios,
        'Infantil A',
      );
      expect(r).toEqual({ actualizados: 3, cambiosImportantes: 1 });
      const w = writesOf(tx);
      expect(w[`update:${C}/entrenamientos/s1`]).toMatchObject({
        fecha_inicio: ts(new Date(2026, 2, 11, 17)),
        fecha_fin: ts(new Date(2026, 2, 11, 18, 30)),
        lugar: 'Campo 2',
        titulo: 'Táctica',
        descripcion: 'Rondos',
        actualizado_por: 'u-coach',
      });
      expect(w[`update:${C}/entrenamientos/s1`]).not.toHaveProperty('cambio_importante_en');
      // El segundo conserva su título; con la convocatoria publicada es un cambio de última hora.
      expect(w[`update:${C}/entrenamientos/s1-002`]).toMatchObject({
        fecha_inicio: ts(new Date(2026, 2, 18, 17)),
        titulo: 'Porteros',
        cambio_importante_en: SERVER_TIMESTAMP,
      });
      expect(w[`update:${C}/convocatorias/entrenamiento_s1-002`]).toMatchObject({
        fecha_evento: ts(new Date(2026, 2, 18, 17)),
        lugar: 'Campo 2',
      });
      expect(w[`set:${C}/auditoria`]).toMatchObject({
        accion: 'cambio_ultima_hora',
        entidad_uid: 's1-002',
        resumen:
          'Infantil A · Porteros · 2026-03-17 18:00 → 2026-03-18 17:00 · fin 2026-03-17 19:30 → 2026-03-18 18:30 · Campo 1 → Campo 2',
      });
      // El tercero no tenía agenda: se crea.
      expect(w[`set:${C}/agenda/entrenamiento_s1-003`]).toMatchObject({
        fecha_inicio: ts(new Date(2026, 2, 25, 17)),
        cancelado: false,
      });
    });

    it('se salta los que ya no están programados o no son de la serie', async () => {
      store[`${C}/entrenamientos/s1-003`] = sem(24, { estado: 'cancelado' });
      const tx = nextTransaction(store);
      const r = await actualizarSerieEntrenamientos(
        'c',
        'u-coach',
        ['s1', 's1-003', 's1-004', 'otra', 'no-existe'],
        cambios,
        'Infantil A',
      );
      expect(r.actualizados).toBe(1);
      const editados = Object.keys(writesOf(tx)).filter((k) => k.includes('/entrenamientos/'));
      expect(editados).toEqual([`update:${C}/entrenamientos/s1`]);
    });

    it('si el elegido ya no está programado, conflicto y nada escrito', async () => {
      store[`${C}/entrenamientos/s1`] = sem(10, { estado: 'cancelado' });
      const tx = nextTransaction(store);
      await expect(
        actualizarSerieEntrenamientos('c', 'u', ['s1', 's1-002'], cambios, 'X'),
      ).rejects.toMatchObject({ code: 'conflict' });
      expect(writesOf(tx)).toEqual({});
    });
  });

  describe('cancelar este y los siguientes', () => {
    it('todos cancelados con el mismo motivo y la marca de la serie; una sola auditoría', async () => {
      const tx = nextTransaction(store);
      const n = await cancelarSerie(
        'c',
        'u-coach',
        ['s1', 's1-002', 's1-003'],
        ' Fin de temporada ',
        'Infantil A',
      );
      expect(n).toBe(3);
      const w = writesOf(tx);
      const marca = {
        desde_uid: 's1',
        desde: ts(new Date(2026, 2, 10, 18)),
        total: 3,
      };
      for (const uid of ['s1', 's1-002', 's1-003']) {
        expect(w[`update:${C}/entrenamientos/${uid}`]).toMatchObject({
          estado: 'cancelado',
          motivo_cancelacion: 'Fin de temporada',
          cancelacion_serie: marca,
        });
      }
      expect(w[`update:${C}/agenda/entrenamiento_s1-002`]).toMatchObject({ cancelado: true });
      expect(w[`set:${C}/agenda/entrenamiento_s1-003`]).toMatchObject({ cancelado: true });
      expect(w[`update:${C}/convocatorias/entrenamiento_s1-002`]).toMatchObject({
        estado: 'cancelada',
      });
      const auditorias = vi
        .mocked(tx.set)
        .mock.calls.filter(([ref]) => (ref as { path: string }).path.includes('auditoria'));
      expect(auditorias).toHaveLength(1);
      expect(w[`set:${C}/auditoria`]).toMatchObject({
        accion: 'cancelacion_evento',
        entidad: 'entrenamiento',
        entidad_uid: 's1',
        resumen:
          'Infantil A · Táctica · 2026-03-10 18:00 → 2026-03-24 18:00 (3) · Fin de temporada',
      });
    });

    it('si solo queda el elegido, es una cancelación normal (sin marca de serie)', async () => {
      store[`${C}/entrenamientos/s1-002`] = sem(17, { estado: 'cancelado' });
      store[`${C}/entrenamientos/s1-003`] = sem(24, { estado: 'en_curso' });
      const tx = nextTransaction(store);
      const n = await cancelarSerie('c', 'u-coach', ['s1', 's1-002', 's1-003'], 'Lluvia', 'X');
      expect(n).toBe(1);
      const w = writesOf(tx);
      expect(w[`update:${C}/entrenamientos/s1`]).toMatchObject({ estado: 'cancelado' });
      expect(w[`update:${C}/entrenamientos/s1`]).not.toHaveProperty('cancelacion_serie');
      expect(w).not.toHaveProperty(`update:${C}/entrenamientos/s1-003`);
    });

    it('si el elegido ya no está programado, conflicto', async () => {
      store[`${C}/entrenamientos/s1`] = sem(10, { estado: 'finalizado' });
      nextTransaction(store);
      await expect(cancelarSerie('c', 'u', ['s1', 's1-002'], 'Lluvia', 'X')).rejects.toMatchObject({
        code: 'conflict',
      });
    });
  });
});
