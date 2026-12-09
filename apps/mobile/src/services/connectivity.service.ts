import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

/**
 * Conectividad del dispositivo (§13): comprobación puntual (primer login sin conexión, §8.1) y
 * escucha de los cambios para el `ConnectivityContext` (banner y cola offline).
 */

/** `isInternetReachable` puede ser `null` mientras se comprueba: solo `false` cuenta como sin red. */
export function hayConexion(state: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>) {
  return state.isConnected !== false && state.isInternetReachable !== false;
}

export async function isOnline(): Promise<boolean> {
  return hayConexion(await NetInfo.fetch());
}

/** Avisa de cada cambio de conexión; devuelve la función para dejar de escuchar. */
export function escucharConexion(onCambio: (online: boolean) => void): () => void {
  return NetInfo.addEventListener((state) => onCambio(hayConexion(state)));
}
