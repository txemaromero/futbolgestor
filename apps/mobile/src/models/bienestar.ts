import type { Entity } from './common';
import type { EventoTipo } from './enums';

export type FaseBienestar = 'pre' | 'post';

export interface Molestia {
  zona: string;
  /** 0..10 */
  intensidad: number;
}

interface BienestarBase extends Entity {
  jugador_uid: string;
  equipo_uid: string;
  evento_tipo: EventoTipo;
  evento_uid: string;
  fase: FaseBienestar;
  fecha: Date;
}

/** Formulario pre-ejercicio: escalas 0..10 (§8.6). */
export interface BienestarPre extends BienestarBase {
  fase: 'pre';
  calidad_sueno: number;
  horas_sueno?: number;
  estres: number;
  fatiga: number;
  dolor_muscular: number;
  molestias?: Molestia[];
}

/** Formulario post-ejercicio (§8.6). */
export interface BienestarPost extends BienestarBase {
  fase: 'post';
  /** RPE 0..10 (escala CR-10). */
  rpe: number;
  duracion_min: number;
  recuperacion_percibida?: number;
  comentario?: string;
}

/** `clubs/{c}/bienestar/{eventoUid_jugadorUid_fase}` */
export type Bienestar = BienestarPre | BienestarPost;

export type FaseMenstrual =
  'menstrual' | 'folicular' | 'ovulatoria' | 'lutea' | 'prefiero_no_decir';

/**
 * `clubs/{c}/bienestar/{id}/privado/ciclo`: fase del ciclo menstrual (opcional).
 * Va en un documento aparte porque solo la ve el staff del equipo, no el coordinador
 * (§8.6, ADR-0015).
 */
export interface BienestarCiclo extends Entity {
  jugador_uid: string;
  equipo_uid: string;
  evento_uid: string;
  fase_menstrual: FaseMenstrual;
}

export const BIENESTAR_CICLO_DOC_ID = 'ciclo';
