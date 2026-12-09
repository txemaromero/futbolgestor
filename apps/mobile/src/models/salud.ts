import type { Entity } from './common';

export type TipoSalud = 'lesion' | 'enfermedad' | 'molestia';
export type GravedadSalud = 'leve' | 'moderada' | 'grave';
export type EstadoSalud = 'activa' | 'en_recuperacion' | 'alta';

/** `clubs/{c}/salud/{id}`: lesiones, enfermedades y molestias. */
export interface Salud extends Entity {
  jugador_uid: string;
  /** Equipo del jugador al registrar la incidencia. Desnormalizado para las reglas (ADR-0013). */
  equipo_uid: string;
  tipo: TipoSalud;
  zona?: string;
  gravedad: GravedadSalud;
  descripcion?: string;
  fecha_inicio: Date;
  fecha_alta_prevista?: Date | null;
  fecha_alta?: Date | null;
  estado: EstadoSalud;
  origen_evento_uid?: string;
  /** persona_uid de quien lo reporta. */
  reportado_por: string;
  /**
   * `false` en los reportes de jugador o familiar y en los creados automáticamente
   * («borrador» para revisión del staff, §8.4). El staff la pone a `true`.
   */
  revisada: boolean;
}

/**
 * `clubs/{c}/disponibilidad/{jugadorUid}`: si el jugador tiene una lesión activa, sin más detalle
 * (BL-14, ADR-0083). La escribe una función al cambiar su salud; la lee el staff de cualquier
 * equipo para avisar al convocarlo como externo.
 */
export interface Disponibilidad {
  uid: string;
  jugador_uid: string;
  lesion_activa: boolean;
  actualizado_en?: Date | null;
}

/** `clubs/{c}/salud/{id}/seguimiento/{segId}` */
export interface SeguimientoSalud extends Entity {
  fecha: Date;
  nota: string;
  /** 0..100 */
  progreso_pct: number;
  registrado_por: string;
}
