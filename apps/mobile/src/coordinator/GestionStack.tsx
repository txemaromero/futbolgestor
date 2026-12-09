import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useRole } from '../contexts/RoleContext';
import {
  EntrenamientosScreen,
  EquipoActivoScreen,
  PartidosScreen,
} from '../entrenador/EventosEquipoScreens';
import { useI18n } from '../i18n';
import { PaseListaScreen } from '../shared/asistencia/PaseListaScreen';
import { BienestarResumenScreen } from '../shared/bienestar/BienestarResumenScreen';
import { EventoDetalleScreen } from '../shared/calendario/EventoDetalleScreen';
import { PartidoEnVivoScreen } from '../shared/partido/PartidoEnVivoScreen';
import { EntrenamientoFormScreen, PartidoFormScreen } from '../shared/calendario/EventoFormScreens';
import { ConvocatoriaFormScreen } from '../shared/convocatorias/ConvocatoriaFormScreen';
import { ConvocatoriaPanelScreen } from '../shared/convocatorias/ConvocatoriaPanelScreen';
import { MisConvocatoriasScreen } from '../shared/convocatorias/MisConvocatoriasScreen';
import {
  EstadisticasClubScreen,
  EstadisticasEquipoScreen,
  EstadisticasJugadorScreen,
} from '../shared/estadisticas/EstadisticasScreens';
import {
  DocumentoFormScreen,
  DocumentosEquipoScreen,
  DocumentosScreen,
} from '../shared/documentos/DocumentosScreens';
import { GestionScreen } from '../shared/gestion/GestionScreen';
import {
  FichaEquipoScreen,
  MiSaludScreen,
  ReportarSaludScreen,
  SaludDetalleScreen,
  SaludEquipoScreen,
  SaludFormScreen,
} from '../shared/salud/SaludScreens';
import { AuditoriaScreen } from './auditoria/AuditoriaScreen';
import { ClubScreen } from './club/ClubScreen';
import { AsignarJugadoresScreen, AsignarStaffScreen } from './equipos/AsignarScreens';
import { EquipoDetalleScreen, EquipoFormScreen, EquiposScreen } from './equipos/EquiposScreens';
import {
  CategoriaFormScreen,
  CategoriasScreen,
  DivisionesScreen,
  DivisionFormScreen,
  RecursoFormScreen,
  RecursosScreen,
} from './estructura/EstructuraScreens';
import type { GestionStackParamList } from './navigation';
import { PersonaFormScreen, PersonasScreen } from './personas/PersonasScreens';
import { DisponibilidadScreen } from './recursos/DisponibilidadScreen';
import { SistemaEditorScreen, SistemasScreen } from './sistemas/SistemasScreens';
import { SolicitudesScreen } from './solicitudes/SolicitudesScreen';
import { TemporadaSeleccionProvider } from './TemporadaSeleccion';
import {
  CopiarEstructuraScreen,
  TemporadaFormScreen,
  TemporadasScreen,
} from './temporadas/TemporadasScreens';

const Stack = createNativeStackNavigator<GestionStackParamList>();

/**
 * Pestaña Gestión (§8.9) como pila: la lista de secciones del rol; para el coordinador, las
 * pantallas de la Fase 3, y para el entrenador, equipo activo, entrenamientos y partidos
 * (Fase 4). Los documentos médicos (Fase 10) no están en la pila del ayudante (ADR-0017).
 * Botón «volver» persistente en las secundarias (§10).
 */
export function GestionStack() {
  const { t } = useI18n();
  const { activeRole } = useRole();
  const secundaria = { headerShown: true, headerBackTitle: t('common.back') };
  const titulo = (title: string) => ({ ...secundaria, title });

  const navigator = (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="GestionHome" component={GestionScreen} />
      {activeRole === 'coordinador' ? (
        <>
          <Stack.Screen
            name="Club"
            component={ClubScreen}
            options={titulo(t('gestion.sections.club'))}
          />
          <Stack.Screen
            name="Temporadas"
            component={TemporadasScreen}
            options={titulo(t('gestion.sections.temporadas'))}
          />
          <Stack.Screen
            name="TemporadaForm"
            component={TemporadaFormScreen}
            options={titulo(t('gestion.sections.temporadas'))}
          />
          <Stack.Screen
            name="CopiarEstructura"
            component={CopiarEstructuraScreen}
            options={titulo(t('coordinador.copia.titulo'))}
          />
          <Stack.Screen
            name="Categorias"
            component={CategoriasScreen}
            options={titulo(t('gestion.sections.categorias'))}
          />
          <Stack.Screen
            name="CategoriaForm"
            component={CategoriaFormScreen}
            options={titulo(t('gestion.sections.categorias'))}
          />
          <Stack.Screen
            name="Divisiones"
            component={DivisionesScreen}
            options={titulo(t('gestion.sections.divisiones'))}
          />
          <Stack.Screen
            name="DivisionForm"
            component={DivisionFormScreen}
            options={titulo(t('gestion.sections.divisiones'))}
          />
          <Stack.Screen
            name="Equipos"
            component={EquiposScreen}
            options={titulo(t('gestion.sections.equipos'))}
          />
          <Stack.Screen
            name="EquipoForm"
            component={EquipoFormScreen}
            options={titulo(t('gestion.sections.equipos'))}
          />
          <Stack.Screen
            name="EquipoDetalle"
            component={EquipoDetalleScreen}
            options={titulo(t('gestion.sections.equipos'))}
          />
          <Stack.Screen
            name="AsignarJugadores"
            component={AsignarJugadoresScreen}
            options={titulo(t('coordinador.equipos.plantilla'))}
          />
          <Stack.Screen
            name="AsignarStaff"
            component={AsignarStaffScreen}
            options={titulo(t('coordinador.equipos.staff'))}
          />
          <Stack.Screen
            name="Personas"
            component={PersonasScreen}
            options={titulo(t('gestion.sections.personas'))}
          />
          <Stack.Screen
            name="PersonaForm"
            component={PersonaFormScreen}
            options={titulo(t('gestion.sections.personas'))}
          />
          <Stack.Screen
            name="SistemasJuego"
            component={SistemasScreen}
            options={titulo(t('gestion.sections.sistemasJuego'))}
          />
          <Stack.Screen
            name="SistemaEditor"
            component={SistemaEditorScreen}
            options={titulo(t('gestion.sections.sistemasJuego'))}
          />
          <Stack.Screen
            name="Recursos"
            component={RecursosScreen}
            options={titulo(t('gestion.sections.recursos'))}
          />
          <Stack.Screen
            name="RecursoForm"
            component={RecursoFormScreen}
            options={titulo(t('gestion.sections.recursos'))}
          />
          <Stack.Screen
            name="Disponibilidad"
            component={DisponibilidadScreen}
            options={titulo(t('coordinador.recursos.disponibilidad'))}
          />
          <Stack.Screen
            name="Solicitudes"
            component={SolicitudesScreen}
            options={titulo(t('gestion.sections.solicitudes'))}
          />
          <Stack.Screen
            name="Auditoria"
            component={AuditoriaScreen}
            options={titulo(t('gestion.sections.auditoria'))}
          />
          <Stack.Screen
            name="EstadisticasClub"
            component={EstadisticasClubScreen}
            options={titulo(t('gestion.sections.estadisticasClub'))}
          />
          <Stack.Screen
            name="EstadisticasEquipo"
            component={EstadisticasEquipoScreen}
            options={titulo(t('gestion.sections.estadisticasEquipo'))}
          />
          <Stack.Screen
            name="EstadisticasJugador"
            component={EstadisticasJugadorScreen}
            options={titulo(t('estadisticas.titulo'))}
          />
          <Stack.Screen
            name="SaludEquipo"
            component={SaludEquipoScreen}
            options={titulo(t('salud.equipo.titulo'))}
          />
          <Stack.Screen
            name="SaludDetalle"
            component={SaludDetalleScreen}
            options={titulo(t('salud.titulo'))}
          />
          <Stack.Screen
            name="SaludForm"
            component={SaludFormScreen}
            options={titulo(t('salud.titulo'))}
          />
          <Stack.Screen
            name="DocumentosEquipo"
            component={DocumentosEquipoScreen}
            options={titulo(t('gestion.sections.documentosMedicos'))}
          />
          <Stack.Screen
            name="Documentos"
            component={DocumentosScreen}
            options={titulo(t('documentos.titulo'))}
          />
          <Stack.Screen
            name="DocumentoForm"
            component={DocumentoFormScreen}
            options={titulo(t('documentos.titulo'))}
          />
        </>
      ) : null}
      {activeRole === 'entrenador' ? (
        <>
          <Stack.Screen
            name="EquipoActivo"
            component={EquipoActivoScreen}
            options={titulo(t('gestion.sections.equipoActivo'))}
          />
          <Stack.Screen
            name="Entrenamientos"
            component={EntrenamientosScreen}
            options={titulo(t('gestion.sections.entrenamientos'))}
          />
          <Stack.Screen
            name="Partidos"
            component={PartidosScreen}
            options={titulo(t('gestion.sections.partidos'))}
          />
          <Stack.Screen
            name="EventoDetalle"
            component={EventoDetalleScreen}
            options={titulo(t('calendar.title'))}
          />
          <Stack.Screen
            name="PartidoEnVivo"
            component={PartidoEnVivoScreen}
            options={titulo(t('partido.titulo'))}
          />
          <Stack.Screen
            name="EntrenamientoForm"
            component={EntrenamientoFormScreen}
            options={titulo(t('eventos.tipos.entrenamiento'))}
          />
          <Stack.Screen
            name="PartidoForm"
            component={PartidoFormScreen}
            options={titulo(t('eventos.tipos.partido'))}
          />
          <Stack.Screen
            name="ConvocatoriaForm"
            component={ConvocatoriaFormScreen}
            options={titulo(t('convocatorias.titulo'))}
          />
          <Stack.Screen
            name="ConvocatoriaPanel"
            component={ConvocatoriaPanelScreen}
            options={titulo(t('convocatorias.titulo'))}
          />
          <Stack.Screen
            name="PaseLista"
            component={PaseListaScreen}
            options={titulo(t('eventos.detalle.asistencia'))}
          />
          <Stack.Screen
            name="BienestarResumen"
            component={BienestarResumenScreen}
            options={titulo(t('bienestar.titulo'))}
          />
          <Stack.Screen
            name="SaludEquipo"
            component={SaludEquipoScreen}
            options={titulo(t('salud.equipo.titulo'))}
          />
          <Stack.Screen
            name="SaludDetalle"
            component={SaludDetalleScreen}
            options={titulo(t('salud.titulo'))}
          />
          <Stack.Screen
            name="SaludForm"
            component={SaludFormScreen}
            options={titulo(t('salud.titulo'))}
          />
          <Stack.Screen
            name="FichaEquipo"
            component={FichaEquipoScreen}
            options={titulo(t('salud.ficha.titulo'))}
          />
          <Stack.Screen
            name="EstadisticasEquipo"
            component={EstadisticasEquipoScreen}
            options={titulo(t('gestion.sections.estadisticasEquipo'))}
          />
          <Stack.Screen
            name="EstadisticasJugador"
            component={EstadisticasJugadorScreen}
            options={titulo(t('estadisticas.titulo'))}
          />
          <Stack.Screen
            name="DocumentosEquipo"
            component={DocumentosEquipoScreen}
            options={titulo(t('gestion.sections.documentosEquipo'))}
          />
          <Stack.Screen
            name="Documentos"
            component={DocumentosScreen}
            options={titulo(t('documentos.titulo'))}
          />
          <Stack.Screen
            name="DocumentoForm"
            component={DocumentoFormScreen}
            options={titulo(t('documentos.titulo'))}
          />
        </>
      ) : null}
      {activeRole === 'ayudante' ? (
        <>
          <Stack.Screen
            name="FichaEquipo"
            component={FichaEquipoScreen}
            options={titulo(t('salud.ficha.titulo'))}
          />
          <Stack.Screen
            name="EstadisticasEquipo"
            component={EstadisticasEquipoScreen}
            options={titulo(t('gestion.sections.estadisticasEquipo'))}
          />
          <Stack.Screen
            name="EstadisticasJugador"
            component={EstadisticasJugadorScreen}
            options={titulo(t('estadisticas.titulo'))}
          />
          <Stack.Screen
            name="SaludDetalle"
            component={SaludDetalleScreen}
            options={titulo(t('salud.titulo'))}
          />
        </>
      ) : null}
      {activeRole === 'jugador' || activeRole === 'familiar' ? (
        <>
          <Stack.Screen
            name="MisConvocatorias"
            component={MisConvocatoriasScreen}
            options={titulo(
              t(
                activeRole === 'familiar'
                  ? 'gestion.sections.convocatoriasTutelado'
                  : 'gestion.sections.misConvocatorias',
              ),
            )}
          />
          <Stack.Screen
            name="EventoDetalle"
            component={EventoDetalleScreen}
            options={titulo(t('calendar.title'))}
          />
          <Stack.Screen
            name="PartidoEnVivo"
            component={PartidoEnVivoScreen}
            options={titulo(t('partido.titulo'))}
          />
          <Stack.Screen
            name="MiSalud"
            component={MiSaludScreen}
            options={titulo(t('salud.titulo'))}
          />
          <Stack.Screen
            name="EstadisticasJugador"
            component={EstadisticasJugadorScreen}
            options={titulo(
              t(
                activeRole === 'familiar'
                  ? 'gestion.sections.estadisticasTutelado'
                  : 'gestion.sections.misEstadisticas',
              ),
            )}
          />
          <Stack.Screen
            name="ReportarSalud"
            component={ReportarSaludScreen}
            options={titulo(t('salud.titulo'))}
          />
          <Stack.Screen
            name="SaludDetalle"
            component={SaludDetalleScreen}
            options={titulo(t('salud.titulo'))}
          />
          <Stack.Screen
            name="Documentos"
            component={DocumentosScreen}
            options={titulo(t('documentos.titulo'))}
          />
          <Stack.Screen
            name="DocumentoForm"
            component={DocumentoFormScreen}
            options={titulo(t('documentos.titulo'))}
          />
        </>
      ) : null}
    </Stack.Navigator>
  );
  // La temporada seleccionada solo la necesitan las pantallas del coordinador.
  return activeRole === 'coordinador' ? (
    <TemporadaSeleccionProvider>{navigator}</TemporadaSeleccionProvider>
  ) : (
    navigator
  );
}
