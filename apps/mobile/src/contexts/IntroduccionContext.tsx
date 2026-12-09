import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import type { Rol } from '../models';
import { clavesAjustes, guardarAjuste, leerAjuste } from '../services/ajustes.service';
import { useAuth } from './AuthContext';
import { useRole } from './RoleContext';

/**
 * Introducción de primer uso por rol (§10, ADR-0067): tres pantallas que se pueden saltar, la
 * primera vez que el usuario entra con cada rol en este dispositivo. Desde el Perfil se puede
 * volver a ver.
 */
export interface IntroduccionValue {
  /** `null` mientras se comprueba; `true` si toca enseñarla con el rol activo. */
  pendiente: boolean | null;
  rol: Rol | null;
  completar: () => Promise<void>;
  repetir: () => Promise<void>;
}

/** Sin proveedor (tests de pantallas): nunca se enseña. */
export const SIN_INTRODUCCION: IntroduccionValue = {
  pendiente: false,
  rol: null,
  completar: async () => undefined,
  repetir: async () => undefined,
};

export const IntroduccionContext = createContext<IntroduccionValue | null>(null);

export function IntroduccionProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { activeRole } = useRole();
  const uid = user?.uid ?? null;
  const clave = uid && activeRole ? clavesAjustes.introduccion(uid, activeRole) : null;
  /** Estado leído para la clave actual: `[clave, vista]`. */
  const [leido, setLeido] = useState<[string, boolean] | null>(null);

  useEffect(() => {
    if (!clave) return;
    let activo = true;
    void leerAjuste(clave).then((valor) => {
      if (activo) setLeido([clave, valor === 'si']);
    });
    return () => {
      activo = false;
    };
  }, [clave]);

  const completar = useCallback(async () => {
    if (!clave) return;
    setLeido([clave, true]);
    await guardarAjuste(clave, 'si');
  }, [clave]);

  const repetir = useCallback(async () => {
    if (!clave) return;
    setLeido([clave, false]);
    await guardarAjuste(clave, null);
  }, [clave]);

  const value = useMemo<IntroduccionValue>(() => {
    const vista = leido && leido[0] === clave ? leido[1] : null;
    return {
      pendiente: clave ? (vista === null ? null : !vista) : false,
      rol: activeRole,
      completar,
      repetir,
    };
  }, [activeRole, clave, completar, leido, repetir]);

  return <IntroduccionContext.Provider value={value}>{children}</IntroduccionContext.Provider>;
}

export function useIntroduccion(): IntroduccionValue {
  return useContext(IntroduccionContext) ?? SIN_INTRODUCCION;
}
