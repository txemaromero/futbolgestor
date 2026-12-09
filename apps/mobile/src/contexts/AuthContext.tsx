import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useState,
  type ReactNode,
} from 'react';

import {
  authReducer,
  initialAuthState,
  type AuthStatus,
  type Loadable,
} from '../domain/auth/session';
import { useI18n } from '../i18n';
import type { UserProfile } from '../models';
import * as authService from '../services/auth.service';
import type { AuthUser } from '../services/auth.service';
import { ensureUserProfile, subscribeUserProfile } from '../services/user.service';
import { useSubscription } from '../shared/hooks/useSubscription';

/**
 * AuthContext (§5, §8.1): usuario de Auth, estado de la máquina de sesión y perfil
 * `users/{uid}`. La sesión solo la decide `onAuthStateChanged`.
 */
export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  /** `undefined` mientras carga; `null` si aún no existe. */
  profile: Loadable<UserProfile>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Recarga el usuario de Auth (p. ej. tras verificar el email). */
  refreshUser: () => Promise<AuthUser | null>;
}

/** Exportado para montar proveedores controlados en los tests. */
export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(authReducer, initialAuthState);
  const [user, setUser] = useState<AuthUser | null>(null);
  const { language } = useI18n();

  // Los correos de Firebase (verificación y contraseña), en el idioma de la app (BL-27).
  useEffect(() => authService.fijarIdiomaCorreos(language), [language]);

  useEffect(
    () =>
      authService.subscribeAuthState((next) => {
        setUser(next);
        dispatch({ type: 'AUTH_CHANGED', signedIn: next !== null });
        if (next) void ensureUserProfile(next).catch(() => undefined);
      }),
    [],
  );

  // Sin sesión no hay perfil: se trata como «cargando» (`undefined`), no como inexistente.
  const subscribed = useSubscription<UserProfile>(user?.uid ?? null, (uid, onData, onError) =>
    subscribeUserProfile(uid, onData, onError),
  );
  const profile: Loadable<UserProfile> = user ? subscribed : undefined;

  const signIn = useCallback(async (email: string, password: string) => {
    dispatch({ type: 'SIGN_IN_STARTED' });
    try {
      await authService.signIn(email, password);
    } catch (error) {
      dispatch({ type: 'SIGN_IN_FAILED' });
      throw error;
    }
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    dispatch({ type: 'SIGN_IN_STARTED' });
    try {
      await authService.signUp(email, password);
    } catch (error) {
      dispatch({ type: 'SIGN_IN_FAILED' });
      throw error;
    }
  }, []);

  const signOut = useCallback(() => authService.signOut(), []);

  const refreshUser = useCallback(async () => {
    const refreshed = await authService.reloadCurrentUser();
    setUser(refreshed);
    if (refreshed) await ensureUserProfile(refreshed);
    return refreshed;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status: state.status, user, profile, signIn, signUp, signOut, refreshUser }),
    [state.status, user, profile, signIn, signUp, signOut, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return context;
}
