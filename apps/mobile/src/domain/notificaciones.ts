import type { Convocatoria, Miembro, Salud } from '../models';
import type { EventoCalendario } from './eventos/evento';

/**
 * Avisos inline por cambios en las asignaciones del propio usuario (§8.2 CU-06: «notifica a los
 * jugadores añadidos y quitados»; §12 canal inline). La bandeja y el push los generan las Cloud
 * Functions (Fase 9; `domain/bandeja.ts`).
 */
export interface Asignaciones {
  jugador: readonly string[];
  entrenador: readonly string[];
  ayudante: readonly string[];
}

export function asignacionesDe(
  miembro:
    Pick<Miembro, 'equipos_jugador' | 'equipos_entrenador' | 'equipos_ayudante'> | null | undefined,
): Asignaciones | null {
  if (!miembro) return null;
  return {
    jugador: miembro.equipos_jugador,
    entrenador: miembro.equipos_entrenador,
    ayudante: miembro.equipos_ayudante,
  };
}

/** Equipos en los que el usuario entra (`altas`) o de los que sale (`bajas`), por rol. */
export function cambiosDeAsignacion(
  antes: Asignaciones,
  despues: Asignaciones,
): { altas: number; bajas: number } {
  let altas = 0;
  let bajas = 0;
  for (const rol of ['jugador', 'entrenador', 'ayudante'] as const) {
    altas += despues[rol].filter((e) => !antes[rol].includes(e)).length;
    bajas += antes[rol].filter((e) => !despues[rol].includes(e)).length;
  }
  return { altas, bajas };
}

// ---------------------------------------------------------------------------------------
// Eventos: cambio de última hora y cancelación (§12, Journey 2)
// ---------------------------------------------------------------------------------------

export interface HuellaEvento {
  /** `cambio_importante_en` en ms (o `null`). */
  cambio: number | null;
  cancelado: boolean;
}

type EventoAvisable = Pick<
  EventoCalendario,
  'uid' | 'tipo' | 'estado' | 'cambio_importante_en' | 'actualizado_por'
>;

const claveDe = (e: Pick<EventoCalendario, 'uid' | 'tipo'>) => `${e.tipo}_${e.uid}`;

export function huellasEventos(eventos: readonly EventoAvisable[]): Map<string, HuellaEvento> {
  return new Map(
    eventos.map((e) => [
      claveDe(e),
      { cambio: e.cambio_importante_en?.getTime() ?? null, cancelado: e.estado === 'cancelado' },
    ]),
  );
}

export type AvisoEvento<E extends EventoAvisable = EventoAvisable> = {
  tipo: 'cambio' | 'cancelado';
  evento: E;
};

/**
 * Avisos entre dos lecturas de los eventos del usuario: un evento conocido que pasa a
 * cancelado o cuyo `cambio_importante_en` avanza. Los eventos nuevos y los cambios que hace el
 * propio usuario (`actualizado_por`) no avisan.
 */
export function avisosDeEventos<E extends EventoAvisable>(
  previas: ReadonlyMap<string, HuellaEvento>,
  actuales: readonly E[],
  actorUid: string | null,
): AvisoEvento<E>[] {
  const avisos: AvisoEvento<E>[] = [];
  for (const e of actuales) {
    const antes = previas.get(claveDe(e));
    if (!antes || (actorUid && e.actualizado_por === actorUid)) continue;
    if (e.estado === 'cancelado' && !antes.cancelado) {
      avisos.push({ tipo: 'cancelado', evento: e });
      continue;
    }
    const cambio = e.cambio_importante_en?.getTime() ?? null;
    if (cambio !== null && (antes.cambio === null || cambio > antes.cambio)) {
      avisos.push({ tipo: 'cambio', evento: e });
    }
  }
  return avisos;
}

// ---------------------------------------------------------------------------------------
// Convocatorias (§12: publicada, editada o cancelada → convocados y familiares)
// ---------------------------------------------------------------------------------------

type ConvocatoriaAvisable = Pick<
  Convocatoria,
  'uid' | 'estado' | 'actualizado_en' | 'actualizado_por'
>;

export interface HuellaConvocatoria {
  estado: Convocatoria['estado'];
  actualizado: number | null;
}

export function huellasConvocatorias(
  convocatorias: readonly ConvocatoriaAvisable[],
): Map<string, HuellaConvocatoria> {
  return new Map(
    convocatorias.map((c) => [
      c.uid,
      { estado: c.estado, actualizado: c.actualizado_en?.getTime() ?? null },
    ]),
  );
}

export type AvisoConvocatoria<C extends ConvocatoriaAvisable = ConvocatoriaAvisable> = {
  tipo: 'nueva' | 'editada' | 'cancelada';
  convocatoria: C;
};

/**
 * Avisos entre dos lecturas de las convocatorias visibles del usuario: una que aparece
 * publicada (nueva), una publicada que cambia (editada) y una que pasa a cancelada. Los
 * cambios del propio usuario no avisan.
 */
export function avisosDeConvocatorias<C extends ConvocatoriaAvisable>(
  previas: ReadonlyMap<string, HuellaConvocatoria>,
  actuales: readonly C[],
  actorUid: string | null,
): AvisoConvocatoria<C>[] {
  const avisos: AvisoConvocatoria<C>[] = [];
  for (const c of actuales) {
    if (actorUid && c.actualizado_por === actorUid) continue;
    const antes = previas.get(c.uid);
    if (!antes) {
      if (c.estado === 'publicada') avisos.push({ tipo: 'nueva', convocatoria: c });
      continue;
    }
    if (c.estado === 'cancelada' && antes.estado !== 'cancelada') {
      avisos.push({ tipo: 'cancelada', convocatoria: c });
      continue;
    }
    const actualizado = c.actualizado_en?.getTime() ?? null;
    if (
      c.estado === 'publicada' &&
      antes.estado === 'publicada' &&
      actualizado !== null &&
      (antes.actualizado === null || actualizado > antes.actualizado)
    ) {
      avisos.push({ tipo: 'editada', convocatoria: c });
    }
  }
  return avisos;
}

// ---------------------------------------------------------------------------------------
// Lesiones sin revisar (§8.4, §8.5: escalado al coordinador y al entrenador)
// ---------------------------------------------------------------------------------------

/** Incidencias sin revisar que no estaban en la lectura anterior (no las del propio usuario). */
export function incidenciasNuevas(
  previas: ReadonlySet<string>,
  actuales: readonly Pick<Salud, 'uid' | 'creado_por'>[],
  actorUid: string | null,
): number {
  return actuales.filter((s) => !previas.has(s.uid) && (!actorUid || s.creado_por !== actorUid))
    .length;
}
