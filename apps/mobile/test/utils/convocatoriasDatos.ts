/**
 * Convocatorias, respuestas y asistencia de prueba (Fase 5), coherentes con `eventosDatos.ts`
 * y `coordinadorDatos.ts`. `partido_p-1` (Infantil A vs CD Rival, sábado 14-mar) convoca a
 * Ana (pendiente), Luis (confirmado) y, de Alevín A, a Otro (rechazó por lesión).
 *
 * `convocatoriasServiceMock` y `asistenciaServiceMock` sustituyen a sus servicios: las
 * lecturas responden de forma asíncrona con estos datos y las escrituras son `vi.fn`.
 */
import { vi } from 'vitest';

import { resumenAsistencia, type FilaAsistencia } from '../../src/domain/convocatorias/asistencia';
import type {
  Asistencia,
  Convocatoria,
  RespuestaConvocatoria,
  Salud,
  Sancion,
} from '../../src/models';

const audit = {
  creado_en: new Date(2026, 2, 1),
  creado_por: 'u-1',
  actualizado_en: new Date(2026, 2, 1),
  actualizado_por: 'u-1',
  eliminado_en: null,
  eliminado_por: null,
};

function respuesta(
  jugador: string,
  estado: RespuestaConvocatoria['estado'],
  extra: Partial<RespuestaConvocatoria> = {},
): RespuestaConvocatoria {
  return {
    ...audit,
    uid: jugador,
    equipo_uid: 'eq-1',
    jugador_uid: jugador,
    estado,
    respondido_por: estado === 'pendiente' ? null : jugador,
    respondido_en: estado === 'pendiente' ? null : new Date(2026, 2, 8, 20),
    ...extra,
  };
}

function base() {
  const convocatorias: Record<string, Convocatoria> = {
    'partido_p-1': {
      ...audit,
      uid: 'partido_p-1',
      evento_tipo: 'partido',
      evento_uid: 'p-1',
      equipo_uid: 'eq-1',
      temporada_uid: '2025-26',
      titulo: 'CD Rival',
      mensaje: 'Llevad las dos equipaciones',
      fecha_evento: new Date(2026, 2, 14, 10),
      lugar: 'Campo 1 · Polideportivo',
      estado: 'publicada',
      jugadores_uids: ['p-ana', 'p-luis'],
      jugadores_externos_uids: ['p-otro'],
      cierre_respuestas_en: new Date(2026, 2, 13, 20),
      publicada_en: new Date(2026, 2, 8, 12),
      notificacion_fallida_uids: [],
    },
  };
  const respuestas: Record<string, RespuestaConvocatoria[]> = {
    'partido_p-1': [
      respuesta('p-ana', 'pendiente'),
      respuesta('p-luis', 'confirmada'),
      respuesta('p-otro', 'rechazada', { motivo: 'lesion', comentario: 'Tobillo' }),
    ],
  };
  const asistencias: Record<string, Asistencia[]> = {};
  const salud: Salud[] = [];
  const sanciones: Sancion[] = [];
  /** Respuestas y asistencia del evento anterior (indicador «faltó al anterior»). */
  const anterior: { respuestas: RespuestaConvocatoria[]; asistencias: Asistencia[] } = {
    respuestas: [],
    asistencias: [],
  };
  /** Lesionados del club según su resumen de disponibilidad, también de otros equipos (BL-14). */
  const lesionados: string[] = [];
  return { convocatorias, respuestas, asistencias, salud, sanciones, anterior, lesionados };
}

export const convDatos = base();

export function resetConvocatorias(): void {
  Object.assign(convDatos, base());
}

export function asistencia(
  jugador: string,
  estado: Asistencia['estado'],
  extra: Partial<Asistencia> = {},
): Asistencia {
  return {
    ...audit,
    uid: jugador,
    equipo_uid: 'eq-1',
    estado,
    registrado_por: 'p-coach',
    registrado_en: new Date(2026, 2, 10, 19, 45),
    ...extra,
  };
}

const despues = <T>(valor: () => T, onData: (v: T) => void) => {
  const timer = setTimeout(() => onData(valor()), 0);
  return () => clearTimeout(timer);
};

const VISIBLES = ['publicada', 'cerrada', 'cancelada'];

export const convocatoriasServiceMock = {
  subscribeConvocatoria: vi.fn((_c: string, id: string, onData: (c: Convocatoria | null) => void) =>
    despues(() => convDatos.convocatorias[id] ?? null, onData),
  ),
  subscribeRespuestas: vi.fn(
    (_c: string, id: string, onData: (r: RespuestaConvocatoria[]) => void) =>
      despues(() => convDatos.respuestas[id] ?? [], onData),
  ),
  subscribeRespuesta: vi.fn(
    (_c: string, id: string, jugador: string, onData: (r: RespuestaConvocatoria | null) => void) =>
      despues(
        () => (convDatos.respuestas[id] ?? []).find((r) => r.uid === jugador) ?? null,
        onData,
      ),
  ),
  subscribeMisConvocatorias: vi.fn(
    (_c: string, jugadores: string[], _desde: Date, onData: (c: Convocatoria[]) => void) =>
      despues(
        () =>
          Object.values(convDatos.convocatorias).filter(
            (c) =>
              VISIBLES.includes(c.estado) &&
              [...c.jugadores_uids, ...c.jugadores_externos_uids].some((u) =>
                jugadores.includes(u),
              ),
          ),
        onData,
      ),
  ),
  cargarContextoEquipo: vi.fn(async () => ({
    salud: convDatos.salud,
    sanciones: convDatos.sanciones,
    lesionados: [...convDatos.lesionados],
  })),
  cargarRespuestasYAsistencia: vi.fn(async () => convDatos.anterior),
  guardarConvocatoria: vi.fn(
    async (
      _c: string,
      _a: string,
      datos: {
        evento_tipo: string;
        evento_uid: string;
        jugadores_uids: string[];
        jugadores_externos_uids: string[];
      },
      opciones: { publicar: boolean },
    ) => {
      const id = `${datos.evento_tipo}_${datos.evento_uid}`;
      const previa = convDatos.convocatorias[id];
      const estado = opciones.publicar || previa?.estado === 'publicada' ? 'publicada' : 'borrador';
      return {
        convId: id,
        estado,
        nuevas:
          estado === 'publicada' && !previa
            ? [...datos.jugadores_uids, ...datos.jugadores_externos_uids]
            : [],
      };
    },
  ),
  cancelarConvocatoria: vi.fn(async () => undefined),
  cerrarConvocatoria: vi.fn(async () => undefined),
  responderConvocatoria: vi.fn(async () => ({ incidencia: false })),
  recordarPendientes: vi.fn(async (_c: string, _conv: string) => ({
    pendientes: 1,
    notificados: 1,
  })),
};

export const asistenciaServiceMock = {
  subscribeAsistencias: vi.fn(
    (_c: string, _tipo: string, evento: string, onData: (a: Asistencia[]) => void) =>
      despues(() => convDatos.asistencias[evento] ?? [], onData),
  ),
  subscribeAsistenciaJugador: vi.fn(
    (
      _c: string,
      _tipo: string,
      evento: string,
      jugador: string,
      onData: (a: Asistencia | null) => void,
    ) =>
      despues(
        () => (convDatos.asistencias[evento] ?? []).find((a) => a.uid === jugador) ?? null,
        onData,
      ),
  ),
  guardarAsistencia: vi.fn(async (_c: string, params: { filas: FilaAsistencia[] }) => ({
    resumen: resumenAsistencia(params.filas),
    lesiones: [],
  })),
};
