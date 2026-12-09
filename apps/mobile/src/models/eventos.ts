import type { Entity } from './common';
import type { MotivoAusencia, Posicion } from './enums';

export type EstadoEntrenamiento = 'programado' | 'en_curso' | 'finalizado' | 'cancelado';

/** `clubs/{c}/entrenamientos/{id}` */
export interface Entrenamiento extends Entity {
  equipo_uid: string;
  temporada_uid: string;
  fecha_inicio: Date;
  fecha_fin: Date;
  lugar: string;
  recurso_uids: string[];
  titulo?: string;
  descripcion?: string;
  objetivos?: string;
  estado: EstadoEntrenamiento;
  motivo_cancelacion?: string;
  convocatoria_uid?: string;
  asistencia_registrada_en?: Date | null;
  /** persona_uid de quien registró la asistencia. */
  asistencia_registrada_por?: string;
  /** Estado de cada jugador en el pase de lista, sin motivo ni nota (estadísticas, ADR-0055). */
  asistencia_resumen?: ResumenAsistenciaEvento;
  cambio_importante_en?: Date | null;
  /** Serie semanal a la que pertenece (ID del primer entrenamiento; BL-11, ADR-0080). */
  serie_uid?: string;
  /** Cancelado junto con otros de su serie: un solo aviso para todos (ADR-0080). */
  cancelacion_serie?: CancelacionSerie;
}

/** Cancelación de varios entrenamientos de una serie en una sola operación (ADR-0080). */
export interface CancelacionSerie {
  /** El entrenamiento desde el que se canceló (el primero). */
  desde_uid: string;
  desde: Date;
  /** Entrenamientos cancelados juntos (2 o más). */
  total: number;
}

export type EstadoAsistencia = 'presente' | 'ausente' | 'justificado';

/**
 * Copia en el evento del estado de cada jugador (persona_uid → estado), escrita en la misma
 * transacción que el pase de lista. La ven todos los que leen el evento, también el resto del
 * equipo (media y ranking de asistencia); el motivo y la nota siguen en `asistencia/{jugador}`.
 */
export type ResumenAsistenciaEvento = Record<string, EstadoAsistencia>;

/** `.../entrenamientos|partidos/{id}/asistencia/{jugadorUid}` (ID determinista = jugadorUid). */
export interface Asistencia extends Entity {
  /** ID del documento = persona_uid del jugador. */
  uid: string;
  /** Desnormalizado del evento para las reglas y las consultas. */
  equipo_uid: string;
  estado: EstadoAsistencia;
  motivo?: MotivoAusencia;
  nota?: string;
  /** persona_uid de quien registra. */
  registrado_por: string;
  registrado_en: Date | null;
}

export type EstadoPartido =
  'programado' | 'en_curso' | 'descanso' | 'entre_partes' | 'finalizado' | 'cancelado';

export type Competicion = 'liga' | 'copa' | 'amistoso' | 'torneo';

export interface ConfiguracionPartido {
  partes: number;
  minutos_por_parte: number;
}

export interface RelojPartido {
  parte_iniciada_en?: Date | null;
  pausado_desde?: Date | null;
  segundos_pausados: number;
}

export interface EntradaAlineacion {
  jugador_uid: string;
  numero_camiseta: number;
  posicion: Posicion;
  es_titular: boolean;
  orden: number;
}

/** `clubs/{c}/partidos/{id}` */
export interface Partido extends Entity {
  equipo_uid: string;
  temporada_uid: string;
  rival: string;
  condicion: 'local' | 'visitante';
  fecha_inicio: Date;
  hora_concentracion?: Date | null;
  lugar: string;
  recurso_uids: string[];
  competicion: Competicion;
  jornada?: number;
  configuracion: ConfiguracionPartido;
  estado: EstadoPartido;
  parte_actual: number;
  reloj: RelojPartido;
  marcador: { propio: number; rival: number };
  sistema_juego_uid?: string;
  alineacion: EntradaAlineacion[];
  convocatoria_uid?: string;
  asistencia_validada: boolean;
  /** Estado de cada jugador en la asistencia validada, sin motivo ni nota (ADR-0055). */
  asistencia_resumen?: ResumenAsistenciaEvento;
  acta_cerrada: boolean;
  acta_cerrada_en?: Date | null;
  /** persona_uid de quien cerró el acta. */
  acta_cerrada_por?: string;
  motivo_cancelacion?: string;
  cambio_importante_en?: Date | null;
}

export type TipoIncidencia =
  | 'gol'
  | 'gol_propia'
  | 'amarilla'
  | 'segunda_amarilla'
  | 'roja'
  | 'sustitucion'
  | 'pausa_hidratacion'
  | 'inicio_parte'
  | 'fin_parte';

/** `clubs/{c}/partidos/{id}/incidencias/{incId}` */
export interface Incidencia extends Entity {
  /** Desnormalizado del partido. */
  equipo_uid: string;
  tipo: TipoIncidencia;
  equipo: 'propio' | 'rival';
  parte: number;
  minuto: number;
  minuto_anadido: number;
  jugador_uid?: string;
  entra_uid?: string;
  sale_uid?: string;
  /** persona_uid del jugador que da la asistencia de gol. */
  asistencia_uid?: string;
  dorsal_rival?: number;
  anulada: boolean;
  registrado_por: string;
  registrado_en: Date | null;
}

/** `clubs/{c}/partidos/{id}/estadisticas_jugador/{jugadorUid}`: se escribe al cerrar el acta. */
export interface EstadisticasJugador extends Entity {
  equipo_uid: string;
  jugador_uid: string;
  convocado: boolean;
  titular: boolean;
  minutos: number;
  goles: number;
  goles_propia: number;
  asistencias: number;
  amarillas: number;
  rojas: number;
}

/**
 * `clubs/{c}/agenda/{tipo}_{eventoUid}`: ocupación de un evento sin sus detalles (franja,
 * equipo y recursos). La leen el coordinador y todo el staff para detectar conflictos con
 * eventos de otros equipos (§9.4, ADR-0034). Se escribe en el mismo batch que el evento.
 */
export interface AgendaEvento extends Entity {
  evento_tipo: 'entrenamiento' | 'partido';
  evento_uid: string;
  equipo_uid: string;
  temporada_uid: string;
  fecha_inicio: Date;
  fecha_fin: Date;
  recurso_uids: string[];
  cancelado: boolean;
}
