import type { Entity } from './common';
import type { Rol } from './enums';

export interface ColoresEquipacion {
  camiseta: string;
  pantalon: string;
  medias: string;
}

/**
 * Zona horaria del club (BL-20, ADR-0085): la de las fechas de sus avisos push. La peninsular
 * (también Baleares, Ceuta y Melilla) o la de Canarias.
 */
export type ZonaHorariaClub = 'Europe/Madrid' | 'Atlantic/Canary';
export const ZONAS_HORARIAS: readonly ZonaHorariaClub[] = ['Europe/Madrid', 'Atlantic/Canary'];
export const ZONA_HORARIA_POR_DEFECTO: ZonaHorariaClub = 'Europe/Madrid';

export interface ConfiguracionClub {
  max_jugadores_equipo: number;
  amarillas_para_sancion: number;
  partidos_sancion_roja: number;
  horas_cierre_convocatoria: number;
  /** Sin ella, la peninsular. */
  zona_horaria?: ZonaHorariaClub;
}

export const CONFIGURACION_CLUB_POR_DEFECTO: Readonly<ConfiguracionClub> = {
  max_jugadores_equipo: 25,
  amarillas_para_sancion: 5,
  partidos_sancion_roja: 1,
  horas_cierre_convocatoria: 0,
};

/** `clubs/{clubId}` */
export interface Club extends Entity {
  nombre: string;
  nombre_corto: string;
  /** 8 caracteres, único (garantizado por `codigos_invitacion/{codigo}`). */
  codigo_invitacion: string;
  nif?: string;
  email?: string;
  telefono?: string;
  direccion?: string;
  logo_url?: string;
  equipaciones?: { principal: ColoresEquipacion; secundaria: ColoresEquipacion };
  configuracion: ConfiguracionClub;
  temporada_activa_uid?: string;
}

export type EstadoMiembro = 'pendiente' | 'activo' | 'bloqueado';

/**
 * `clubs/{c}/miembros/{authUid}`: **fuente de autorización** (§6, §7).
 * Los `equipos_*` son de la temporada activa. Lo recalcula `recomputeMembership`.
 */
export interface Miembro extends Entity {
  /** UID de Auth (ID del documento). */
  uid: string;
  persona_uid: string;
  roles: Rol[];
  estado: EstadoMiembro;
  equipos_entrenador: string[];
  equipos_ayudante: string[];
  equipos_jugador: string[];
  /** persona_uids de los jugadores tutelados. */
  jugadores_tutelados: string[];
  /** Equipos de los tutelados. Desnormalizado para las reglas (ADR-0013). */
  equipos_familiar: string[];
}

export type EstadoSolicitud = 'pendiente' | 'aprobada' | 'rechazada';

/** `clubs/{c}/solicitudes/{authUid}` */
export interface Solicitud extends Entity {
  email: string;
  nombre: string;
  estado: EstadoSolicitud;
  persona_sugerida_uid?: string;
}

/**
 * `codigos_invitacion/{codigo}`: índice público del código de invitación.
 * Permite unirse sin poder listar clubes y garantiza que el código es único (ADR-0014).
 */
export interface CodigoInvitacion {
  uid: string;
  club_uid: string;
  club_nombre: string;
  creado_en: Date | null;
  creado_por: string;
}
