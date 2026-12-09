import { useMemo, useState } from 'react';

import { useClub } from '../../contexts/ClubContext';
import { useRole } from '../../contexts/RoleContext';
import { useCategorias } from '../../coordinator/useClubData';
import {
  claveDia,
  desdeClaveDia,
  eventosDelDia,
  filtrarEventos,
  FILTROS_VACIOS,
  marcasPorDia,
  rangoVista,
  type FiltrosEventos,
  type ModoCalendario,
} from '../../domain/eventos/calendario';
import type { EventoCalendario } from '../../domain/eventos/evento';
import { useJugadoresPropios, usePersonasPorUid } from '../convocatorias/useConvocatoriaDatos';
import { useEventosNavigation } from './navigation';
import {
  equiposGestionables,
  useAlcanceRol,
  useEquiposActivos,
  useEventosRango,
} from './useEventos';

/**
 * Calendario unificado (§8.3): vista semanal o mensual, lista de tarjetas del día elegido y,
 * para el coordinador, filtros por equipo, categoría y tipo. Cada rol ve solo sus equipos.
 */
export function useCalendarioViewModel(hoy: Date = new Date()) {
  const navigation = useEventosNavigation();
  const { activeRole, visibleTeams } = useRole();
  const { miembro, temporada } = useClub();
  const alcance = useAlcanceRol();
  const equipos = useEquiposActivos();
  const categorias = useCategorias();
  const propios = useJugadoresPropios();
  const personas = usePersonasPorUid();

  const [modo, setModo] = useState<ModoCalendario>('semana');
  const [diaSel, setDiaSel] = useState<string>(() => claveDia(hoy));
  const [mesVisible, setMesVisible] = useState<string>(() => claveDia(hoy));
  const [filtros, setFiltros] = useState<FiltrosEventos>(FILTROS_VACIOS);

  const dia = desdeClaveDia(diaSel) ?? hoy;
  const referencia = modo === 'mes' ? (desdeClaveDia(mesVisible) ?? dia) : dia;
  const rango = rangoVista(modo, referencia);
  const eventos = useEventosRango(alcance, rango);

  const listaEquipos = useMemo(() => equipos ?? [], [equipos]);
  const filtrados = useMemo(
    () => (eventos ? filtrarEventos(eventos, filtros, listaEquipos) : []),
    [eventos, filtros, listaEquipos],
  );
  const marcas = useMemo(() => marcasPorDia(filtrados), [filtrados]);
  const delDia: EventoCalendario[] = eventosDelDia(filtrados, dia);
  const nombreEquipo = useMemo(
    () => new Map(listaEquipos.map((e) => [e.uid, e.nombre])),
    [listaEquipos],
  );

  // Filtro por equipo: el coordinador entre todos; el resto, si ve más de uno.
  const opcionesEquipo = listaEquipos.filter(
    (e) =>
      (visibleTeams === 'all' || visibleTeams.includes(e.uid)) &&
      (!filtros.categoria_uid || e.categoria_uid === filtros.categoria_uid),
  );
  const esCoordinador = activeRole === 'coordinador';
  const gestionables = equiposGestionables(equipos, activeRole, miembro);
  const puedeCrear = Boolean(temporada) && gestionables.length > 0;
  const sinEquipos = !esCoordinador && visibleTeams !== 'all' && visibleTeams.length === 0;

  const seleccionarDia = (clave: string) => {
    if (!desdeClaveDia(clave)) return;
    setDiaSel(clave);
    setMesVisible(clave);
  };
  const equipoPropuesto =
    filtros.equipo_uid ?? (gestionables.length === 1 ? gestionables[0]?.uid : undefined);

  return {
    state: {
      modo,
      diaSel,
      dia,
      loading: eventos === undefined,
      error: eventos === null && alcance !== null,
      marcas,
      delDia,
      filtros,
      esCoordinador,
      mostrarFiltroEquipo: esCoordinador || opcionesEquipo.length > 1,
      opcionesEquipo,
      categorias: esCoordinador ? (categorias ?? []) : [],
      puedeCrear,
      sinEquipos,
      nombreEquipo,
      hoy,
      /** Jugador o tutelados: se muestra su respuesta en cada tarjeta (§8.3). */
      propios,
      nombre: personas.nombre,
    },
    actions: {
      setModo: (m: ModoCalendario) => {
        setModo(m);
        setMesVisible(diaSel);
      },
      seleccionarDia,
      cambiarMes: (clave: string) => {
        if (desdeClaveDia(clave)) setMesVisible(clave);
      },
      irAHoy: () => seleccionarDia(claveDia(hoy)),
      setFiltro: <K extends keyof FiltrosEventos>(k: K, v: FiltrosEventos[K]) =>
        setFiltros((f) => ({
          ...f,
          [k]: v,
          // Cambiar de categoría deja de filtrar por un equipo de otra categoría.
          ...(k === 'categoria_uid' ? { equipo_uid: null } : {}),
        })),
      abrir: (e: EventoCalendario) =>
        navigation.navigate('EventoDetalle', { tipo: e.tipo, uid: e.uid }),
      nuevoEntrenamiento: () =>
        navigation.navigate('EntrenamientoForm', { dia: diaSel, equipoUid: equipoPropuesto }),
      nuevoPartido: () =>
        navigation.navigate('PartidoForm', { dia: diaSel, equipoUid: equipoPropuesto }),
      historial: () => navigation.navigate('Historial'),
    },
  };
}
