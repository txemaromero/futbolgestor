import type {
  CancelacionSerie,
  Competicion,
  Entrenamiento,
  EstadoEntrenamiento,
  EstadoPartido,
  EventoTipo,
  Partido,
} from '../../models';
import { intervaloEntrenamiento, intervaloPartido, type Intervalo } from '../intervalos';

/**
 * Evento del calendario unificado (§8.3): entrenamientos y partidos con la misma forma para
 * listarlos, marcarlos en el calendario y detectar conflictos.
 */
export interface EventoCalendario extends Intervalo {
  uid: string;
  tipo: EventoTipo;
  equipo_uid: string;
  temporada_uid: string;
  /** Título del entrenamiento (puede estar vacío) o rival del partido. */
  titulo: string;
  lugar: string;
  estado: EstadoEntrenamiento | EstadoPartido;
  recurso_uids: string[];
  convocatoria_uid?: string;
  cambio_importante_en?: Date | null;
  motivo_cancelacion?: string;
  /** Entrenamiento cancelado junto con otros de su serie (un solo aviso, ADR-0080). */
  cancelacion_serie?: CancelacionSerie;
  /** UID de Auth del último que lo modificó (para no avisarle de sus propios cambios). */
  actualizado_por?: string;
  /** Solo partidos. */
  condicion?: Partido['condicion'];
  competicion?: Competicion;
  marcador?: Partido['marcador'];
}

export function desdeEntrenamiento(e: Entrenamiento): EventoCalendario {
  return {
    ...intervaloEntrenamiento(e),
    uid: e.uid,
    tipo: 'entrenamiento',
    equipo_uid: e.equipo_uid,
    temporada_uid: e.temporada_uid,
    titulo: e.titulo ?? '',
    lugar: e.lugar,
    estado: e.estado,
    recurso_uids: e.recurso_uids,
    convocatoria_uid: e.convocatoria_uid,
    cambio_importante_en: e.cambio_importante_en ?? null,
    motivo_cancelacion: e.motivo_cancelacion,
    cancelacion_serie: e.cancelacion_serie,
    actualizado_por: e.actualizado_por,
  };
}

export function desdePartido(p: Partido): EventoCalendario {
  return {
    ...intervaloPartido(p),
    uid: p.uid,
    tipo: 'partido',
    equipo_uid: p.equipo_uid,
    temporada_uid: p.temporada_uid,
    titulo: p.rival,
    lugar: p.lugar,
    estado: p.estado,
    recurso_uids: p.recurso_uids,
    convocatoria_uid: p.convocatoria_uid,
    cambio_importante_en: p.cambio_importante_en ?? null,
    motivo_cancelacion: p.motivo_cancelacion,
    actualizado_por: p.actualizado_por,
    condicion: p.condicion,
    competicion: p.competicion,
    marcador: p.marcador,
  };
}

/** Entrenamientos y partidos juntos, por hora de inicio (empate: entrenamientos primero). */
export function eventosCalendario(
  entrenamientos: readonly Entrenamiento[],
  partidos: readonly Partido[],
): EventoCalendario[] {
  return ordenarEventos([...entrenamientos.map(desdeEntrenamiento), ...partidos.map(desdePartido)]);
}

export function ordenarEventos(eventos: readonly EventoCalendario[]): EventoCalendario[] {
  return [...eventos].sort(
    (a, b) =>
      a.inicio.getTime() - b.inicio.getTime() ||
      a.tipo.localeCompare(b.tipo) ||
      a.uid.localeCompare(b.uid),
  );
}

/** Estados en los que un partido se está jugando (badge «En curso», §8.3). */
export const ESTADOS_EN_JUEGO: readonly EstadoPartido[] = ['en_curso', 'descanso', 'entre_partes'];

export function estaEnCurso(evento: Pick<EventoCalendario, 'estado'>): boolean {
  return (ESTADOS_EN_JUEGO as readonly string[]).includes(evento.estado);
}

export function estaCancelado(evento: Pick<EventoCalendario, 'estado'>): boolean {
  return evento.estado === 'cancelado';
}

/** Ya terminó (por hora de fin) o está cerrado. */
export function esPasado(evento: Pick<EventoCalendario, 'fin' | 'estado'>, ahora: Date): boolean {
  return evento.estado === 'finalizado' || evento.fin.getTime() <= ahora.getTime();
}

/**
 * Solo se editan o cancelan los eventos `programado` (los que están en juego, finalizados o
 * cancelados se gestionan desde sus propias pantallas: pasar lista, partido en vivo, acta).
 */
export function esGestionable(evento: Pick<EventoCalendario, 'estado'>): boolean {
  return evento.estado === 'programado';
}

/** ID del documento `agenda` de un evento (ADR-0034). */
export function claveAgenda(tipo: EventoTipo, eventoUid: string): string {
  return `${tipo}_${eventoUid}`;
}

/** Colección Firestore de cada tipo de evento. */
export function coleccionDe(tipo: EventoTipo): 'entrenamientos' | 'partidos' {
  return tipo === 'partido' ? 'partidos' : 'entrenamientos';
}
