import type { Entity } from './common';
import type { GeneroPersona, PieDominante, Posicion, Rol } from './enums';

export type EstadoPersona = 'activo' | 'inactivo' | 'baja';

/** `clubs/{c}/personas/{personaUid}`: datos básicos (visibles en el club, ver reglas). */
export interface Persona extends Entity {
  /** UID de Auth vinculado, o `null` si la persona aún no tiene cuenta. */
  user_uid: string | null;
  email?: string;
  nombre: string;
  apellidos: string;
  roles: Rol[];
  estado: EstadoPersona;
  bloqueado: boolean;
  foto_url?: string;
  numero_camiseta?: number;
  posicion_habitual?: Posicion;
  pie_dominante?: PieDominante;
  /** Si es jugador: persona_uids de sus familiares. */
  familiares_uids: string[];
  /** Si es familiar: persona_uids de sus tutelados. */
  tutelados_uids: string[];
  /** Equipo del jugador en la temporada activa (§8.2). */
  equipo_uid?: string | null;
}

export interface ContactoEmergencia {
  nombre: string;
  telefono: string;
  relacion?: string;
}

export interface Consentimiento {
  /** persona_uid del tutor que otorga el consentimiento. */
  otorgado_por: string;
  fecha: Date;
  version: string;
}

/** `clubs/{c}/personas/{p}/privado/datos`: datos sensibles con lectura restringida. */
export interface DatosPrivados extends Entity {
  fecha_nacimiento: Date;
  telefono?: string;
  direccion?: string;
  contacto_emergencia?: ContactoEmergencia;
  alergias_y_observaciones?: string;
  consentimiento?: Consentimiento;
  /** Equipos mixtos: la jugadora activa el registro de la fase del ciclo (§8.6). */
  registrar_fase_menstrual?: boolean;
  /** Para proponer la categoría y avisar al asignar a un equipo de otro género (BL-08). */
  genero?: GeneroPersona;
}

export const DATOS_PRIVADOS_DOC_ID = 'datos';
