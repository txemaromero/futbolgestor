import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ReactNativeAsyncStorage } from 'firebase/auth';

import { guardarCifrado, leerCifrado } from '../services/almacen-seguro.service';

/**
 * Almacenamiento de la sesión de Firebase Auth (BL-26, ADR-0089). El SDK guarda en él al
 * usuario con sus tokens (`firebase:authUser:…`) y, al arrancar, comprueba que funciona
 * escribiendo y borrando una clave de prueba. Cada valor se cifra como la caché y la cola
 * (`almacen-seguro.service`, AES-256-GCM con la llave en el almacén seguro del sistema):
 * - guardar falla si no hay llave (nunca en claro); si falla ya al arrancar, el SDK deja la
 *   sesión en memoria y habrá que volver a entrar al reabrir la app;
 * - leer no falla: lo que no se puede leer (sin llave en ese momento, de otra llave o guardado
 *   antes sin cifrar) cuenta como que no hay sesión, para no romper el arranque de Auth.
 */
export const almacenSesion: ReactNativeAsyncStorage = {
  setItem: (clave, valor) => guardarCifrado(clave, valor),
  getItem: async (clave) => {
    try {
      return await leerCifrado(clave);
    } catch {
      return null;
    }
  },
  removeItem: (clave) => AsyncStorage.removeItem(clave),
};
