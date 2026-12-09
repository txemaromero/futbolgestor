import type { Rol } from './enums';

/** `users/{authUid}`: perfil de la cuenta. Solo lo lee y escribe el propio usuario. */
export type Idioma = 'es' | 'en';
export type Tema = 'system' | 'light' | 'dark';

export interface PreferenciasNotificacion {
  convocatorias: boolean;
  cambios_evento: boolean;
  respuestas: boolean;
  salud: boolean;
  recordatorios: boolean;
  /** Inicio, goles y acta de los partidos que sigue (§12; ADR-0054). */
  partidos: boolean;
}

export interface UserProfile {
  /** UID de Auth (ID del documento). */
  uid: string;
  email: string;
  nombre: string;
  apellidos: string;
  telefono?: string;
  foto_url?: string;
  /** `null` = idioma del dispositivo. */
  idioma: Idioma | null;
  tema: Tema;
  club_ids: string[];
  club_activo_uid?: string;
  rol_activo?: Rol;
  perfil_completo: boolean;
  email_verificado: boolean;
  biometria_activada: boolean;
  preferencias_notificacion: PreferenciasNotificacion;
  creado_en: Date | null;
  actualizado_en: Date | null;
}

/** `users/{authUid}/dispositivos/{tokenId}` */
export interface Dispositivo {
  uid: string;
  expo_push_token: string;
  plataforma: 'ios' | 'android';
  /** Idioma del móvil, para los push si el perfil sigue al dispositivo (BL-27). */
  idioma?: Idioma | null;
  actualizado_en: Date | null;
}

/** Catálogo de tipos de notificación (§12): compartido por inline, bandeja y push. */
export type TipoNotificacion =
  | 'convocatoria_publicada'
  | 'convocatoria_editada'
  | 'convocatoria_cancelada'
  | 'respuesta_convocatoria'
  | 'cambio_evento'
  | 'evento_cancelado'
  | 'asignacion_equipo'
  | 'baja_equipo'
  | 'lesion'
  | 'solicitud_acceso'
  | 'inicio_partido'
  | 'gol'
  | 'acta_cerrada'
  | 'recordatorio_convocatoria'
  | 'recordatorio_bienestar'
  | 'documento_caduca';

export type RefTipo =
  | 'convocatoria'
  | 'entrenamiento'
  | 'partido'
  | 'equipo'
  | 'salud'
  | 'solicitud'
  | 'documento_medico';

/** `users/{authUid}/notificaciones/{id}`: bandeja. La generan las Cloud Functions. */
export interface Notificacion {
  uid: string;
  club_uid: string;
  tipo: TipoNotificacion;
  titulo_key: string;
  cuerpo_key: string;
  params: Record<string, string | number>;
  ref: { tipo: RefTipo; uid: string };
  prioridad: 'normal' | 'alta';
  leida: boolean;
  creado_en: Date | null;
}
