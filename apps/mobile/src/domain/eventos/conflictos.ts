import type { AgendaEvento, Equipo, EventoTipo, Salud, Sancion } from '../../models';
import { solapan, type Intervalo } from '../intervalos';

/**
 * Detección de conflictos al guardar un evento (§9.4). Devuelve una lista tipada:
 *
 * - `recurso`: el mismo recurso en franjas solapadas.
 * - `staff`: el mismo entrenador o ayudante en eventos solapados de **distintos** equipos.
 * - `jugador`: un jugador convocado a eventos solapados. Sin convocatoria, los convocados de
 *   un evento son la plantilla de su equipo (ADR-0035).
 * - `lesion` y `sancion`: un jugador con lesión activa o sanción pendiente en la convocatoria
 *   de un partido (solo cuando el evento trae convocados explícitos).
 *
 * Los solapamientos usan intervalos semiabiertos `[inicio, fin)`; los eventos cancelados no
 * entran en conflicto y el propio evento (al editarlo) se ignora.
 */
export interface EventoConflictos extends Intervalo {
  /** `null` para un evento nuevo. */
  uid: string | null;
  tipo: EventoTipo;
  equipo_uid: string;
  recurso_uids: readonly string[];
  cancelado?: boolean;
  /** Convocados explícitos (convocatoria). Si falta, se usa la plantilla del equipo. */
  jugadores_uids?: readonly string[];
}

export type EquipoConflictos = Pick<
  Equipo,
  'uid' | 'entrenador_principal_uid' | 'entrenadores_uids' | 'ayudantes_uids' | 'jugadores_uids'
>;

export interface ContextoConflictos {
  equipos: readonly EquipoConflictos[];
  salud?: readonly Pick<Salud, 'jugador_uid' | 'tipo' | 'estado' | 'eliminado_en'>[];
  sanciones?: readonly Pick<
    Sancion,
    'jugador_uid' | 'equipo_uid' | 'partidos_restantes' | 'eliminado_en'
  >[];
  /**
   * Lesionados del club que no salen en `salud` (los externos, cuya salud no lee el staff):
   * su resumen de disponibilidad (BL-14, ADR-0083).
   */
  lesionados?: Iterable<string>;
}

/** Evento existente con el que se produce el conflicto. */
export interface RefEvento extends Intervalo {
  uid: string;
  tipo: EventoTipo;
  equipo_uid: string;
}

export type Conflicto =
  | { tipo: 'recurso'; recurso_uid: string; con: RefEvento }
  | { tipo: 'staff'; persona_uid: string; con: RefEvento }
  | { tipo: 'jugador'; jugador_uid: string; con: RefEvento }
  | { tipo: 'lesion'; jugador_uid: string }
  | { tipo: 'sancion'; jugador_uid: string; partidos_restantes: number };

export type TipoConflicto = Conflicto['tipo'];

const ORDEN: Readonly<Record<TipoConflicto, number>> = {
  recurso: 0,
  staff: 1,
  jugador: 2,
  lesion: 3,
  sancion: 4,
};

function staffDe(equipo: EquipoConflictos | undefined): Set<string> {
  if (!equipo) return new Set();
  return new Set(
    [equipo.entrenador_principal_uid, ...equipo.entrenadores_uids, ...equipo.ayudantes_uids].filter(
      (u): u is string => Boolean(u),
    ),
  );
}

function jugadoresDe(evento: EventoConflictos, equipo: EquipoConflictos | undefined): string[] {
  return [...new Set(evento.jugadores_uids ?? equipo?.jugadores_uids ?? [])];
}

function esElMismo(a: EventoConflictos, b: EventoConflictos): boolean {
  return a.uid !== null && a.uid === b.uid && a.tipo === b.tipo;
}

function ref(e: EventoConflictos): RefEvento {
  return { uid: e.uid ?? '', tipo: e.tipo, equipo_uid: e.equipo_uid, inicio: e.inicio, fin: e.fin };
}

/**
 * Lesión activa: tipo `lesion` sin alta (mismo criterio que el dashboard, §8.2, y que el resumen
 * de disponibilidad de las funciones, `functions/src/lib/disponibilidad.ts`). Con `otros`, se
 * suman los lesionados del club que no salen en `salud` (BL-14).
 */
export function lesionadosActivos(
  salud: ContextoConflictos['salud'] = [],
  otros: Iterable<string> = [],
): Set<string> {
  return new Set([
    ...salud
      .filter((s) => !s.eliminado_en && s.tipo === 'lesion' && s.estado !== 'alta')
      .map((s) => s.jugador_uid),
    ...otros,
  ]);
}

export function detectarConflictos(
  evento: EventoConflictos,
  existentes: readonly EventoConflictos[],
  contexto: ContextoConflictos,
): Conflicto[] {
  if (evento.cancelado) return [];
  const equipos = new Map(contexto.equipos.map((e) => [e.uid, e]));
  const equipo = equipos.get(evento.equipo_uid);
  const staff = staffDe(equipo);
  const jugadores = jugadoresDe(evento, equipo);
  const conflictos: Conflicto[] = [];

  const solapados = existentes.filter(
    (otro) => !otro.cancelado && !esElMismo(evento, otro) && solapan(evento, otro),
  );
  for (const otro of solapados) {
    const con = ref(otro);
    for (const recurso of new Set(evento.recurso_uids)) {
      if (otro.recurso_uids.includes(recurso)) {
        conflictos.push({ tipo: 'recurso', recurso_uid: recurso, con });
      }
    }
    if (otro.equipo_uid !== evento.equipo_uid) {
      const staffOtro = staffDe(equipos.get(otro.equipo_uid));
      for (const persona of staff) {
        if (staffOtro.has(persona)) conflictos.push({ tipo: 'staff', persona_uid: persona, con });
      }
    }
    const jugadoresOtro = new Set(jugadoresDe(otro, equipos.get(otro.equipo_uid)));
    for (const jugador of jugadores) {
      if (jugadoresOtro.has(jugador))
        conflictos.push({ tipo: 'jugador', jugador_uid: jugador, con });
    }
  }

  // Lesiones y sanciones: solo en la convocatoria de un partido.
  if (evento.tipo === 'partido' && evento.jugadores_uids) {
    const lesionados = lesionadosActivos(contexto.salud, contexto.lesionados);
    const sanciones = (contexto.sanciones ?? []).filter(
      (s) => !s.eliminado_en && s.equipo_uid === evento.equipo_uid && s.partidos_restantes > 0,
    );
    for (const jugador of jugadores) {
      if (lesionados.has(jugador)) conflictos.push({ tipo: 'lesion', jugador_uid: jugador });
      const pendientes = sanciones
        .filter((s) => s.jugador_uid === jugador)
        .reduce((total, s) => total + s.partidos_restantes, 0);
      if (pendientes > 0) {
        conflictos.push({ tipo: 'sancion', jugador_uid: jugador, partidos_restantes: pendientes });
      }
    }
  }

  return conflictos.sort((a, b) => {
    const porTipo = ORDEN[a.tipo] - ORDEN[b.tipo];
    if (porTipo !== 0) return porTipo;
    const ia = 'con' in a ? a.con.inicio.getTime() : 0;
    const ib = 'con' in b ? b.con.inicio.getTime() : 0;
    return ia - ib;
  });
}

/**
 * Conflictos agrupados por evento con el que chocan, para el modal «Guardar de todos modos /
 * Revisar»: una fila por evento con sus recursos, staff y jugadores afectados.
 */
export interface GrupoConflicto {
  con: RefEvento;
  recursos: string[];
  staff: string[];
  jugadores: string[];
}

export interface ResumenConflictos {
  grupos: GrupoConflicto[];
  lesionados: string[];
  sancionados: { jugador_uid: string; partidos_restantes: number }[];
  total: number;
}

export function agruparConflictos(conflictos: readonly Conflicto[]): ResumenConflictos {
  const grupos = new Map<string, GrupoConflicto>();
  const lesionados: string[] = [];
  const sancionados: ResumenConflictos['sancionados'] = [];
  for (const c of conflictos) {
    if (c.tipo === 'lesion') {
      lesionados.push(c.jugador_uid);
      continue;
    }
    if (c.tipo === 'sancion') {
      sancionados.push({ jugador_uid: c.jugador_uid, partidos_restantes: c.partidos_restantes });
      continue;
    }
    const clave = `${c.con.tipo}_${c.con.uid}`;
    const grupo = grupos.get(clave) ?? { con: c.con, recursos: [], staff: [], jugadores: [] };
    if (c.tipo === 'recurso') grupo.recursos.push(c.recurso_uid);
    if (c.tipo === 'staff') grupo.staff.push(c.persona_uid);
    if (c.tipo === 'jugador') grupo.jugadores.push(c.jugador_uid);
    grupos.set(clave, grupo);
  }
  return {
    grupos: [...grupos.values()].sort((a, b) => a.con.inicio.getTime() - b.con.inicio.getTime()),
    lesionados,
    sancionados,
    total: conflictos.length,
  };
}

/** Conflictos de varias ocurrencias (repetición semanal) sin duplicar los de cada una. */
export function detectarConflictosSerie(
  ocurrencias: readonly EventoConflictos[],
  existentes: readonly EventoConflictos[],
  contexto: ContextoConflictos,
): Conflicto[] {
  return ocurrencias.flatMap((o) => detectarConflictos(o, existentes, contexto));
}

/** Documento `agenda` → evento para detectar conflictos (ADR-0034). */
export function desdeAgenda(
  a: Pick<
    AgendaEvento,
    | 'evento_uid'
    | 'evento_tipo'
    | 'equipo_uid'
    | 'fecha_inicio'
    | 'fecha_fin'
    | 'recurso_uids'
    | 'cancelado'
  >,
): EventoConflictos {
  return {
    uid: a.evento_uid,
    tipo: a.evento_tipo,
    equipo_uid: a.equipo_uid,
    inicio: a.fecha_inicio,
    fin: a.fecha_fin,
    recurso_uids: a.recurso_uids,
    cancelado: a.cancelado,
  };
}

/** Franja de agenda que hay que leer para comprobar unas ocurrencias (±1 día de margen). */
export function franjaConsulta(ocurrencias: readonly Intervalo[]): Intervalo | null {
  if (ocurrencias.length === 0) return null;
  const inicio = Math.min(...ocurrencias.map((o) => o.inicio.getTime()));
  const fin = Math.max(...ocurrencias.map((o) => o.fin.getTime()));
  const dia = 86_400_000;
  return { inicio: new Date(inicio - dia), fin: new Date(fin + dia) };
}
