import { useMemo } from 'react';

import { useClub } from '../../contexts/ClubContext';
import { useRole } from '../../contexts/RoleContext';
import { usePersonas } from '../../coordinator/useClubData';
import type { Loadable } from '../../domain/auth/session';
import { isAssistantOf, isCoachOf, isCoordinator } from '../../domain/permissions';
import type { Convocatoria, Persona, RespuestaConvocatoria } from '../../models';
import {
  subscribeConvocatoria,
  subscribeRespuesta,
  subscribeRespuestas,
} from '../../services/convocatorias.service';
import { useSubscription } from '../hooks/useSubscription';

/**
 * Datos de convocatorias para los ViewModels (§8.4): la convocatoria de un evento (por su
 * `convocatoria_uid`), sus respuestas y quién puede convocar o pasar lista.
 */

export function useConvocatoria(convId: string | null | undefined): Loadable<Convocatoria> {
  const { clubId } = useClub();
  return useSubscription<Convocatoria>(
    clubId && convId ? `${clubId}|${convId}` : null,
    (_k, onData, onError) => subscribeConvocatoria(clubId ?? '', convId ?? '', onData, onError),
  );
}

/** Todas las respuestas (solo staff y coordinador). */
export function useRespuestas(
  convId: string | null | undefined,
): Loadable<RespuestaConvocatoria[]> {
  const { clubId } = useClub();
  return useSubscription<RespuestaConvocatoria[]>(
    clubId && convId ? `${clubId}|${convId}|todas` : null,
    (_k, onData, onError) => subscribeRespuestas(clubId ?? '', convId ?? '', onData, onError),
  );
}

/** La respuesta de un jugador (él mismo o su familia). */
export function useRespuesta(
  convId: string | null | undefined,
  jugadorUid: string | null | undefined,
): Loadable<RespuestaConvocatoria> {
  const { clubId } = useClub();
  return useSubscription<RespuestaConvocatoria>(
    clubId && convId && jugadorUid ? `${clubId}|${convId}|${jugadorUid}` : null,
    (_k, onData, onError) =>
      subscribeRespuesta(clubId ?? '', convId ?? '', jugadorUid ?? '', onData, onError),
  );
}

/** Con el rol activo: coordinador o entrenador del equipo convocan (§7.2). */
export function puedeConvocar(
  activeRole: string | null,
  miembro: Parameters<typeof isCoordinator>[0],
  equipoUid: string,
): boolean {
  if (activeRole === 'coordinador') return isCoordinator(miembro);
  if (activeRole === 'entrenador') return isCoachOf(miembro, equipoUid);
  return false;
}

/** Con el rol activo: coordinador, entrenador o ayudante del equipo pasan lista (§7.2). */
export function esStaffDelEquipo(
  activeRole: string | null,
  miembro: Parameters<typeof isCoordinator>[0],
  equipoUid: string,
): boolean {
  if (activeRole === 'ayudante') return isAssistantOf(miembro, equipoUid);
  return puedeConvocar(activeRole, miembro, equipoUid);
}

export function usePermisosEquipo(equipoUid: string | null | undefined) {
  const { activeRole } = useRole();
  const { miembro } = useClub();
  const equipo = equipoUid ?? '';
  return {
    convoca: Boolean(equipoUid) && puedeConvocar(activeRole, miembro, equipo),
    staff: Boolean(equipoUid) && esStaffDelEquipo(activeRole, miembro, equipo),
  };
}

/**
 * Jugadores por los que responde el usuario con el rol activo: él mismo (jugador) o sus
 * tutelados (familiar). Nunca otros jugadores (§8.9).
 */
export function useJugadoresPropios(): string[] {
  const { activeRole } = useRole();
  const { miembro } = useClub();
  return useMemo(() => {
    if (!miembro) return [];
    if (activeRole === 'jugador') return [miembro.persona_uid];
    if (activeRole === 'familiar') return [...miembro.jugadores_tutelados];
    return [];
  }, [activeRole, miembro]);
}

/** Personas del club por uid y su nombre completo. */
export function usePersonasPorUid() {
  const personas = usePersonas();
  return useMemo(() => {
    const mapa = new Map<string, Persona>((personas ?? []).map((p) => [p.uid, p]));
    return {
      cargando: personas === undefined,
      persona: (uid: string) => mapa.get(uid) ?? null,
      nombre: (uid: string) => {
        const p = mapa.get(uid);
        return p ? `${p.nombre} ${p.apellidos}`.trim() : uid;
      },
      todas: personas ?? [],
    };
  }, [personas]);
}
