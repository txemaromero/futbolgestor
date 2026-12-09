/**
 * Catálogo de notificaciones (§12, ADR-0059): el mismo para la bandeja y el push. Cada tipo
 * dice qué preferencia del usuario lo controla (`null` = siempre se envía), su prioridad
 * (alta = canal y sonido de urgencia) y si lleva las acciones rápidas de la convocatoria.
 */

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

/** Preferencias de `users/{uid}.preferencias_notificacion`. */
export type Preferencia =
  'convocatorias' | 'cambios_evento' | 'respuestas' | 'salud' | 'recordatorios' | 'partidos';

export type Prioridad = 'normal' | 'alta';

export interface DefinicionTipo {
  preferencia: Preferencia | null;
  prioridad: Prioridad;
  /** Lleva «Confirmar» / «No puedo» (categoría `convocatoria` de expo-notifications). */
  acciones: boolean;
}

export const CATALOGO: Record<TipoNotificacion, DefinicionTipo> = {
  convocatoria_publicada: { preferencia: 'convocatorias', prioridad: 'normal', acciones: true },
  convocatoria_editada: { preferencia: 'convocatorias', prioridad: 'normal', acciones: true },
  convocatoria_cancelada: { preferencia: 'convocatorias', prioridad: 'normal', acciones: false },
  respuesta_convocatoria: { preferencia: 'respuestas', prioridad: 'normal', acciones: false },
  cambio_evento: { preferencia: 'cambios_evento', prioridad: 'alta', acciones: false },
  evento_cancelado: { preferencia: 'cambios_evento', prioridad: 'alta', acciones: false },
  asignacion_equipo: { preferencia: null, prioridad: 'normal', acciones: false },
  baja_equipo: { preferencia: null, prioridad: 'normal', acciones: false },
  lesion: { preferencia: 'salud', prioridad: 'normal', acciones: false },
  solicitud_acceso: { preferencia: null, prioridad: 'normal', acciones: false },
  inicio_partido: { preferencia: 'partidos', prioridad: 'normal', acciones: false },
  gol: { preferencia: 'partidos', prioridad: 'normal', acciones: false },
  acta_cerrada: { preferencia: 'partidos', prioridad: 'normal', acciones: false },
  recordatorio_convocatoria: { preferencia: 'recordatorios', prioridad: 'normal', acciones: true },
  recordatorio_bienestar: { preferencia: 'recordatorios', prioridad: 'normal', acciones: false },
  documento_caduca: { preferencia: 'recordatorios', prioridad: 'normal', acciones: false },
};

/** Canales de Android (los crea la app con los mismos IDs) y categoría de iOS/Android. */
export const CANAL: Record<Prioridad, string> = { normal: 'default', alta: 'urgente' };
export const SONIDO_URGENTE = 'urgente.wav';
export const CATEGORIA_CONVOCATORIA = 'convocatoria';

/** Deep link de la entidad (`futbolgestor://n/{club}/{tipo}/{uid}`), que resuelve la app. */
export function urlNotificacion(clubUid: string, ref: { tipo: RefTipo; uid: string }): string {
  return `futbolgestor://n/${encodeURIComponent(clubUid)}/${ref.tipo}/${encodeURIComponent(ref.uid)}`;
}

/** Preferencia activada: las que faltan en el perfil cuentan como activadas (§12, ADR-0054). */
export function preferenciaActiva(
  preferencias: Partial<Record<Preferencia, unknown>> | null | undefined,
  preferencia: Preferencia | null,
): boolean {
  if (preferencia === null) return true;
  return preferencias?.[preferencia] !== false;
}
