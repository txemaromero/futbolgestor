import { useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useRole } from '../../contexts/RoleContext';
import type { Rol } from '../../models';
import type { RootNavigation } from '../../navigation/types';
import { getClubName } from '../../services/club.service';
import { errorMessageKey } from '../hooks/useSubmit';

export interface ClubOption {
  clubId: string;
  nombre: string;
}

export interface ShellViewModel {
  state: {
    nombre: string;
    clubNombre: string | null;
    temporadaNombre: string | null;
    roles: Rol[];
    activeRole: Rol | null;
    clubs: ClubOption[];
    activeClubId: string | null;
    selectorOpen: boolean;
    /** No leídas de la bandeja (icono de la campana, §12). */
    noLeidas: number;
  };
  actions: {
    openSelector: () => void;
    closeSelector: () => void;
    selectRole: (rol: Rol) => Promise<void>;
    selectClub: (clubId: string) => Promise<void>;
    abrirBandeja: () => void;
  };
}

/**
 * Cabecera del shell (§8.1): saludo, temporada activa, selectores de rol y club y la campana
 * de la bandeja con sus no leídas (§12).
 */
export function useShellViewModel(): ShellViewModel {
  const { user, profile } = useAuth();
  const { club, clubId, clubIds, temporada, selectClub } = useClub();
  const { roles, activeRole, setActiveRole } = useRole();
  const { showProfileNotification, unreadCount } = useNotifications();
  const navigation = useNavigation<RootNavigation>();
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [clubs, setClubs] = useState<ClubOption[]>([]);

  const clubIdsKey = clubIds.join(',');
  useEffect(() => {
    let cancelled = false;
    const ids = clubIdsKey ? clubIdsKey.split(',') : [];
    void Promise.all(
      ids.map(async (id) => ({ clubId: id, nombre: (await getClubName(id)) ?? id })),
    ).then((options) => {
      if (!cancelled) setClubs(options);
    });
    return () => {
      cancelled = true;
    };
  }, [clubIdsKey]);

  const guard = useCallback(
    async (action: () => Promise<void>) => {
      try {
        await action();
        setSelectorOpen(false);
      } catch (e) {
        showProfileNotification({ kind: 'error', messageKey: errorMessageKey(e) });
      }
    },
    [showProfileNotification],
  );

  return {
    state: {
      nombre: profile?.nombre || user?.email || '',
      clubNombre: club?.nombre ?? null,
      temporadaNombre: temporada?.nombre ?? null,
      roles,
      activeRole,
      clubs,
      activeClubId: clubId,
      selectorOpen,
      noLeidas: unreadCount,
    },
    actions: {
      openSelector: () => setSelectorOpen(true),
      closeSelector: () => setSelectorOpen(false),
      selectRole: (rol) => guard(() => setActiveRole(rol)),
      selectClub: (id) => guard(() => selectClub(id)),
      abrirBandeja: () => navigation.navigate('Bandeja'),
    },
  };
}
