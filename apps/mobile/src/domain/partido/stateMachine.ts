import type { EntradaAlineacion, EstadoPartido, Partido } from '../../models';

/**
 * Máquina de estados del partido en vivo (§8.7):
 * `programado → en_curso ⇄ descanso → entre_partes → en_curso → … → finalizado`.
 * `descanso` es una pausa dentro de una parte (hidratación) y `entre_partes`, el intermedio.
 * `cancelado` solo se alcanza desde `programado` (cancelar el evento, §8.3).
 */
export type AccionPartido = 'iniciar' | 'pausar' | 'reanudar' | 'fin_parte' | 'iniciar_parte';

export const ACCIONES_PARTIDO: readonly AccionPartido[] = [
  'iniciar',
  'pausar',
  'reanudar',
  'fin_parte',
  'iniciar_parte',
];

export const ESTADOS_PARTIDO: readonly EstadoPartido[] = [
  'programado',
  'en_curso',
  'descanso',
  'entre_partes',
  'finalizado',
  'cancelado',
];

type SituacionPartido = Pick<Partido, 'estado' | 'parte_actual' | 'configuracion'>;

export interface Transicion {
  estado: EstadoPartido;
  parte_actual: number;
}

/** El estado al que lleva una acción, o `null` si no es válida en el estado actual. */
export function transicion(p: SituacionPartido, accion: AccionPartido): Transicion | null {
  const ultima = p.parte_actual >= p.configuracion.partes;
  switch (accion) {
    case 'iniciar':
      return p.estado === 'programado' ? { estado: 'en_curso', parte_actual: 1 } : null;
    case 'pausar':
      return p.estado === 'en_curso' ? { estado: 'descanso', parte_actual: p.parte_actual } : null;
    case 'reanudar':
      return p.estado === 'descanso' ? { estado: 'en_curso', parte_actual: p.parte_actual } : null;
    case 'fin_parte':
      if (p.estado !== 'en_curso' && p.estado !== 'descanso') return null;
      return { estado: ultima ? 'finalizado' : 'entre_partes', parte_actual: p.parte_actual };
    case 'iniciar_parte':
      return p.estado === 'entre_partes' && !ultima
        ? { estado: 'en_curso', parte_actual: p.parte_actual + 1 }
        : null;
  }
}

export function accionesDisponibles(p: SituacionPartido): AccionPartido[] {
  return ACCIONES_PARTIDO.filter((a) => transicion(p, a) !== null);
}

/** ¿Se juega la última parte? (el «fin de parte» es entonces el fin del partido). */
export function esUltimaParte(p: SituacionPartido): boolean {
  return p.parte_actual >= p.configuracion.partes;
}

/**
 * Pares `desde → hasta` permitidos en una escritura (las reglas comprueban los mismos; el
 * mismo estado siempre vale). `programado → cancelado` es la cancelación del evento.
 */
export const TRANSICIONES_VALIDAS: readonly (readonly [EstadoPartido, EstadoPartido])[] = [
  ['programado', 'en_curso'],
  ['programado', 'cancelado'],
  ['en_curso', 'descanso'],
  ['descanso', 'en_curso'],
  ['en_curso', 'entre_partes'],
  ['descanso', 'entre_partes'],
  ['entre_partes', 'en_curso'],
  ['en_curso', 'finalizado'],
  ['descanso', 'finalizado'],
];

export function transicionValida(desde: EstadoPartido, hasta: EstadoPartido): boolean {
  return desde === hasta || TRANSICIONES_VALIDAS.some(([a, b]) => a === desde && b === hasta);
}

/** En juego: hay reloj y se registran incidencias. */
export function enJuego(estado: EstadoPartido): boolean {
  return estado === 'en_curso' || estado === 'descanso' || estado === 'entre_partes';
}

/** Motivo por el que no se puede iniciar el partido (§8.7). */
export type BloqueoInicio = 'asistencia' | 'titulares' | 'dorsales' | 'ausentes';

export interface DatosInicio {
  asistencia_validada: boolean;
  alineacion: readonly EntradaAlineacion[];
  /** Titulares de la modalidad (11 / 8 / 7 / 5). */
  requeridos: number;
  /** Jugadores marcados como ausentes o justificados en el pase de lista. */
  ausentes: ReadonlySet<string>;
}

/** Iniciar exige la asistencia validada y una alineación completa y coherente. */
export function bloqueosInicio(d: DatosInicio): BloqueoInicio[] {
  const out: BloqueoInicio[] = [];
  if (!d.asistencia_validada) out.push('asistencia');
  if (d.alineacion.filter((a) => a.es_titular).length !== d.requeridos) out.push('titulares');
  const dorsales = d.alineacion.map((a) => a.numero_camiseta);
  if (new Set(dorsales).size !== dorsales.length) out.push('dorsales');
  if (d.alineacion.some((a) => d.ausentes.has(a.jugador_uid))) out.push('ausentes');
  return out;
}
