import AsyncStorage from '@react-native-async-storage/async-storage';

import { bienestarId } from '../domain/ids';
import {
  claveAsistencia,
  claveBienestar,
  claveReporte,
  claveRespuesta,
  conReintento,
  decidirTrasError,
  listasParaEnviar,
  quitar,
  type OperacionEnCola,
} from '../domain/offline/cola';
import { deserializar, serializar } from '../domain/offline/serializacion';
import type { TranslationKey } from '../i18n/types';
import type { Salud } from '../models';
import { guardarCifrado, leerCifrado } from './almacen-seguro.service';
import { guardarAsistencia, type GuardarAsistencia } from './asistencia.service';
import { guardarFormulario } from './bienestar.service';
import { responderConvocatoria } from './convocatorias.service';
import { mapFirebaseError } from './errors';
import { reportarIncidencia } from './salud.service';

/**
 * Cola offline (§13, ADR-0065): las cinco operaciones que se pueden hacer sin conexión
 * (responder a una convocatoria, pasar lista, validar la asistencia del partido, los
 * formularios de bienestar y los reportes de salud) se guardan cifradas en AsyncStorage
 * (`almacen-seguro.service`, BL-22), por usuario, y se envían al recuperar la conexión con
 * los mismos servicios que con conexión. Todas son idempotentes (IDs deterministas) y
 * resuelven los conflictos con `accionEn`.
 */

export type DatosRespuesta = Omit<
  Parameters<typeof responderConvocatoria>[1],
  'actorUid' | 'accionEn'
>;
/** Pasar lista (entrenamiento) o validar la asistencia (partido). */
export type DatosAsistencia = Omit<GuardarAsistencia, 'actorUid' | 'accionEn'>;
export type DatosBienestar = Omit<Parameters<typeof guardarFormulario>[1], 'actorUid' | 'accionEn'>;
export interface DatosReporte {
  /** ID del documento de salud, fijado al encolar. */
  id: string;
  datos: Pick<Salud, 'jugador_uid' | 'equipo_uid' | 'tipo' | 'zona' | 'gravedad' | 'descripcion'>;
  reportadoPor: string;
  hoy: Date;
}

export type NuevaOperacion =
  | { tipo: 'respuesta_convocatoria'; datos: DatosRespuesta }
  | { tipo: 'asistencia'; datos: DatosAsistencia }
  | { tipo: 'bienestar'; datos: DatosBienestar }
  | { tipo: 'reporte_salud'; datos: DatosReporte };

export type Operacion = NuevaOperacion & Omit<OperacionEnCola, 'tipo' | 'datos'>;

export function claveDe(op: NuevaOperacion): string {
  switch (op.tipo) {
    case 'respuesta_convocatoria':
      return claveRespuesta(op.datos.convId, op.datos.jugadorUid);
    case 'asistencia':
      return claveAsistencia(op.datos.tipo, op.datos.eventoUid);
    case 'bienestar':
      return claveBienestar(
        bienestarId(op.datos.evento.uid, op.datos.jugadorUid, op.datos.formulario.fase),
      );
    case 'reporte_salud':
      return claveReporte(op.datos.id);
  }
}

let secuencia = 0;

export function crearOperacion(
  nueva: NuevaOperacion,
  contexto: { clubId: string; actorUid: string },
  ahora: Date = new Date(),
): Operacion {
  secuencia += 1;
  return {
    ...nueva,
    id: `${ahora.getTime().toString(36)}-${secuencia.toString(36)}`,
    clave: claveDe(nueva),
    clubId: contexto.clubId,
    actorUid: contexto.actorUid,
    accionEn: ahora,
    intentos: 0,
    proximoIntento: ahora,
  } as Operacion;
}

/**
 * Envía una operación con su servicio. Desde la cola (`conflictos`), con `accionEn` para
 * resolver los conflictos; con conexión y al momento, exactamente como antes de la Fase 11.
 */
export async function ejecutarOperacion(
  op: Operacion,
  opciones: { conflictos: boolean } = { conflictos: true },
): Promise<unknown> {
  const comun = opciones.conflictos
    ? { actorUid: op.actorUid, accionEn: op.accionEn }
    : { actorUid: op.actorUid };
  switch (op.tipo) {
    case 'respuesta_convocatoria':
      return responderConvocatoria(op.clubId, { ...op.datos, ...comun });
    case 'asistencia':
      return guardarAsistencia(op.clubId, { ...op.datos, ...comun });
    case 'bienestar':
      return guardarFormulario(op.clubId, { ...op.datos, ...comun });
    case 'reporte_salud':
      return reportarIncidencia(
        op.clubId,
        op.actorUid,
        op.datos.datos,
        op.datos.reportadoPor,
        op.datos.hoy,
        op.datos.id,
      );
  }
}

// ---------------------------------------------------------------------------------------
// Persistencia (una cola por usuario)
// ---------------------------------------------------------------------------------------

const claveCola = (uid: string) => `futbolgestor:cola:${uid}`;

export async function leerCola(uid: string): Promise<Operacion[]> {
  try {
    const cola = deserializar<Operacion[]>(await leerCifrado(claveCola(uid)));
    return Array.isArray(cola) ? cola : [];
  } catch {
    return [];
  }
}

export async function guardarCola(uid: string, cola: readonly Operacion[]): Promise<void> {
  if (cola.length === 0) await AsyncStorage.removeItem(claveCola(uid));
  else await guardarCifrado(claveCola(uid), serializar(cola));
}

// ---------------------------------------------------------------------------------------
// Sincronización
// ---------------------------------------------------------------------------------------

export interface Rechazo {
  op: Operacion;
  /** Motivo del servidor (clave i18n). */
  messageKey: TranslationKey;
}

export interface ResultadoSincronizacion {
  /** La cola que queda (reintentos con su próxima fecha). */
  cola: Operacion[];
  sincronizadas: Operacion[];
  rechazadas: Rechazo[];
}

/**
 * Envía, en el orden en que se hicieron, las operaciones que ya toca reintentar:
 * - si llega, sale de la cola;
 * - si el servidor la rechaza (p. ej. la convocatoria se cerró), sale y se avisa;
 * - si falla la red, se reintenta más tarde (backoff exponencial) y no se intentan las
 *   siguientes en esta pasada.
 */
export async function sincronizar(
  cola: readonly Operacion[],
  ahora: Date = new Date(),
): Promise<ResultadoSincronizacion> {
  let restante = [...cola];
  const sincronizadas: Operacion[] = [];
  const rechazadas: Rechazo[] = [];
  for (const op of listasParaEnviar(cola, ahora)) {
    try {
      await ejecutarOperacion(op);
      sincronizadas.push(op);
      restante = quitar(restante, [op.id]);
    } catch (e) {
      const error = mapFirebaseError(e);
      if (decidirTrasError(error.code, op.intentos + 1) === 'rechazar') {
        rechazadas.push({ op, messageKey: error.messageKey });
        restante = quitar(restante, [op.id]);
        continue;
      }
      restante = restante.map((o) => (o.id === op.id ? conReintento(o, ahora) : o));
      if (error.code === 'network') break;
    }
  }
  return { cola: restante, sincronizadas, rechazadas };
}
