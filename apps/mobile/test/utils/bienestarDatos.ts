/**
 * Bienestar y salud de prueba (Fase 6), coherentes con `eventosDatos.ts` (entrenamiento `e-1`
 * de Infantil A, martes 10-mar 18:00–19:30) y `coordinadorDatos.ts` (Ana, Luis y Marta).
 * `bienestarServiceMock` y `saludServiceMock` sustituyen a sus servicios.
 */
import { vi } from 'vitest';

import type { Bienestar, FaseMenstrual, Salud, SeguimientoSalud } from '../../src/models';

const audit = {
  creado_en: new Date(2026, 2, 10, 8),
  creado_por: 'u-ana',
  actualizado_en: new Date(2026, 2, 10, 8),
  actualizado_por: 'u-ana',
  eliminado_en: null,
  eliminado_por: null,
};

export function pre(jugador: string, evento: string, valores: Partial<Bienestar> = {}): Bienestar {
  return {
    ...audit,
    uid: `${evento}_${jugador}_pre`,
    jugador_uid: jugador,
    equipo_uid: 'eq-1',
    evento_tipo: 'entrenamiento',
    evento_uid: evento,
    fase: 'pre',
    fecha: new Date(2026, 2, 10, 18),
    calidad_sueno: 8,
    estres: 2,
    fatiga: 3,
    dolor_muscular: 2,
    ...valores,
  } as Bienestar;
}

export function post(jugador: string, evento: string, rpe: number, duracion = 90): Bienestar {
  return {
    ...audit,
    uid: `${evento}_${jugador}_post`,
    jugador_uid: jugador,
    equipo_uid: 'eq-1',
    evento_tipo: 'entrenamiento',
    evento_uid: evento,
    fase: 'post',
    fecha: new Date(2026, 2, 10, 18),
    rpe,
    duracion_min: duracion,
  };
}

function incidencia(uid: string, jugador: string, extra: Partial<Salud> = {}): Salud {
  return {
    ...audit,
    uid,
    jugador_uid: jugador,
    equipo_uid: 'eq-1',
    tipo: 'lesion',
    zona: 'tobillo_der',
    gravedad: 'moderada',
    fecha_inicio: new Date(2026, 2, 1),
    estado: 'activa',
    reportado_por: 'p-coach',
    revisada: true,
    ...extra,
  };
}

function base() {
  const registros: Bienestar[] = [];
  const ciclos: Record<string, FaseMenstrual> = {};
  const salud: Salud[] = [
    incidencia('s1', 'p-marta'),
    incidencia('s2', 'p-ana', {
      tipo: 'molestia',
      // Escrita antes de la lista de zonas (BL-15): se ve tal cual.
      zona: 'Rodilla',
      gravedad: 'leve',
      revisada: false,
      reportado_por: 'p-ana',
    }),
    incidencia('s3', 'p-luis', { estado: 'alta', fecha_alta: new Date(2026, 2, 5) }),
  ];
  const seguimiento: Record<string, SeguimientoSalud[]> = {
    s1: [
      {
        ...audit,
        uid: 'g1',
        fecha: new Date(2026, 2, 3),
        nota: 'Hielo y reposo',
        progreso_pct: 20,
        registrado_por: 'p-coach',
      },
      {
        ...audit,
        uid: 'g2',
        fecha: new Date(2026, 2, 8),
        nota: 'Carrera suave',
        progreso_pct: 60,
        registrado_por: 'p-coach',
      },
    ],
  };
  /** Lesionados del club según su resumen de disponibilidad (BL-14). */
  const lesionadosClub: string[] = [];
  return { registros, ciclos, salud, seguimiento, lesionadosClub };
}

export const bienDatos = base();

export function resetBienestar(): void {
  Object.assign(bienDatos, base());
}

const despues = <T>(valor: () => T, onData: (v: T) => void) => {
  const timer = setTimeout(() => onData(valor()), 0);
  return () => clearTimeout(timer);
};

export const bienestarServiceMock = {
  subscribeFormulario: vi.fn(
    (
      _c: string,
      evento: string,
      jugador: string,
      fase: string,
      onData: (b: Bienestar | null) => void,
    ) =>
      despues(
        () => bienDatos.registros.find((r) => r.uid === `${evento}_${jugador}_${fase}`) ?? null,
        onData,
      ),
  ),
  subscribeCiclo: vi.fn(
    (_c: string, evento: string, jugador: string, onData: (c: unknown) => void) =>
      despues(() => {
        const fase = bienDatos.ciclos[`${evento}_${jugador}`];
        return fase
          ? {
              uid: 'ciclo',
              jugador_uid: jugador,
              equipo_uid: 'eq-1',
              evento_uid: evento,
              fase_menstrual: fase,
            }
          : null;
      }, onData),
  ),
  subscribeBienestarEvento: vi.fn(
    (_c: string, _e: string, evento: string, onData: (b: Bienestar[]) => void) =>
      despues(() => bienDatos.registros.filter((r) => r.evento_uid === evento), onData),
  ),
  cargarBienestarEquipo: vi.fn(async () => bienDatos.registros),
  cargarCiclos: vi.fn(async (_c: string, evento: string, jugadores: string[]) => {
    const out = new Map<string, FaseMenstrual>();
    for (const j of jugadores) {
      const fase = bienDatos.ciclos[`${evento}_${j}`];
      if (fase) out.set(j, fase);
    }
    return out;
  }),
  guardarFormulario: vi.fn(async () => undefined),
};

export const saludServiceMock = {
  subscribeSaludSinRevisar: vi.fn(() => vi.fn()),
  subscribeSaludEquipos: vi.fn(
    (_c: string, alcance: string[] | 'all', onData: (s: Salud[]) => void) =>
      despues(
        () => bienDatos.salud.filter((s) => alcance === 'all' || alcance.includes(s.equipo_uid)),
        onData,
      ),
  ),
  subscribeSaludJugadores: vi.fn((_c: string, jugadores: string[], onData: (s: Salud[]) => void) =>
    despues(() => bienDatos.salud.filter((s) => jugadores.includes(s.jugador_uid)), onData),
  ),
  subscribeIncidencia: vi.fn((_c: string, id: string, onData: (s: Salud | null) => void) =>
    despues(() => bienDatos.salud.find((s) => s.uid === id) ?? null, onData),
  ),
  subscribeSeguimiento: vi.fn((_c: string, id: string, onData: (s: SeguimientoSalud[]) => void) =>
    despues(() => bienDatos.seguimiento[id] ?? [], onData),
  ),
  /** Resumen de disponibilidad (BL-14): lesionados del club, también de otros equipos. */
  cargarLesionadosClub: vi.fn(async () => [...bienDatos.lesionadosClub]),
  nuevoIdSalud: vi.fn(() => 'salud-nueva'),
  reportarIncidencia: vi.fn(async () => 'nuevo'),
  guardarIncidencia: vi.fn(async () => 'nuevo'),
  revisarIncidencia: vi.fn(async () => undefined),
  darAlta: vi.fn(async () => undefined),
  anadirSeguimiento: vi.fn(async () => undefined),
};
