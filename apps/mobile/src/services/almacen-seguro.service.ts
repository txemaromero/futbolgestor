import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AESEncryptionKey,
  AESKeySize,
  AESSealedData,
  aesDecryptAsync,
  aesEncryptAsync,
} from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { aUtf8, desenvolver, deUtf8, envolver } from '../domain/offline/cifrado';

/**
 * Almacén cifrado para la caché offline y la cola (BL-22, ADR-0075). Cada valor se cifra con
 * AES-256-GCM antes de llegar a AsyncStorage:
 * - la llave es del dispositivo: se crea la primera vez y se guarda en el almacén seguro del
 *   sistema (Keystore en Android, llavero en iOS) sin salir de este dispositivo;
 * - cada valor va ligado a su clave de AsyncStorage (datos asociados), así que no sirve
 *   copiarlo a otra clave (la cola de otro usuario, por ejemplo);
 * - nunca se escribe nada en claro: si no hay llave, guardar falla.
 */

const LLAVE = 'futbolgestor.clave-datos';
const OPCIONES_LLAVE: SecureStore.SecureStoreOptions = {
  // Disponible con el móvil bloqueado (sincronizar en segundo plano) y sin copiarse a otro.
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

let llave: Promise<AESEncryptionKey> | null = null;

async function leerOCrearLlave(): Promise<AESEncryptionKey> {
  // Si el almacén seguro falla, el error sube: no se crea otra llave encima de la que hay.
  const guardada = await SecureStore.getItemAsync(LLAVE, OPCIONES_LLAVE);
  if (guardada) {
    try {
      return await AESEncryptionKey.import(guardada, 'hex');
    } catch {
      // Llave dañada: lo cifrado con ella ya no se puede leer; se sustituye.
    }
  }
  const nueva = await AESEncryptionKey.generate(AESKeySize.AES256);
  await SecureStore.setItemAsync(LLAVE, await nueva.encoded('hex'), OPCIONES_LLAVE);
  return nueva;
}

/** La llave del dispositivo (una sola vez por arranque; si falla, se reintenta la próxima). */
function obtenerLlave(): Promise<AESEncryptionKey> {
  llave ??= leerOCrearLlave().catch((error: unknown) => {
    llave = null;
    throw error;
  });
  return llave;
}

/** Solo para tests: olvida la llave en memoria, como al arrancar de nuevo la app. */
export function olvidarLlave(): void {
  llave = null;
}

/** Cifra y guarda un texto. Falla (sin escribir nada) si no hay llave o no se puede guardar. */
export async function guardarCifrado(clave: string, texto: string): Promise<void> {
  const sellado = await aesEncryptAsync(aUtf8(texto), await obtenerLlave(), {
    additionalData: aUtf8(clave),
  });
  await AsyncStorage.setItem(clave, envolver(await sellado.combined('base64')));
}

/**
 * Lee y descifra un texto; `null` si no hay nada. Lo que no se puede descifrar (sin cifrar,
 * de otra llave o de otra clave) no se volverá a poder leer: se borra y se devuelve `null`.
 * Si no hay llave, falla sin borrar nada (puede ser un fallo pasajero del almacén seguro).
 */
export async function leerCifrado(clave: string): Promise<string | null> {
  const valor = await AsyncStorage.getItem(clave);
  if (valor === null) return null;
  const base64 = desenvolver(valor);
  if (base64 !== null) {
    const llaveActual = await obtenerLlave();
    try {
      const bytes = await aesDecryptAsync(AESSealedData.fromCombined(base64), llaveActual, {
        additionalData: aUtf8(clave),
      });
      return deUtf8(bytes);
    } catch {
      // Etiqueta que no cuadra: otra llave, otra clave o el valor dañado.
    }
  }
  await AsyncStorage.removeItem(clave);
  return null;
}
