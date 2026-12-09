import type { Entity } from './common';
import type { EventoTipo, MotivoAusencia } from './enums';

export type EstadoConvocatoria = 'borrador' | 'publicada' | 'cerrada' | 'cancelada';

/** `clubs/{c}/convocatorias/{id}` */
export interface Convocatoria extends Entity {
  evento_tipo: EventoTipo;
  evento_uid: string;
  equipo_uid: string;
  temporada_uid: string;
  titulo: string;
  mensaje?: string;
  fecha_evento: Date;
  lugar: string;
  estado: EstadoConvocatoria;
  jugadores_uids: string[];
  /** Jugadores convocados de otros equipos. */
  jugadores_externos_uids: string[];
  cierre_respuestas_en?: Date | null;
  publicada_en?: Date | null;
  notificacion_fallida_uids: string[];
}

export type EstadoRespuesta = 'pendiente' | 'confirmada' | 'rechazada';

/** `clubs/{c}/convocatorias/{id}/respuestas/{jugadorUid}` (ID determinista = jugadorUid). */
export interface RespuestaConvocatoria extends Entity {
  /** ID del documento = persona_uid del jugador. */
  uid: string;
  /** Desnormalizado de la convocatoria. */
  equipo_uid: string;
  jugador_uid: string;
  estado: EstadoRespuesta;
  motivo?: MotivoAusencia;
  comentario?: string;
  /** persona_uid del jugador o del familiar que responde; `null` si está pendiente. */
  respondido_por: string | null;
  respondido_en: Date | null;
}
