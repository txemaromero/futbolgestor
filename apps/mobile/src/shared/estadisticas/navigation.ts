import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

/**
 * Pantallas de estadísticas (§8.8) en la pila de Gestión:
 * - jugador: «Mis estadísticas» (jugador), las del tutelado (familiar) o las de un jugador del
 *   equipo (staff y coordinador, con `jugadorUid`, `equipoUid` y su `temporadaUid`);
 * - equipo: el equipo activo (entrenador), el del ayudante o uno de la tabla del club (con su
 *   `temporadaUid`);
 * - club: la tabla por equipo y categoría (coordinador).
 * Sin `temporadaUid`, la temporada activa (BL-19: sin equipo por parámetro, se puede elegir).
 */
export type EstadisticasParamList = {
  EstadisticasJugador:
    { jugadorUid?: string; equipoUid?: string; temporadaUid?: string } | undefined;
  EstadisticasEquipo: { equipoUid?: string; temporadaUid?: string } | undefined;
  EstadisticasClub: undefined;
};

export type EstadisticasNavigation = NativeStackNavigationProp<EstadisticasParamList>;

export function useEstadisticasNavigation(): EstadisticasNavigation {
  return useNavigation<EstadisticasNavigation>();
}

export interface EstadisticasScreenProps<R extends keyof EstadisticasParamList> {
  route: undefined extends EstadisticasParamList[R]
    ? { params?: EstadisticasParamList[R] }
    : { params: EstadisticasParamList[R] };
}
