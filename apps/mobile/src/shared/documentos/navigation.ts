import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

/**
 * Documentos médicos (§8.10) en la pila de Gestión:
 * - `Documentos`: los de un jugador («Mis documentos», los del tutelado con selector, o los de
 *   un jugador para el entrenador y el coordinador). Con `documentoId` (notificación de
 *   caducidad) busca el jugador del documento y lo destaca;
 * - `DocumentoForm`: subir uno nuevo (coordinador y familia) o editar sus datos (coordinador);
 * - `DocumentosEquipo`: jugadores con el estado de sus documentos (entrenador: equipo activo;
 *   coordinador: por equipo y con el filtro «Requieren atención»).
 */
export type DocumentosParamList = {
  Documentos: { jugadorUid?: string; documentoId?: string } | undefined;
  DocumentoForm: { jugadorUid: string; documentoId?: string };
  DocumentosEquipo: undefined;
};

export type DocumentosNavigation = NativeStackNavigationProp<DocumentosParamList>;

export function useDocumentosNavigation(): DocumentosNavigation {
  return useNavigation<DocumentosNavigation>();
}

export interface DocumentosScreenProps<R extends keyof DocumentosParamList> {
  route: undefined extends DocumentosParamList[R]
    ? { params?: DocumentosParamList[R] }
    : { params: DocumentosParamList[R] };
}
