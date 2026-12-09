import type { Entity } from './common';
import type { Genero, Modalidad, Posicion } from './enums';

/** `clubs/{c}/temporadas/{t}`: solo una con `es_activa`. */
export interface Temporada extends Entity {
  /** p. ej. '2025/26' */
  nombre: string;
  slug: string;
  fecha_inicio: Date;
  fecha_fin: Date;
  estado: 'abierta' | 'cerrada';
  es_activa: boolean;
}

/** `clubs/{c}/categorias/{id}`: edades por año natural de nacimiento (§8.2). */
export interface Categoria extends Entity {
  nombre: string;
  edad_min: number;
  edad_max: number;
  genero: Genero;
  modalidad: Modalidad;
  orden: number;
}

/** `clubs/{c}/divisiones/{id}` */
export interface Division extends Entity {
  temporada_uid: string;
  categoria_uid: string;
  nombre: string;
  nivel: number;
  es_activa: boolean;
}

/** `clubs/{c}/equipos/{id}`: los arrays contienen persona_uids. */
export interface Equipo extends Entity {
  temporada_uid: string;
  categoria_uid: string;
  division_uid?: string;
  nombre: string;
  entrenador_principal_uid?: string;
  entrenadores_uids: string[];
  ayudantes_uids: string[];
  jugadores_uids: string[];
  max_jugadores?: number;
  sistema_juego_uid?: string;
  es_activo: boolean;
}

export interface PosicionSistema {
  posicion: Posicion;
  /** Coordenadas normalizadas en el campo (0..1). */
  x: number;
  y: number;
}

/** `clubs/{c}/sistemas_juego/{id}` */
export interface SistemaJuego extends Entity {
  /** p. ej. '1-4-4-2' */
  nombre: string;
  modalidad: Modalidad;
  num_jugadores: number;
  posiciones: PosicionSistema[];
  predefinido: boolean;
}

export type TipoRecurso = 'campo' | 'vestuario' | 'arbitro' | 'material' | 'otro';

/** `clubs/{c}/recursos/{id}` */
export interface Recurso extends Entity {
  tipo: TipoRecurso;
  nombre: string;
  ubicacion?: string;
  notas?: string;
  es_activo: boolean;
}
