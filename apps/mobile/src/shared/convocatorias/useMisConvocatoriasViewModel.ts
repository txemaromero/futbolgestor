import { useNavigation } from '@react-navigation/native';
import { useMemo } from 'react';

import { useClub } from '../../contexts/ClubContext';
import { useRole } from '../../contexts/RoleContext';
import type { TabNavigation } from '../../coordinator/navigation';
import {
  admiteRespuestas,
  convocadosDe,
  estadoVisible,
  resumenRespuestas,
} from '../../domain/convocatorias/convocatoria';
import { inicioDelDia, sumarDias } from '../../domain/intervalos';
import { formatPercent, useI18n } from '../../i18n';
import type { Convocatoria } from '../../models';
import { subscribeMisConvocatorias } from '../../services/convocatorias.service';
import { useSubscription } from '../hooks/useSubscription';
import { useEventosNavigation } from '../calendario/navigation';
import { useAlcanceRol, useEventosRango } from '../calendario/useEventos';
import { useConvocatoria, useJugadoresPropios, useRespuestas } from './useConvocatoriaDatos';

/** Convocatorias visibles de los jugadores propios desde ayer (las próximas y las de hoy). */
function useConvocatoriasPropias(ahora: Date) {
  const { clubId } = useClub();
  const jugadores = useJugadoresPropios();
  const desde = sumarDias(inicioDelDia(ahora), -1);
  const lista = useSubscription<Convocatoria[]>(
    clubId && jugadores.length > 0
      ? `${clubId}|mis|${[...jugadores].sort().join(',')}|${desde.getTime()}`
      : null,
    (_k, onData, onError) =>
      subscribeMisConvocatorias(clubId ?? '', jugadores, desde, onData, onError),
  );
  return { lista, jugadores };
}

/**
 * «Mis convocatorias» (jugador) y «Convocatorias de tus jugadores» (familiar) (§8.9): cada
 * convocatoria con la respuesta de cada jugador propio convocado.
 */
export function useMisConvocatoriasViewModel(ahora: Date = new Date()) {
  const { activeRole } = useRole();
  const navigation = useEventosNavigation();
  const { lista, jugadores } = useConvocatoriasPropias(ahora);
  const items = useMemo(
    () =>
      (lista ?? []).map((c) => ({
        conv: c,
        estado: estadoVisible(c, ahora),
        jugadores: jugadores.filter((j) => convocadosDe(c).includes(j)),
      })),
    // `ahora` es fijo durante la vida de la pantalla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lista, jugadores],
  );
  return {
    state: {
      familiar: activeRole === 'familiar',
      cargando: lista === undefined && jugadores.length > 0,
      items,
    },
    actions: {
      abrir: (c: Convocatoria) =>
        navigation.navigate('EventoDetalle', { tipo: c.evento_tipo, uid: c.evento_uid }),
    },
  };
}

/** Inicio del jugador: convocatorias abiertas con respuesta rápida (≤ 3 pasos, RNF-004). */
export function useConvocatoriasPendientesViewModel(ahora: Date = new Date()) {
  const navigation = useNavigation<TabNavigation>();
  const { lista, jugadores } = useConvocatoriasPropias(ahora);
  const abiertas = (lista ?? []).filter((c) => admiteRespuestas(c, ahora));
  return {
    state: { cargando: lista === undefined && jugadores.length > 0, abiertas, jugadores },
    actions: {
      abrir: (c: Convocatoria) =>
        navigation.navigate('calendario', {
          screen: 'EventoDetalle',
          params: { tipo: c.evento_tipo, uid: c.evento_uid },
        }),
    },
  };
}

/** Inicio del entrenador: convocatorias de los próximos 14 días con su % de respuesta. */
export function useConvocatoriasRespuestaViewModel(ahora: Date = new Date()) {
  const alcance = useAlcanceRol();
  const hoy = inicioDelDia(ahora);
  const eventos = useEventosRango(alcance, { inicio: hoy, fin: sumarDias(hoy, 14) });
  const navigation = useNavigation<TabNavigation>();
  const conConvocatoria = (eventos ?? []).filter(
    (e) => e.convocatoria_uid && e.estado !== 'cancelado',
  );
  return {
    state: { cargando: eventos === undefined, eventos: conConvocatoria },
    actions: {
      panel: (tipo: Convocatoria['evento_tipo'], eventoUid: string) =>
        navigation.navigate('calendario', {
          screen: 'ConvocatoriaPanel',
          params: { tipo, eventoUid },
        }),
    },
  };
}

/** Una fila del bloque del entrenador: «12 de 18 respuestas (67 %)». */
export function useResumenConvocatoriaViewModel(convId: string | undefined) {
  const { language } = useI18n();
  const conv = useConvocatoria(convId);
  const respuestas = useRespuestas(conv && conv.estado !== 'borrador' ? conv.uid : null);
  const resumen = conv ? resumenRespuestas(convocadosDe(conv), respuestas ?? []) : null;
  return {
    conv: conv ?? null,
    resumen,
    porcentaje:
      resumen?.porcentaje === null || resumen?.porcentaje === undefined
        ? '—'
        : formatPercent(language, resumen.porcentaje),
  };
}
