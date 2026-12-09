import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../contexts/AuthContext';
import { useClub } from '../contexts/ClubContext';
import { clavesAjustes, guardarAjuste, leerAjuste } from '../services/ajustes.service';

/** Valor `[clave, equipo]`: solo cuenta si es de la clave actual (usuario y club). */
type Preferencia = readonly [string, string | null];

/**
 * Equipo activo que prefiere el entrenador, recordado en este dispositivo para cada usuario y
 * club (BL-12, ADR-0073). Con `activo` a `false` (otro rol) no lee ni guarda nada.
 */
export function useEquipoPreferido(activo: boolean): {
  preferido: string | null;
  elegir: (equipoUid: string) => void;
} {
  const { user } = useAuth();
  const { clubId } = useClub();
  const clave = activo && user && clubId ? clavesAjustes.equipoActivo(user.uid, clubId) : null;
  const [guardada, setGuardada] = useState<Preferencia | null>(null);
  // Lo elegido en esta sesión manda aunque la lectura del ajuste llegue después.
  const [elegida, setElegida] = useState<Preferencia | null>(null);

  useEffect(() => {
    if (!clave) return;
    let vigente = true;
    void leerAjuste(clave).then((valor) => {
      if (vigente) setGuardada([clave, valor]);
    });
    return () => {
      vigente = false;
    };
  }, [clave]);

  const elegir = useCallback(
    (equipoUid: string) => {
      if (!clave) return;
      setElegida([clave, equipoUid]);
      void guardarAjuste(clave, equipoUid);
    },
    [clave],
  );

  const deClave = (p: Preferencia | null) => (p && p[0] === clave ? p[1] : null);
  return { preferido: deClave(elegida) ?? deClave(guardada), elegir };
}
