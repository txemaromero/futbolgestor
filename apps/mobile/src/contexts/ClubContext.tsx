import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

import { deriveSessionGate, type Loadable, type SessionGate } from '../domain/auth/session';
import type { Club, Miembro, Solicitud, Temporada } from '../models';
import {
  subscribeClub,
  subscribeMiembro,
  subscribeSolicitud,
  subscribeTemporada,
} from '../services/club.service';
import { updateUserProfile } from '../services/user.service';
import { useSubscription } from '../shared/hooks/useSubscription';
import { useAuth } from './AuthContext';

/**
 * ClubContext (§5): club activo, su temporada activa y la relación del usuario con el club
 * (miembro o solicitud). De aquí sale el subestado de la sesión (`useSessionGate`).
 */
export interface ClubContextValue {
  clubId: string | null;
  clubIds: string[];
  club: Loadable<Club>;
  miembro: Loadable<Miembro>;
  solicitud: Loadable<Solicitud>;
  temporada: Loadable<Temporada>;
  selectClub: (clubId: string) => Promise<void>;
}

/** Exportado para montar proveedores controlados en los tests. */
export const ClubContext = createContext<ClubContextValue | null>(null);

function splitKey(key: string): [string, string] {
  const [a = '', b = ''] = key.split('/');
  return [a, b];
}

export function ClubProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const uid = user?.uid ?? null;
  const clubId = (profile && profile.club_activo_uid) || null;
  const relationKey = uid && clubId ? `${clubId}/${uid}` : null;

  // Claves «club/uid» y «club/temporada»: cada suscripción se rehace cuando cambia su clave.
  const miembro = useSubscription<Miembro>(relationKey, (key, onData, onError) => {
    const [c, u] = splitKey(key);
    return subscribeMiembro(c, u, onData, onError);
  });
  const solicitud = useSubscription<Solicitud>(relationKey, (key, onData, onError) => {
    const [c, u] = splitKey(key);
    return subscribeSolicitud(c, u, onData, onError);
  });
  // Solo un miembro activo puede leer el club (las reglas lo deniegan a pendientes y bloqueados).
  const clubKey = clubId && miembro?.estado === 'activo' ? clubId : null;
  const club = useSubscription<Club>(clubKey, (key, onData, onError) =>
    subscribeClub(key, onData, onError),
  );
  const temporadaId = club ? (club.temporada_activa_uid ?? null) : null;
  const temporada = useSubscription<Temporada>(
    clubKey && temporadaId ? `${clubKey}/${temporadaId}` : null,
    (key, onData, onError) => {
      const [c, t] = splitKey(key);
      return subscribeTemporada(c, t, onData, onError);
    },
  );

  const selectClub = useCallback(
    async (next: string) => {
      if (uid) await updateUserProfile(uid, { club_activo_uid: next });
    },
    [uid],
  );

  const value = useMemo<ClubContextValue>(
    () => ({
      clubId,
      clubIds: profile ? profile.club_ids : [],
      club,
      miembro,
      solicitud,
      temporada,
      selectClub,
    }),
    [clubId, profile, club, miembro, solicitud, temporada, selectClub],
  );

  return <ClubContext.Provider value={value}>{children}</ClubContext.Provider>;
}

export function useClub(): ClubContextValue {
  const context = useContext(ClubContext);
  if (!context) throw new Error('useClub debe usarse dentro de <ClubProvider>');
  return context;
}

/** Subestado de la sesión (§8.1) a partir de Auth, el perfil y la relación con el club. */
export function useSessionGate(): SessionGate {
  const { status, user, profile } = useAuth();
  const { miembro, solicitud } = useClub();
  return deriveSessionGate({
    status,
    emailVerified: user?.emailVerified ?? false,
    profile,
    miembro,
    solicitud,
  });
}
