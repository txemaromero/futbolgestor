/**
 * Eventos de prueba para las pantallas del calendario (Fase 4), coherentes con
 * `coordinadorDatos.ts` (temporada activa 2025-26, equipos eq-1 Infantil A y eq-2 Alevín A,
 * eq-old de 2024-25, recurso r-1 «Campo 1»). «Hoy» en los tests es el martes 10-mar-2026 a las
 * 9:00 (`HOY`, con `vi.setSystemTime`).
 *
 * `eventosServiceMock` sustituye a `src/services/eventos.service`: las lecturas filtran estos
 * datos por alcance y rango y responden de forma asíncrona; las escrituras son `vi.fn`.
 */
import { vi } from 'vitest';

import { cargarPorTramos } from '../../src/domain/eventos/historial';
import type { AgendaEvento, Entrenamiento, EventoTipo, Partido } from '../../src/models';

export const HOY = new Date(2026, 2, 10, 9);

const audit = {
  creado_en: new Date(2026, 0, 1),
  creado_por: 'u-1',
  actualizado_en: new Date(2026, 0, 1),
  actualizado_por: 'u-1',
  eliminado_en: null,
  eliminado_por: null,
};

function entreno(
  uid: string,
  equipo: string,
  inicio: Date,
  minutos: number,
  extra: Partial<Entrenamiento> = {},
): Entrenamiento {
  return {
    ...audit,
    uid,
    equipo_uid: equipo,
    temporada_uid: '2025-26',
    fecha_inicio: inicio,
    fecha_fin: new Date(inicio.getTime() + minutos * 60_000),
    lugar: 'Campo 1 · Polideportivo',
    recurso_uids: ['r-1'],
    estado: 'programado',
    ...extra,
  };
}

function partido(uid: string, equipo: string, inicio: Date, extra: Partial<Partido> = {}): Partido {
  return {
    ...audit,
    uid,
    equipo_uid: equipo,
    temporada_uid: '2025-26',
    rival: 'CD Rival',
    condicion: 'local',
    fecha_inicio: inicio,
    lugar: 'Campo 1 · Polideportivo',
    recurso_uids: ['r-1'],
    competicion: 'liga',
    jornada: 20,
    configuracion: { partes: 2, minutos_por_parte: 45 },
    estado: 'programado',
    parte_actual: 0,
    reloj: { segundos_pausados: 0 },
    marcador: { propio: 0, rival: 0 },
    alineacion: [],
    asistencia_validada: false,
    acta_cerrada: false,
    ...extra,
  };
}

function base() {
  const entrenamientos: Entrenamiento[] = [
    entreno('e-1', 'eq-1', new Date(2026, 2, 10, 18), 90, {
      titulo: 'Táctica',
      descripcion: 'Salida de balón',
    }),
    entreno('e-2', 'eq-2', new Date(2026, 2, 10, 18, 30), 90),
    entreno('e-cancel', 'eq-1', new Date(2026, 2, 12, 18), 90, {
      estado: 'cancelado',
      motivo_cancelacion: 'Lluvia',
    }),
    entreno('e-pasado', 'eq-1', new Date(2026, 2, 3, 18), 90, { estado: 'finalizado' }),
    entreno('e-old', 'eq-old', new Date(2025, 2, 4, 18), 90, {
      temporada_uid: '2024-25',
      estado: 'finalizado',
    }),
  ];
  const partidos: Partido[] = [
    partido('p-1', 'eq-1', new Date(2026, 2, 14, 10), {
      hora_concentracion: new Date(2026, 2, 14, 9, 15),
      sistema_juego_uid: 's-1',
    }),
    partido('p-vivo', 'eq-1', new Date(2026, 2, 10, 8, 30), {
      rival: 'Vecinos CF',
      estado: 'en_curso',
    }),
    partido('p-final', 'eq-1', new Date(2026, 2, 7, 10), {
      rival: 'Atlético Sur',
      estado: 'finalizado',
      marcador: { propio: 3, rival: 1 },
    }),
  ];
  const agenda: AgendaEvento[] = [
    {
      ...audit,
      uid: 'entrenamiento_e-2',
      evento_tipo: 'entrenamiento',
      evento_uid: 'e-2',
      equipo_uid: 'eq-2',
      temporada_uid: '2025-26',
      fecha_inicio: new Date(2026, 2, 10, 18, 30),
      fecha_fin: new Date(2026, 2, 10, 20),
      recurso_uids: ['r-1'],
      cancelado: false,
    },
  ];
  return { entrenamientos, partidos, agenda };
}

export const eventosDatos = base();

export function resetEventos(): void {
  Object.assign(eventosDatos, base());
}

/**
 * Serie semanal de Infantil A (BL-11): miércoles 11, 18 y 25 de marzo y 1 de abril (cancelado),
 * de 18:00 a 19:30, más los entrenamientos que se pasen. Se añade a los datos del test.
 */
export function conSerie(extra: Entrenamiento[] = []): Entrenamiento[] {
  const serie = [
    entreno('ser', 'eq-1', new Date(2026, 2, 11, 18), 90, { serie_uid: 'ser', titulo: 'Técnica' }),
    entreno('ser-002', 'eq-1', new Date(2026, 2, 18, 18), 90, {
      serie_uid: 'ser',
      titulo: 'Técnica',
    }),
    entreno('ser-003', 'eq-1', new Date(2026, 2, 25, 18), 90, {
      serie_uid: 'ser',
      titulo: 'Técnica',
    }),
    entreno('ser-004', 'eq-1', new Date(2026, 3, 1, 18), 90, {
      serie_uid: 'ser',
      estado: 'cancelado',
    }),
    ...extra,
  ];
  eventosDatos.entrenamientos.push(...serie);
  return serie;
}

/** Un entrenamiento de prueba (para añadir a una serie). */
export { entreno as entrenamientoDePrueba };

type Alcance = readonly string[] | 'all';

function enRango<T extends { equipo_uid: string; fecha_inicio: Date }>(
  lista: readonly T[],
  alcance: Alcance,
  desde: Date,
  hasta: Date,
): T[] {
  return lista.filter(
    (e) =>
      (alcance === 'all' || alcance.includes(e.equipo_uid)) &&
      e.fecha_inicio >= desde &&
      e.fecha_inicio < hasta,
  );
}

function rango(
  alcance: Alcance,
  desde: Date,
  hasta: Date,
  tipos: readonly EventoTipo[] = ['entrenamiento', 'partido'],
) {
  return {
    entrenamientos: tipos.includes('entrenamiento')
      ? enRango(eventosDatos.entrenamientos, alcance, desde, hasta)
      : [],
    partidos: tipos.includes('partido')
      ? enRango(eventosDatos.partidos, alcance, desde, hasta)
      : [],
  };
}

export const eventosServiceMock = {
  subscribeEventos: vi.fn(
    (
      _c: string,
      alcance: Alcance,
      desde: Date,
      hasta: Date,
      onData: (e: ReturnType<typeof rango>) => void,
    ) => {
      const timer = setTimeout(() => onData(rango(alcance, desde, hasta)), 0);
      return () => clearTimeout(timer);
    },
  ),
  cargarEventos: vi.fn(
    async (_c: string, alcance: Alcance, desde: Date, hasta: Date, tipos?: EventoTipo[]) =>
      rango(alcance, desde, hasta, tipos),
  ),
  /** Por tramos, como el servicio (`cargarPorTramos` real sobre estos datos). */
  cargarTramoHistorial: vi.fn(
    async (_c: string, alcance: Alcance, tipos: EventoTipo[], desde: Date, hasta: Date) => {
      const { lotes, siguiente } = await cargarPorTramos(
        async (t) => rango(alcance, t.inicio, t.fin, tipos),
        (l) => l.entrenamientos.length + l.partidos.length,
        desde,
        hasta,
      );
      return {
        entrenamientos: lotes.flatMap((l) => l.entrenamientos),
        partidos: lotes.flatMap((l) => l.partidos),
        siguiente,
      };
    },
  ),
  subscribeEvento: vi.fn(
    (
      _c: string,
      tipo: string,
      uid: string,
      onData: (e: Entrenamiento | Partido | null) => void,
    ) => {
      const lista: (Entrenamiento | Partido)[] =
        tipo === 'partido' ? eventosDatos.partidos : eventosDatos.entrenamientos;
      const timer = setTimeout(() => onData(lista.find((e) => e.uid === uid) ?? null), 0);
      return () => clearTimeout(timer);
    },
  ),
  cargarAgenda: vi.fn(async () => eventosDatos.agenda),
  nuevoIdEvento: vi.fn(() => 'nuevo'),
  idsSerie: (base: string, n: number) =>
    Array.from({ length: n }, (_, i) =>
      i === 0 ? base : `${base}-${String(i + 1).padStart(3, '0')}`,
    ),
  crearEntrenamientos: vi.fn(
    async (_c: string, _a: string, _d: unknown, _i: unknown, ids: string[]) => ids,
  ),
  crearPartido: vi.fn(async (_c: string, _a: string, _d: unknown, id: string) => id),
  actualizarEntrenamiento: vi.fn(async () => ({ cambioImportante: false })),
  actualizarPartido: vi.fn(async () => ({ cambioImportante: false })),
  cancelarEvento: vi.fn(async () => undefined),
  cargarSerie: vi.fn(async (_c: string, equipo: string, serie: string) =>
    eventosDatos.entrenamientos.filter((e) => e.equipo_uid === equipo && e.serie_uid === serie),
  ),
  actualizarSerieEntrenamientos: vi.fn(async (_c: string, _a: string, uids: string[]) => ({
    actualizados: uids.length,
    cambiosImportantes: 0,
  })),
  cancelarSerie: vi.fn(async (_c: string, _a: string, uids: string[]) => uids.length),
};
