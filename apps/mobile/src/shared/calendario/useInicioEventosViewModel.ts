import { useNavigation } from '@react-navigation/native';
import { useMemo } from 'react';

import { useClub } from '../../contexts/ClubContext';
import type { TabNavigation } from '../../coordinator/navigation';
import { usePersonas } from '../../coordinator/useClubData';
import { eventosDelDia, proximosEventos } from '../../domain/eventos/calendario';
import { estaCancelado, type EventoCalendario } from '../../domain/eventos/evento';
import { inicioDelDia, sumarDias } from '../../domain/intervalos';
import { useRole } from '../../contexts/RoleContext';
import { useJugadoresPropios } from '../convocatorias/useConvocatoriaDatos';
import { useAlcanceRol, useEquiposActivos, useEventosRango } from './useEventos';

/** Días hacia delante que mira la pestaña Inicio. */
export const DIAS_INICIO = 14;
const MAX_PROXIMOS = 5;

export type ModoInicio = 'proximos' | 'hoy' | 'siguiente';

function useAbrirEvento() {
  const navigation = useNavigation<TabNavigation>();
  return {
    abrir: (e: EventoCalendario) =>
      navigation.navigate('calendario', {
        screen: 'EventoDetalle',
        params: { tipo: e.tipo, uid: e.uid },
      }),
    calendario: () => navigation.navigate('calendario'),
    paseLista: (e: EventoCalendario) =>
      navigation.navigate('calendario', {
        screen: 'PaseLista',
        params: { tipo: e.tipo, eventoUid: e.uid },
      }),
    partido: (e: EventoCalendario) =>
      navigation.navigate('calendario', { screen: 'PartidoEnVivo', params: { uid: e.uid } }),
  };
}

/**
 * Bloques de Inicio con eventos (§8.9): próximos eventos (entrenador), eventos de hoy
 * (ayudante) y próximo evento (jugador). La confirmación rápida llega con las convocatorias.
 */
export function useInicioEventosViewModel(modo: ModoInicio, ahora: Date = new Date()) {
  const alcance = useAlcanceRol();
  const hoy = inicioDelDia(ahora);
  const rango = { inicio: hoy, fin: sumarDias(hoy, modo === 'hoy' ? 1 : DIAS_INICIO) };
  const eventos = useEventosRango(alcance, rango);
  const equipos = useEquiposActivos();
  const nav = useAbrirEvento();

  const lista: EventoCalendario[] = !eventos
    ? []
    : modo === 'hoy'
      ? eventosDelDia(eventos, ahora).filter((e) => !estaCancelado(e))
      : proximosEventos(eventos, ahora, modo === 'siguiente' ? 1 : MAX_PROXIMOS);
  const varios = alcance === 'all' || (alcance?.length ?? 0) > 1;
  const propios = useJugadoresPropios();
  const { activeRole } = useRole();
  const nombres = new Map((equipos ?? []).map((e) => [e.uid, e.nombre]));

  return {
    state: {
      lista,
      loading: eventos === undefined,
      error: eventos === null && alcance !== null,
      equipo: (uid: string) => (varios ? nombres.get(uid) : undefined),
      ahora,
      /** Jugador: responde a la convocatoria del próximo evento desde Inicio (RNF-004). */
      propios,
      /** Staff: acceso directo a «Pasar lista» en los eventos de hoy (§8.9). */
      pasaLista: activeRole === 'ayudante' || activeRole === 'entrenador',
    },
    actions: nav,
  };
}

/**
 * Inicio del familiar (§8.9): una tarjeta por tutelado con su próximo evento. Nunca muestra
 * jugadores no vinculados (solo `miembro.jugadores_tutelados`).
 */
export function useTuteladosViewModel(ahora: Date = new Date()) {
  const { miembro } = useClub();
  const personas = usePersonas();
  const alcance = useAlcanceRol();
  const hoy = inicioDelDia(ahora);
  const eventos = useEventosRango(alcance, { inicio: hoy, fin: sumarDias(hoy, DIAS_INICIO) });
  const nav = useAbrirEvento();
  const tutelados = miembro?.jugadores_tutelados;

  const tarjetas = useMemo(
    () =>
      (tutelados ?? []).map((uid) => {
        const persona = personas?.find((p) => p.uid === uid);
        const equipoUid = persona?.equipo_uid ?? null;
        const proximo = equipoUid
          ? (proximosEventos(
              (eventos ?? []).filter((e) => e.equipo_uid === equipoUid),
              ahora,
              1,
            )[0] ?? null)
          : null;
        return {
          uid,
          nombre: persona ? `${persona.nombre} ${persona.apellidos}`.trim() : '',
          proximo,
        };
      }),
    // `ahora` es fijo durante la vida del panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tutelados, personas, eventos],
  );

  return {
    state: {
      tarjetas: tarjetas.filter((t) => t.nombre),
      loading: eventos === undefined || personas === undefined,
      ahora,
    },
    actions: nav,
  };
}
