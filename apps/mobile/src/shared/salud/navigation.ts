import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

/**
 * Pantallas de salud (§8.6) en la pila de Gestión: salud del equipo (staff y coordinador),
 * detalle con seguimiento, formulario del staff, «Mi salud» (jugador y familiar), reporte
 * privado y ficha del equipo.
 */
export type SaludParamList = {
  SaludEquipo: undefined;
  SaludDetalle: { saludId: string };
  SaludForm: { saludId?: string; jugadorUid?: string } | undefined;
  MiSalud: undefined;
  ReportarSalud: { jugadorUid?: string } | undefined;
  FichaEquipo: undefined;
};

export type SaludNavigation = NativeStackNavigationProp<SaludParamList>;

export function useSaludNavigation(): SaludNavigation {
  return useNavigation<SaludNavigation>();
}

export interface SaludScreenProps<R extends keyof SaludParamList> {
  route: undefined extends SaludParamList[R]
    ? { params?: SaludParamList[R] }
    : { params: SaludParamList[R] };
}
