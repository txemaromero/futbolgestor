import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import type { EventoTipo, FaseBienestar } from '../../models';

/**
 * Pantallas de eventos (§8.3), convocatorias (§8.4) y asistencia (§8.5) compartidas por la
 * pila del Calendario y la de Gestión. Los parámetros son IDs; `dia` es la clave 'YYYY-MM-DD'
 * del día propuesto.
 */
export type EventosParamList = {
  EventoDetalle: { tipo: EventoTipo; uid: string };
  EntrenamientoForm: { uid?: string; equipoUid?: string; dia?: string } | undefined;
  PartidoForm: { uid?: string; equipoUid?: string; dia?: string } | undefined;
  Historial: undefined;
  ConvocatoriaForm: { tipo: EventoTipo; eventoUid: string };
  ConvocatoriaPanel: { tipo: EventoTipo; eventoUid: string };
  PaseLista: { tipo: EventoTipo; eventoUid: string };
  BienestarForm: { tipo: EventoTipo; eventoUid: string; fase: FaseBienestar; jugadorUid: string };
  BienestarResumen: { tipo: EventoTipo; eventoUid: string };
  PartidoEnVivo: { uid: string };
};

export type CalendarioStackParamList = { CalendarioHome: undefined } & EventosParamList;

export type EventosNavigation = NativeStackNavigationProp<EventosParamList>;

export function useEventosNavigation(): EventosNavigation {
  return useNavigation<EventosNavigation>();
}

/** Props mínimas de una pantalla de eventos (válidas en cualquiera de las dos pilas). */
export interface EventoScreenProps<R extends keyof EventosParamList> {
  route: undefined extends EventosParamList[R]
    ? { params?: EventosParamList[R] }
    : { params: EventosParamList[R] };
}
