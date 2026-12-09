import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

import { availableRoles, resolveActiveRole } from '../domain/roles';
import type { Rol } from '../models';
import { updateUserProfile } from '../services/user.service';
import { useAuth } from './AuthContext';
import { useClub } from './ClubContext';

/**
 * RoleContext (§5, §8.1): rol activo del usuario en el club activo y equipos visibles con
 * ese rol. Cambiar de rol recarga el panel sin cerrar sesión.
 */
export interface RoleContextValue {
  roles: Rol[];
  activeRole: Rol | null;
  /** Equipos que el rol activo ve (entrenador/ayudante/jugador/familiar); todos para el coordinador. */
  visibleTeams: string[] | 'all';
  setActiveRole: (rol: Rol) => Promise<void>;
}

/** Exportado para montar proveedores controlados en los tests. */
export const RoleContext = createContext<RoleContextValue | null>(null);

export function RoleProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const { miembro } = useClub();
  const roles = useMemo(() => (miembro ? availableRoles(miembro.roles) : []), [miembro]);
  const activeRole = resolveActiveRole(profile ? profile.rol_activo : null, roles);

  const visibleTeams = useMemo<string[] | 'all'>(() => {
    if (!miembro || !activeRole) return [];
    switch (activeRole) {
      case 'coordinador':
        return 'all';
      case 'entrenador':
        return miembro.equipos_entrenador;
      case 'ayudante':
        return miembro.equipos_ayudante;
      case 'jugador':
        return miembro.equipos_jugador;
      case 'familiar':
        return miembro.equipos_familiar;
    }
  }, [miembro, activeRole]);

  const uid = user?.uid;
  const setActiveRole = useCallback(
    async (rol: Rol) => {
      if (uid) await updateUserProfile(uid, { rol_activo: rol });
    },
    [uid],
  );

  const value = useMemo<RoleContextValue>(
    () => ({ roles, activeRole, visibleTeams, setActiveRole }),
    [roles, activeRole, visibleTeams, setActiveRole],
  );
  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useRole(): RoleContextValue {
  const context = useContext(RoleContext);
  if (!context) throw new Error('useRole debe usarse dentro de <RoleProvider>');
  return context;
}
