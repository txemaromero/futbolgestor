import { thresholds } from '../config/thresholds';
import type { AppErrorCode } from '../errors';
import type { EventoTipo } from '../../models';

/**
 * Cola offline (§13, ADR-0065): operaciones idempotentes que se guardan en el dispositivo
 * cuando no hay conexión y se envían al recuperarla. Lógica pura: qué se encola, cuándo se
 * reintenta, qué error descarta una operación y quién gana un conflicto.
 */

export type TipoOperacion = 'respuesta_convocatoria' | 'asistencia' | 'bienestar' | 'reporte_salud';

export const TIPOS_OPERACION: readonly TipoOperacion[] = [
  'respuesta_convocatoria',
  'asistencia',
  'bienestar',
  'reporte_salud',
];

/** Lo común a cualquier operación de la cola; `datos` depende del tipo. */
export interface OperacionEnCola<D = unknown> {
  /** Identificador único de esta operación. */
  id: string;
  tipo: TipoOperacion;
  /** Objetivo de la operación: en la cola hay como mucho una por clave (la última manda). */
  clave: string;
  clubId: string;
  actorUid: string;
  /** Momento de la acción en el dispositivo: decide los conflictos (last-write-wins). */
  accionEn: Date;
  intentos: number;
  proximoIntento: Date;
  datos: D;
}

// ---------------------------------------------------------------------------------------
// Claves: una respuesta por convocatoria y jugador, una lista por evento, un formulario por
// evento, jugador y fase, y un reporte por su ID
// ---------------------------------------------------------------------------------------

export const claveRespuesta = (convId: string, jugadorUid: string) =>
  `respuesta_convocatoria:${convId}:${jugadorUid}`;
export const claveAsistencia = (tipo: EventoTipo, eventoUid: string) =>
  `asistencia:${tipo}:${eventoUid}`;
export const claveBienestar = (bienestarId: string) => `bienestar:${bienestarId}`;
export const claveReporte = (saludId: string) => `reporte_salud:${saludId}`;

/** Añade la operación; si ya había otra con la misma clave, la sustituye. */
export function encolar<T extends Pick<OperacionEnCola, 'clave'>>(cola: readonly T[], op: T): T[] {
  return [...cola.filter((o) => o.clave !== op.clave), op];
}

export function quitar<T extends Pick<OperacionEnCola, 'id'>>(
  cola: readonly T[],
  ids: readonly string[],
): T[] {
  return cola.filter((o) => !ids.includes(o.id));
}

/** Las que toca enviar ya, en el orden en que se hicieron. */
export function listasParaEnviar<T extends Pick<OperacionEnCola, 'proximoIntento' | 'accionEn'>>(
  cola: readonly T[],
  ahora: Date,
): T[] {
  return cola
    .filter((o) => o.proximoIntento.getTime() <= ahora.getTime())
    .sort((a, b) => a.accionEn.getTime() - b.accionEn.getTime());
}

/** Cuándo vence el próximo reintento (`null` si la cola está vacía). */
export function proximoVencimiento(
  cola: readonly Pick<OperacionEnCola, 'proximoIntento'>[],
): Date | null {
  if (cola.length === 0) return null;
  return new Date(Math.min(...cola.map((o) => o.proximoIntento.getTime())));
}

/** Backoff exponencial: 5 s, 10 s, 20 s… hasta 5 minutos (`intentos` = fallos ya ocurridos). */
export function esperaTrasFallo(
  intentos: number,
  baseSeg: number = thresholds.offline.reintentoBaseSeg,
  maxSeg: number = thresholds.offline.reintentoMaxSeg,
): number {
  const exponente = Math.max(0, intentos - 1);
  return Math.min(baseSeg * 2 ** exponente, maxSeg) * 1000;
}

export type DecisionTrasError = 'reintentar' | 'rechazar';

/** Errores de los que el servidor no se recupera reintentando: se descarta y se avisa. */
const RECHAZOS: readonly AppErrorCode[] = [
  'permission-denied',
  'not-found',
  'conflict',
  'invalid-data',
  'already-exists',
  'role-required',
  'config',
  'auth',
];

/**
 * Qué hacer con una operación que ha fallado: la red, la cuota y la sesión caducada se
 * reintentan; lo que rechaza el servidor (p. ej. la convocatoria ya está cerrada) se descarta;
 * un error desconocido se reintenta hasta `maxIntentosDesconocido` veces.
 */
export function decidirTrasError(
  codigo: AppErrorCode,
  intentos: number,
  maxDesconocido: number = thresholds.offline.maxIntentosDesconocido,
): DecisionTrasError {
  if (RECHAZOS.includes(codigo)) return 'rechazar';
  if (codigo === 'unknown') return intentos >= maxDesconocido ? 'rechazar' : 'reintentar';
  return 'reintentar';
}

/** La operación tras un fallo que se reintentará. */
export function conReintento<T extends Pick<OperacionEnCola, 'intentos' | 'proximoIntento'>>(
  op: T,
  ahora: Date,
): T {
  const intentos = op.intentos + 1;
  return { ...op, intentos, proximoIntento: new Date(ahora.getTime() + esperaTrasFallo(intentos)) };
}

/**
 * Last-write-wins (§13): lo hecho sin conexión se aplica si en el servidor no hay nada o lo que
 * hay se registró antes de la acción; si alguien lo cambió después, gana el servidor.
 */
export function ganaLaAccion(
  registradoEnServidor: Date | null | undefined,
  accionEn: Date,
): boolean {
  return !registradoEnServidor || registradoEnServidor.getTime() <= accionEn.getTime();
}
