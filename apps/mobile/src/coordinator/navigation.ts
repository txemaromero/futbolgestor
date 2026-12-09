import type { NavigatorScreenParams } from '@react-navigation/native';
import { useNavigation } from '@react-navigation/native';
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';

import type { GestionSection, TabKey } from '../domain/roles';
import type { Rol } from '../models';
import type { CalendarioStackParamList, EventosParamList } from '../shared/calendario/navigation';
import type { DocumentosParamList } from '../shared/documentos/navigation';
import type { EstadisticasParamList } from '../shared/estadisticas/navigation';
import type { SaludParamList } from '../shared/salud/navigation';

/**
 * Pila de la pestaña Gestión (§8.2, §8.9): secciones del coordinador y, para el entrenador,
 * equipo activo, entrenamientos y partidos (con las pantallas de eventos compartidas con el
 * Calendario). Cada sección tiene su lista y su formulario; los parámetros son IDs.
 */
export type GestionStackParamList = EventosParamList &
  SaludParamList &
  EstadisticasParamList &
  DocumentosParamList & {
    GestionHome: undefined;
    Club: undefined;
    Temporadas: undefined;
    TemporadaForm: { temporadaUid?: string } | undefined;
    CopiarEstructura: undefined;
    Categorias: undefined;
    CategoriaForm: { categoriaUid?: string } | undefined;
    Divisiones: undefined;
    DivisionForm: { divisionUid?: string } | undefined;
    Equipos: undefined;
    EquipoForm: { equipoUid?: string } | undefined;
    EquipoDetalle: { equipoUid: string };
    AsignarJugadores: { equipoUid: string };
    AsignarStaff: { equipoUid: string };
    Personas: undefined;
    PersonaForm: { personaUid?: string } | undefined;
    SistemasJuego: undefined;
    SistemaEditor: { sistemaUid?: string } | undefined;
    Recursos: undefined;
    RecursoForm: { recursoUid?: string } | undefined;
    Disponibilidad: undefined;
    Solicitudes: undefined;
    Auditoria: undefined;
    EquipoActivo: undefined;
    Entrenamientos: undefined;
    Partidos: undefined;
    MisConvocatorias: undefined;
  };

export type GestionRoute = keyof GestionStackParamList;
/** Rutas que se pueden abrir sin parámetros obligatorios. */
export type GestionRouteSinParams = {
  [K in GestionRoute]: undefined extends GestionStackParamList[K] ? K : never;
}[GestionRoute];
export type GestionNavigation = NativeStackNavigationProp<GestionStackParamList>;
export type GestionScreenProps<R extends GestionRoute> = NativeStackScreenProps<
  GestionStackParamList,
  R
>;

/** Pestañas del panel: Gestión anida la pila del coordinador. */
export type TabParamList = {
  inicio: undefined;
  calendario: NavigatorScreenParams<CalendarioStackParamList> | undefined;
  gestion: NavigatorScreenParams<GestionStackParamList> | undefined;
  perfil: undefined;
};

/** Comprobación de tipos: hay una entrada por pestaña. */
export type TabsCubiertas = TabKey extends keyof TabParamList ? true : never;

export type TabNavigation = BottomTabNavigationProp<TabParamList>;

export function useGestionNavigation(): GestionNavigation {
  return useNavigation<GestionNavigation>();
}

/**
 * Abre una ruta de Gestión sin parámetros. Con tantas rutas, TypeScript no distribuye la unión
 * sobre las sobrecargas de `navigate` (límite de 25 combinaciones), así que se tipa aquí una vez.
 */
export function abrirRutaGestion(navigation: GestionNavigation, ruta: GestionRouteSinParams): void {
  (navigation.navigate as (ruta: GestionRouteSinParams) => void)(ruta);
}

/** Abre una ruta de Gestión desde otra pestaña (accesos rápidos del Inicio). */
export function abrirGestionDesdeTab(navigation: TabNavigation, ruta: GestionRouteSinParams): void {
  (navigation.navigate as (tab: 'gestion', params: { screen: GestionRouteSinParams }) => void)(
    'gestion',
    { screen: ruta },
  );
}

/** Pantalla de cada sección de Gestión del coordinador (las demás llegan con sus fases). */
export const RUTA_SECCION: Partial<Record<GestionSection, GestionRouteSinParams>> = {
  club: 'Club',
  temporadas: 'Temporadas',
  categorias: 'Categorias',
  divisiones: 'Divisiones',
  equipos: 'Equipos',
  personas: 'Personas',
  sistemasJuego: 'SistemasJuego',
  recursos: 'Recursos',
  solicitudes: 'Solicitudes',
  auditoria: 'Auditoria',
  estadisticasClub: 'EstadisticasClub',
  documentosMedicos: 'DocumentosEquipo',
};

/** Secciones de Gestión del entrenador con pantalla (Fase 4; el resto llega con sus fases). */
export const RUTA_SECCION_ENTRENADOR: Partial<Record<GestionSection, GestionRouteSinParams>> = {
  equipoActivo: 'EquipoActivo',
  entrenamientos: 'Entrenamientos',
  partidos: 'Partidos',
  fichaEquipo: 'FichaEquipo',
  estadisticasEquipo: 'EstadisticasEquipo',
  saludEquipo: 'SaludEquipo',
  documentosEquipo: 'DocumentosEquipo',
};

/** Ayudante (Fases 6 y 8): ficha y estadísticas del equipo. */
export const RUTA_SECCION_AYUDANTE: Partial<Record<GestionSection, GestionRouteSinParams>> = {
  fichaEquipo: 'FichaEquipo',
  estadisticasEquipo: 'EstadisticasEquipo',
};

/** Jugador y familiar (Fases 5, 6, 8 y 10): convocatorias, estadísticas, salud y documentos. */
export const RUTA_SECCION_JUGADOR: Partial<Record<GestionSection, GestionRouteSinParams>> = {
  misConvocatorias: 'MisConvocatorias',
  misEstadisticas: 'EstadisticasJugador',
  miSalud: 'MiSalud',
  misDocumentos: 'Documentos',
};
export const RUTA_SECCION_FAMILIAR: Partial<Record<GestionSection, GestionRouteSinParams>> = {
  convocatoriasTutelado: 'MisConvocatorias',
  estadisticasTutelado: 'EstadisticasJugador',
  saludTutelado: 'MiSalud',
  documentosTutelado: 'Documentos',
};

/** Pantalla de cada sección de Gestión según el rol activo: todas las que ve el rol tienen una. */
export const RUTAS_GESTION: Readonly<
  Record<Rol, Partial<Record<GestionSection, GestionRouteSinParams>>>
> = {
  coordinador: RUTA_SECCION,
  entrenador: RUTA_SECCION_ENTRENADOR,
  ayudante: RUTA_SECCION_AYUDANTE,
  jugador: RUTA_SECCION_JUGADOR,
  familiar: RUTA_SECCION_FAMILIAR,
};
