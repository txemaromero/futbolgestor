import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Unsubscribe } from 'firebase/firestore';

import { thresholds } from '../domain/config/thresholds';
import type { AppError } from '../domain/errors';
import { deserializar, serializar } from '../domain/offline/serializacion';
import { guardarCifrado, leerCifrado } from './almacen-seguro.service';

/**
 * Caché de lecturas (§13, ADR-0064). El SDK JS de Firestore en React Native solo tiene caché en
 * memoria (la persistente necesita IndexedDB), así que lo que debe verse sin conexión tras
 * reiniciar la app se guarda en AsyncStorage con su fecha:
 * - la sesión (perfil, miembro, club y temporada), la plantilla (personas y equipos), las
 *   convocatorias, el calendario (±30 días) y las estadísticas propias;
 * - la UI muestra primero lo guardado y, cuando llega, lo del servidor;
 * - solo se guarda lo que confirma el servidor (nunca un resultado vacío sacado de la caché
 *   en memoria sin conexión), y todo se borra al cerrar sesión (RGPD);
 * - todo va cifrado (`almacen-seguro.service`, BL-22): si no se puede cifrar, no se guarda.
 */

const PREFIJO = 'futbolgestor:cache:';
const CLAVE_ACTUALIZADO = `${PREFIJO}__actualizado`;
export const TTL_CACHE_MS = thresholds.offline.cacheHoras * 3_600_000;

/** Metadatos de una lectura en tiempo real: si viene de la caché en memoria de Firestore. */
export interface MetaLectura {
  fromCache: boolean;
}

interface Entrada<T> {
  v: T;
  /** Cuándo se guardó (ms). */
  t: number;
}

export async function leerCache<T>(
  clave: string,
  ttlMs: number = TTL_CACHE_MS,
  ahora: Date = new Date(),
): Promise<{ valor: T; guardadoEn: Date } | undefined> {
  try {
    const entrada = deserializar<Entrada<T>>(await leerCifrado(PREFIJO + clave));
    if (!entrada || typeof entrada.t !== 'number') return undefined;
    if (ahora.getTime() - entrada.t > ttlMs) return undefined;
    return { valor: entrada.v, guardadoEn: new Date(entrada.t) };
  } catch {
    return undefined;
  }
}

export async function guardarCache<T>(
  clave: string,
  valor: T,
  ahora: Date = new Date(),
): Promise<void> {
  try {
    await guardarCifrado(PREFIJO + clave, serializar({ v: valor, t: ahora.getTime() }));
    await guardarCifrado(CLAVE_ACTUALIZADO, String(ahora.getTime()));
  } catch {
    // La caché es una ayuda: si el almacenamiento falla, la app sigue con los datos en vivo.
  }
}

/** Fecha del último dato guardado desde el servidor («Datos actualizados el…»). */
export async function ultimaActualizacion(): Promise<Date | null> {
  try {
    const ms = Number(await leerCifrado(CLAVE_ACTUALIZADO));
    return Number.isFinite(ms) && ms > 0 ? new Date(ms) : null;
  } catch {
    return null;
  }
}

/** Borra toda la caché (al cerrar sesión). */
export async function limpiarCache(): Promise<void> {
  try {
    const claves = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIJO));
    if (claves.length > 0) await AsyncStorage.multiRemove(claves);
  } catch {
    // Nada que limpiar.
  }
}

/**
 * Suscripción con caché: entrega lo guardado (si está vigente) mientras llega el primer dato
 * del servidor, y guarda cada dato que confirma el servidor. Hasta esa confirmación, un dato
 * sacado de la caché en memoria de Firestore (sin conexión puede venir vacío o «no existe»)
 * no sustituye a lo guardado; si no hay nada guardado, se entrega tal cual.
 */
export function suscribirConCache<T>(
  clave: string,
  suscribir: (
    onData: (valor: T, meta?: MetaLectura) => void,
    onError: (error: AppError) => void,
  ) => Unsubscribe,
  onData: (valor: T) => void,
  onError: (error: AppError) => void,
  ttlMs: number = TTL_CACHE_MS,
): Unsubscribe {
  let activa = true;
  let confirmado = false;
  let leido = false;
  let mostrandoGuardado = false;
  /** Dato sin confirmar que llegó antes de leer lo guardado. */
  let local: { valor: T } | null = null;
  void leerCache<T>(clave, ttlMs).then((entrada) => {
    leido = true;
    const enEspera = local;
    local = null;
    if (!activa || confirmado) return;
    if (entrada !== undefined) {
      mostrandoGuardado = true;
      onData(entrada.valor);
    } else if (enEspera) onData(enEspera.valor);
  });
  const cancelar = suscribir((valor, meta) => {
    const enCache = meta?.fromCache === true;
    if (enCache && !confirmado) {
      if (!leido) {
        local = { valor };
        return;
      }
      if (mostrandoGuardado) return;
    }
    if (!enCache) confirmado = true;
    onData(valor);
    if (!enCache) void guardarCache(clave, valor);
  }, onError);
  return () => {
    activa = false;
    cancelar();
  };
}

/**
 * Carga puntual con caché (estadísticas propias): sin conexión devuelve lo guardado; con
 * conexión carga, guarda y devuelve. Si la carga falla y hay algo guardado, lo devuelve.
 */
export async function cargarConCache<T>(
  clave: string,
  online: boolean,
  cargar: () => Promise<T>,
  ttlMs: number = TTL_CACHE_MS,
): Promise<{ valor: T; guardadoEn: Date | null }> {
  if (!online) {
    const guardado = await leerCache<T>(clave, ttlMs);
    if (guardado) return guardado;
  }
  try {
    const valor = await cargar();
    void guardarCache(clave, valor);
    return { valor, guardadoEn: null };
  } catch (error) {
    const guardado = await leerCache<T>(clave, ttlMs);
    if (guardado) return guardado;
    throw error;
  }
}
