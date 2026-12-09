import * as Linking from 'expo-linking';
import { useCallback } from 'react';

import { usePush } from '../../contexts/PushContext';
import type { EstadoPermiso } from '../../services/push.service';
import { useSubmit } from '../hooks/useSubmit';

export interface PushPermisoViewModel {
  state: {
    permiso: EstadoPermiso | null;
    /** Mostrar la explicación previa en el Inicio (§12): permiso sin pedir y no pospuesto. */
    mostrarExplicacion: boolean;
    pidiendo: boolean;
  };
  actions: {
    activar: () => Promise<void>;
    posponer: () => void;
    abrirAjustes: () => void;
  };
}

/** Permiso de notificaciones: explicación previa, petición y acceso a los ajustes del sistema. */
export function usePushPermisoViewModel(): PushPermisoViewModel {
  const { permiso, pospuesto, pedirPermiso, posponer } = usePush();
  const { run, submitting } = useSubmit();
  const activar = useCallback(async () => {
    await run(pedirPermiso);
  }, [run, pedirPermiso]);
  return {
    state: {
      permiso,
      mostrarExplicacion: permiso === 'pendiente' && !pospuesto,
      pidiendo: submitting,
    },
    actions: {
      activar,
      posponer,
      abrirAjustes: () => void Linking.openSettings().catch(() => undefined),
    },
  };
}
