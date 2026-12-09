/**
 * Partido en vivo de prueba (Fase 7), coherente con `eventosDatos.ts` (partido `p-1` de
 * Infantil A, sábado 14-mar 10:00, y `p-vivo`, hoy 8:30) y `coordinadorDatos.ts`. Para la
 * alineación usa un equipo F7 con nueve jugadores (`j1`…`j9`, dorsal = número).
 * `partidoServiceMock` y `relojServiceMock` sustituyen a sus servicios; `emitirIncidencias`
 * simula una actualización en tiempo real.
 */
import { vi } from 'vitest';

import { sistemasPredefinidos } from '../../src/domain/coordinador/sistemas';
import type { EntradaAlineacion, Incidencia, Persona, SistemaJuego } from '../../src/models';

const audit = {
  creado_en: new Date(2026, 2, 10, 8),
  creado_por: 'u-coach',
  actualizado_en: new Date(2026, 2, 10, 8),
  actualizado_por: 'u-coach',
  eliminado_en: null,
  eliminado_por: null,
};

export const PLANTILLA = ['j1', 'j2', 'j3', 'j4', 'j5', 'j6', 'j7', 'j8', 'j9'];

export function jugadoresF7(): Persona[] {
  return PLANTILLA.map((uid, i) => ({
    ...audit,
    uid,
    nombre: `Jugador${i + 1}`,
    apellidos: 'Prueba',
    roles: ['jugador'],
    estado: 'activo',
    bloqueado: false,
    numero_camiseta: i + 1,
    familiares_uids: [],
    tutelados_uids: [],
  })) as unknown as Persona[];
}

const semilla = sistemasPredefinidos().find((s) => s.data.nombre === '1-3-2-1');

export const SISTEMA_F7: SistemaJuego = {
  ...audit,
  uid: 's-f7',
  ...(semilla?.data as Omit<SistemaJuego, 'uid' | keyof typeof audit>),
};

/** Los siete primeros, titulares en orden; el resto, reservas. */
export function alineacionF7(titulares = 7): EntradaAlineacion[] {
  return PLANTILLA.map((uid, i) => ({
    jugador_uid: uid,
    numero_camiseta: i + 1,
    posicion: SISTEMA_F7.posiciones[i]?.posicion ?? 'mediocentro',
    es_titular: i < titulares,
    orden: i < titulares ? i : i - titulares,
  }));
}

let n = 0;
export function incidencia(extra: Partial<Incidencia>): Incidencia {
  n += 1;
  return {
    ...audit,
    uid: `inc-${n}`,
    equipo_uid: 'eq-1',
    tipo: 'gol',
    equipo: 'propio',
    parte: 1,
    minuto: 10,
    minuto_anadido: 0,
    anulada: false,
    registrado_por: 'p-coach',
    registrado_en: new Date(2026, 2, 10, 8, 30 + n),
    ...extra,
  };
}

function base() {
  return { incidencias: {} as Record<string, Incidencia[]> };
}

export const partDatos = base();
const oyentes = new Map<string, (i: Incidencia[]) => void>();

export function resetPartido(): void {
  Object.assign(partDatos, base());
  oyentes.clear();
}

/** Nueva lista de incidencias para los que escuchan ese partido. */
export function emitirIncidencias(partidoUid: string, lista: Incidencia[]): void {
  partDatos.incidencias[partidoUid] = lista;
  oyentes.get(partidoUid)?.(lista);
}

export const partidoServiceMock = {
  subscribeIncidencias: vi.fn(
    (_c: string, partidoUid: string, onData: (i: Incidencia[]) => void) => {
      oyentes.set(partidoUid, onData);
      const timer = setTimeout(() => onData(partDatos.incidencias[partidoUid] ?? []), 0);
      return () => {
        clearTimeout(timer);
        oyentes.delete(partidoUid);
      };
    },
  ),
  guardarPreparacion: vi.fn(async () => undefined),
  guardarConfiguracion: vi.fn(async () => undefined),
  aplicarAccion: vi.fn(async () => undefined),
  registrarIncidencia: vi.fn(async () => 'nueva'),
  anularIncidencia: vi.fn(async () => undefined),
  corregirMinutoIncidencia: vi.fn(async () => undefined),
  cerrarActa: vi.fn(async () => ({ sanciones: 1, descuentos: 0 })),
  anularConActaCerrada: vi.fn(async () => ({ estadisticas: 2, sanciones: 1 })),
};

export const relojServiceMock = {
  medirDesfaseReloj: vi.fn(async () => 0),
};
