import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { useRole } from '../contexts/RoleContext';
import { useEquipoPreferido } from './useEquipoPreferido';

/**
 * Equipo activo del entrenador (§8.9 «Gestión: selector de equipo activo»): el equipo con el
 * que trabaja en sus listas de entrenamientos y partidos. La elección se recuerda en este
 * dispositivo para cada usuario y club (BL-12, ADR-0073); si no hay ninguna o el equipo ya no
 * es suyo (otra temporada, otro staff), es el primero de sus equipos.
 */
export interface EquipoActivoValue {
  equipoUid: string | null;
  equipos: readonly string[];
  elegir: (equipoUid: string) => void;
}

export const EquipoActivoContext = createContext<EquipoActivoValue | null>(null);

export function EquipoActivoProvider({ children }: { children: ReactNode }) {
  const { activeRole, visibleTeams } = useRole();
  const entrenador = activeRole === 'entrenador';
  const equipos = useMemo(
    () => (entrenador && visibleTeams !== 'all' ? visibleTeams : []),
    [entrenador, visibleTeams],
  );
  const { preferido, elegir } = useEquipoPreferido(entrenador);
  // Si el equipo preferido deja de ser suyo, vuelve al primero (sin estado en efectos).
  const equipoUid = preferido && equipos.includes(preferido) ? preferido : (equipos[0] ?? null);
  const value = useMemo<EquipoActivoValue>(
    () => ({ equipoUid, equipos, elegir }),
    [equipoUid, equipos, elegir],
  );
  return <EquipoActivoContext.Provider value={value}>{children}</EquipoActivoContext.Provider>;
}

export function useEquipoActivo(): EquipoActivoValue {
  const context = useContext(EquipoActivoContext);
  if (!context) throw new Error('useEquipoActivo debe usarse dentro de <EquipoActivoProvider>');
  return context;
}
