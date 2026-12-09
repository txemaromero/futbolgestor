import { useAuth } from '../../contexts/AuthContext';
import { useBloqueo, type BloqueoValue } from '../../contexts/BloqueoContext';
import type { TranslationKey } from '../../i18n/types';

export interface BloqueoViewModel {
  state: {
    metodo: BloqueoValue['metodo'];
    autenticando: boolean;
    error: TranslationKey | null;
  };
  actions: {
    desbloquear: () => Promise<void>;
    cerrarSesion: () => Promise<void>;
  };
}

const ERRORES: Record<NonNullable<BloqueoValue['error']>, TranslationKey> = {
  no_disponible: 'bloqueo.errores.noDisponible',
  fallo: 'bloqueo.errores.fallo',
};

/** Pantalla de bloqueo (§14): desbloquear con la biometría o, si no se puede, cerrar sesión. */
export function useBloqueoViewModel(): BloqueoViewModel {
  const bloqueo = useBloqueo();
  const { signOut } = useAuth();
  return {
    state: {
      metodo: bloqueo.metodo,
      autenticando: bloqueo.autenticando,
      error: bloqueo.error ? ERRORES[bloqueo.error] : null,
    },
    actions: { desbloquear: bloqueo.desbloquear, cerrarSesion: signOut },
  };
}
