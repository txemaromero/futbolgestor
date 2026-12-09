import type { Entity } from './common';

/** `clubs/{c}/sanciones/{id}` */
export interface Sancion extends Entity {
  jugador_uid: string;
  equipo_uid: string;
  motivo: 'roja' | 'acumulacion_amarillas' | 'manual';
  partidos_restantes: number;
  origen_partido_uid?: string;
}

export type TipoDocumentoMedico = 'reconocimiento' | 'autorizacion' | 'informe' | 'seguro' | 'otro';

/** `clubs/{c}/documentos_medicos/{id}` (el fichero está en Storage: `storage_path`). */
export interface DocumentoMedico extends Entity {
  jugador_uid: string;
  /**
   * Equipo del jugador al subirlo (informativo). Las reglas autorizan al entrenador con el
   * equipo actual del jugador, `persona.equipo_uid` (ADR-0063).
   */
  equipo_uid: string | null;
  tipo: TipoDocumentoMedico;
  nombre: string;
  storage_path: string;
  content_type: string;
  tamano_bytes: number;
  fecha_documento: Date;
  caduca_en?: Date | null;
  /** persona_uid de quien lo sube. */
  subido_por: string;
}

export type AccionAuditoria =
  | 'alta_club'
  | 'aprobacion_solicitud'
  | 'rechazo_solicitud'
  | 'asignacion_jugadores'
  | 'asignacion_staff'
  | 'excepcion_edad'
  | 'excepcion_genero'
  | 'cambio_roles'
  | 'bloqueo_persona'
  | 'vinculo_familiar'
  | 'cierre_acta'
  | 'correccion_acta'
  | 'acceso_documento'
  | 'descarga_documento'
  | 'cambio_ultima_hora'
  | 'cancelacion_evento'
  | 'otro';

/** `clubs/{c}/auditoria/{id}`: solo se puede crear; nunca editar ni borrar. */
export interface RegistroAuditoria {
  uid: string;
  /** UID de Auth del actor. */
  actor_uid: string;
  accion: AccionAuditoria;
  entidad: string;
  entidad_uid: string;
  resumen?: string;
  timestamp: Date | null;
}
