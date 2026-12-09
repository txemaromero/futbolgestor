import { useState } from 'react';

import { useIntroduccion } from '../../contexts/IntroduccionContext';
import type { Rol } from '../../models';

/** Pantallas de la introducción de cada rol (§10: tres, que se pueden saltar). */
export const PASOS_INTRODUCCION = 3;

export interface IntroduccionViewModel {
  state: { rol: Rol; paso: number; total: number; ultimo: boolean };
  actions: { siguiente: () => void; anterior: () => void; terminar: () => Promise<void> };
}

export function useIntroduccionViewModel(rol: Rol): IntroduccionViewModel {
  const { completar } = useIntroduccion();
  const [paso, setPaso] = useState(0);
  const ultimo = paso === PASOS_INTRODUCCION - 1;
  return {
    state: { rol, paso, total: PASOS_INTRODUCCION, ultimo },
    actions: {
      siguiente: () => setPaso((p) => Math.min(p + 1, PASOS_INTRODUCCION - 1)),
      anterior: () => setPaso((p) => Math.max(p - 1, 0)),
      terminar: completar,
    },
  };
}
