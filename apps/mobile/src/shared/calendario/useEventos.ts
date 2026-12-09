import { useMemo } from 'react';

import { useClub } from '../../contexts/ClubContext';
import { useRole } from '../../contexts/RoleContext';
import { useEquipos } from '../../coordinator/useClubData';
import type { Loadable } from '../../domain/auth/session';
import {
  desdeEntrenamiento,
  desdePartido,
  eventosCalendario,
  type EventoCalendario,
} from '../../domain/eventos/evento';
import type { Intervalo } from '../../domain/intervalos';
import { isCoachOf, isCoordinator } from '../../domain/permissions';
import type { Entrenamiento, Equipo, EventoTipo, Partido } from '../../models';
import {
  subscribeEvento,
  subscribeEventos,
  type AlcanceEventos,
  type EventosRango,
} from '../../services/eventos.service';
import { useSubscription } from '../hooks/useSubscription';

/**
 * Datos del calendario para los ViewModels (§8.3): eventos de un rango en tiempo real,
 * alcance según el rol activo y equipos de la temporada activa.
 */

/** Equipos que ve el rol activo: todos (coordinador) o los suyos. `null` sin rol. */
export function useAlcanceRol(): AlcanceEventos | null {
  const { activeRole, visibleTeams } = useRole();
  if (!activeRole) return null;
  return visibleTeams;
}

function claveAlcance(alcance: AlcanceEventos): string {
  return alcance === 'all' ? '*' : [...alcance].sort().join(',');
}

/** Eventos con inicio en el rango, normalizados y ordenados. */
export function useEventosRango(
  alcance: AlcanceEventos | null,
  rango: Intervalo | null,
): Loadable<EventoCalendario[]> {
  const { clubId } = useClub();
  const key =
    clubId && alcance && rango
      ? `${clubId}|${claveAlcance(alcance)}|${rango.inicio.getTime()}|${rango.fin.getTime()}`
      : null;
  const datos = useSubscription<EventosRango>(key, (_key, onData, onError) =>
    // Con la misma clave, el club, el alcance y el rango son los de este render.
    subscribeEventos(
      clubId ?? '',
      alcance ?? [],
      rango?.inicio ?? new Date(0),
      rango?.fin ?? new Date(0),
      onData,
      onError,
    ),
  );
  return useMemo(
    () => (datos ? eventosCalendario(datos.entrenamientos, datos.partidos) : datos),
    [datos],
  );
}

/** Equipos de la temporada activa (nombres, categorías y plantillas). */
export function useEquiposActivos(): Loadable<Equipo[]> {
  const { temporada } = useClub();
  return useEquipos(temporada?.uid ?? null);
}

/** Equipos en los que el usuario puede programar eventos (coordinador: todos; entrenador: los suyos). */
export function equiposGestionables(
  equipos: readonly Equipo[] | null | undefined,
  activeRole: string | null,
  miembro: Parameters<typeof isCoordinator>[0],
): Equipo[] {
  if (!equipos || !miembro) return [];
  if (activeRole === 'coordinador' && isCoordinator(miembro)) {
    return equipos.filter((e) => e.es_activo);
  }
  if (activeRole === 'entrenador') {
    return equipos.filter((e) => e.es_activo && isCoachOf(miembro, e.uid));
  }
  return [];
}

/** Un evento en tiempo real: el documento y su forma de calendario. */
export function useEvento(
  tipo: EventoTipo,
  uid: string,
): { doc: Loadable<Entrenamiento | Partido>; evento: Loadable<EventoCalendario> } {
  const { clubId } = useClub();
  const doc = useSubscription<Entrenamiento | Partido>(
    clubId ? `${clubId}|${tipo}|${uid}` : null,
    (_k, onData, onError) => subscribeEvento(clubId ?? '', tipo, uid, onData, onError),
  );
  const evento = useMemo(() => {
    if (!doc) return doc;
    return tipo === 'partido'
      ? desdePartido(doc as Partido)
      : desdeEntrenamiento(doc as Entrenamiento);
  }, [doc, tipo]);
  return { doc, evento };
}
