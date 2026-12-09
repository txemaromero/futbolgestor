import type { EventoTipo, RefTipo, Rol, TipoNotificacion } from '../models';
import { normalizarRespuesta, type NuevaRespuesta } from './convocatorias/convocatoria';

/**
 * Bandeja y push (§12, Fase 9): funciones puras para interpretar lo que envían las Cloud
 * Functions (URL de la entidad, datos del push, acciones rápidas) y decidir a qué pantalla
 * lleva cada notificación según el rol (ADR-0059, ADR-0062).
 */

export const REF_TIPOS: readonly RefTipo[] = [
  'convocatoria',
  'entrenamiento',
  'partido',
  'equipo',
  'salud',
  'solicitud',
  'documento_medico',
];

/** Canales de Android: los mismos IDs que usan las funciones (`CANAL`). */
export const CANAL_NORMAL = 'default';
export const CANAL_URGENTE = 'urgente';
export const SONIDO_URGENTE = 'urgente.wav';
/**
 * Categoría con «Confirmar», «No puedo» y «No puedo (motivo)», que pide escribirlo (BL-21) (sin
 * `:` ni `-`, que expo-notifications no admite).
 */
export const CATEGORIA_CONVOCATORIA = 'convocatoria';
export const ACCION_CONFIRMAR = 'confirmar';
export const ACCION_NO_PUEDO = 'no_puedo';
export const ACCION_NO_PUEDO_MOTIVO = 'no_puedo_motivo';
/** Prioridad alta (canal y sonido de urgencia): cambios de última hora y cancelaciones. */
export const TIPOS_URGENTES: readonly TipoNotificacion[] = ['cambio_evento', 'evento_cancelado'];

export interface RefNotificacion {
  tipo: RefTipo;
  uid: string;
}

/** Entidad a la que apunta una notificación (deep link `futbolgestor://n/{club}/{tipo}/{uid}`). */
export interface EnlaceNotificacion {
  clubUid: string;
  ref: RefNotificacion;
}

const esRefTipo = (v: unknown): v is RefTipo => REF_TIPOS.includes(v as RefTipo);
const segmentoValido = (v: string) => v.length > 0 && v.length <= 256 && !v.includes('/');

function decodificar(v: string): string | null {
  try {
    const d = decodeURIComponent(v);
    return segmentoValido(d) ? d : null;
  } catch {
    return null;
  }
}

/**
 * Lee el deep link de una notificación. Admite el esquema propio (`futbolgestor://n/…`) y las
 * URL de desarrollo de Expo (`exp://host/--/n/…`).
 */
export function parsearUrlNotificacion(url: string): EnlaceNotificacion | null {
  const m =
    /^[a-z][a-z0-9+.-]*:\/\/(?:[^?#]*?\/--\/)?\/?n\/([^/?#]+)\/([a-z_]+)\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(
      url,
    );
  if (!m) return null;
  const [, club = '', tipo = '', uid = ''] = m;
  const clubUid = decodificar(club);
  const refUid = decodificar(uid);
  if (!clubUid || !refUid || !esRefTipo(tipo)) return null;
  return { clubUid, ref: { tipo, uid: refUid } };
}

export function urlNotificacion(enlace: EnlaceNotificacion): string {
  return `futbolgestor://n/${encodeURIComponent(enlace.clubUid)}/${enlace.ref.tipo}/${encodeURIComponent(enlace.ref.uid)}`;
}

/** Datos (`data`) de un push de las Cloud Functions. */
export interface DatosPush extends EnlaceNotificacion {
  tipo: TipoNotificacion | null;
  notificacionUid: string | null;
  jugadorUid: string | null;
}

const texto = (v: unknown): string | null =>
  typeof v === 'string' && segmentoValido(v) ? v : null;

export function datosPush(data: unknown): DatosPush | null {
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  const clubUid = texto(d.club_uid);
  const refUid = texto(d.ref_uid);
  if (!clubUid || !refUid || !esRefTipo(d.ref_tipo)) {
    return typeof d.url === 'string' ? datosDeUrl(d.url) : null;
  }
  return {
    clubUid,
    ref: { tipo: d.ref_tipo, uid: refUid },
    tipo: (texto(d.tipo) as TipoNotificacion | null) ?? null,
    notificacionUid: texto(d.notificacion_uid),
    jugadorUid: texto(d.jugador_uid),
  };
}

function datosDeUrl(url: string): DatosPush | null {
  const enlace = parsearUrlNotificacion(url);
  return enlace ? { ...enlace, tipo: null, notificacionUid: null, jugadorUid: null } : null;
}

/** Estado de la respuesta de una acción rápida (`null` = toque normal u otra acción). */
export function accionRespuesta(accion: string): 'confirmada' | 'rechazada' | null {
  if (accion === ACCION_CONFIRMAR) return 'confirmada';
  if (accion === ACCION_NO_PUEDO || accion === ACCION_NO_PUEDO_MOTIVO) return 'rechazada';
  return null;
}

/**
 * La respuesta de una acción rápida (BL-21, ADR-0086): «No puedo» con lo que se escribió en la
 * notificación lo guarda como comentario, con el motivo «Otro»; sin texto, sin motivo (como
 * antes). `null` si no es una acción de respuesta.
 */
export function respuestaDeAccion(accion: string, texto?: string | null): NuevaRespuesta | null {
  const estado = accionRespuesta(accion);
  if (!estado) return null;
  const comentario = texto?.trim();
  return normalizarRespuesta(
    estado === 'rechazada' && comentario ? { estado, motivo: 'otro', comentario } : { estado },
  );
}

/** `{tipo}_{eventoUid}` → evento de la convocatoria. */
export function eventoDeConvocatoria(convUid: string): { tipo: EventoTipo; uid: string } | null {
  const i = convUid.indexOf('_');
  const tipo = convUid.slice(0, i);
  const uid = convUid.slice(i + 1);
  if (i <= 0 || !uid || (tipo !== 'entrenamiento' && tipo !== 'partido')) return null;
  return { tipo, uid };
}

/** ID del documento del dispositivo: el token sin caracteres no válidos (§6). */
export function idDispositivo(token: string): string {
  return token.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 200);
}

// ---------------------------------------------------------------------------------------
// Destino de cada notificación
// ---------------------------------------------------------------------------------------

export type DestinoNotificacion =
  | { tab: 'calendario'; screen: 'EventoDetalle'; params: { tipo: EventoTipo; uid: string } }
  | { tab: 'gestion'; screen: 'EquipoDetalle'; params: { equipoUid: string } }
  | { tab: 'gestion'; screen: 'SaludDetalle'; params: { saludId: string } }
  | { tab: 'gestion'; screen: 'Documentos'; params: { documentoId: string } }
  | { tab: 'gestion'; screen: 'FichaEquipo' | 'MiSalud' | 'Solicitudes' }
  | { tab: 'inicio' };

const INICIO: DestinoNotificacion = { tab: 'inicio' };

/**
 * Pantalla de la entidad con el rol activo. Los eventos y las convocatorias abren el detalle
 * del evento en el Calendario (todos los roles); el resto, la pantalla de Gestión que ese rol
 * tiene, o el Inicio si no tiene ninguna.
 */
export function destinoNotificacion(ref: RefNotificacion, rol: Rol | null): DestinoNotificacion {
  switch (ref.tipo) {
    case 'convocatoria': {
      const evento = eventoDeConvocatoria(ref.uid);
      return evento ? { tab: 'calendario', screen: 'EventoDetalle', params: evento } : INICIO;
    }
    case 'entrenamiento':
    case 'partido':
      return {
        tab: 'calendario',
        screen: 'EventoDetalle',
        params: { tipo: ref.tipo, uid: ref.uid },
      };
    case 'equipo':
      if (rol === 'coordinador') {
        return { tab: 'gestion', screen: 'EquipoDetalle', params: { equipoUid: ref.uid } };
      }
      return rol === 'entrenador' || rol === 'ayudante'
        ? { tab: 'gestion', screen: 'FichaEquipo' }
        : INICIO;
    case 'salud':
      if (rol === 'coordinador' || rol === 'entrenador') {
        return { tab: 'gestion', screen: 'SaludDetalle', params: { saludId: ref.uid } };
      }
      return rol === 'jugador' || rol === 'familiar'
        ? { tab: 'gestion', screen: 'MiSalud' }
        : INICIO;
    case 'solicitud':
      return rol === 'coordinador' ? { tab: 'gestion', screen: 'Solicitudes' } : INICIO;
    case 'documento_medico':
      // El ayudante no accede a los documentos médicos (ADR-0017).
      return rol && rol !== 'ayudante'
        ? { tab: 'gestion', screen: 'Documentos', params: { documentoId: ref.uid } }
        : INICIO;
  }
}

/** Roles con los que se atiende cada entidad cuando el activo no la tiene. */
const ROLES_DE_REF: Partial<Record<RefTipo, readonly Rol[]>> = {
  solicitud: ['coordinador'],
  salud: ['entrenador', 'coordinador'],
  documento_medico: ['familiar', 'coordinador', 'jugador', 'entrenador'],
};

/**
 * Rol con el que abrir la notificación: el activo si puede verla; si no, el primero de los
 * del usuario que pueda (p. ej. una solicitud de acceso con el rol de entrenador activo).
 */
export function rolParaNotificacion(
  ref: RefNotificacion,
  roles: readonly Rol[],
  activo: Rol | null,
): Rol | null {
  const validos = ROLES_DE_REF[ref.tipo];
  if (!validos || (activo && validos.includes(activo))) return activo;
  return validos.find((r) => roles.includes(r)) ?? activo;
}

// ---------------------------------------------------------------------------------------
// Textos de la bandeja
// ---------------------------------------------------------------------------------------

export type ParamsNotificacion = Record<string, string | number>;

export interface TextosDerivados {
  contraRival: (rival: string) => string;
  entrenamiento: string;
  salud: (tipo: 'lesion' | 'molestia' | 'enfermedad') => string;
  fecha: (ms: number) => string;
  /** Solo el día (caducidad de un documento). */
  dia: (ms: number) => string;
}

/**
 * Parámetros que dependen del idioma, igual que en las funciones (`render.ts`): `{evento}`,
 * `{fecha}`, `{dia}` y `{tipo_salud}` a partir de `evento_tipo`, `titulo`, `fecha_ms`, `dia_ms`
 * y `tipo_salud`.
 */
export function derivarParametros(
  params: ParamsNotificacion,
  textos: TextosDerivados,
): ParamsNotificacion {
  const out: ParamsNotificacion = { ...params };
  if (params.evento_tipo !== undefined) {
    const titulo = String(params.titulo ?? '');
    out.evento =
      params.evento_tipo === 'partido'
        ? textos.contraRival(titulo)
        : titulo || textos.entrenamiento;
  }
  if (typeof params.fecha_ms === 'number') out.fecha = textos.fecha(params.fecha_ms);
  if (typeof params.dia_ms === 'number') out.dia = textos.dia(params.dia_ms);
  const salud = params.tipo_salud;
  if (salud === 'lesion' || salud === 'molestia' || salud === 'enfermedad') {
    out.tipo_salud = textos.salud(salud);
  }
  return out;
}
