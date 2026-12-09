import { AppError, type AppErrorCode } from '../domain/errors';
import type { TranslationKey } from '../i18n/types';
import { mapFirebaseError } from './errors';

/**
 * `mapAuthError` (§8.1): traduce los códigos de Firebase Auth a claves i18n.
 * No revela si un email existe: usuario inexistente y contraseña errónea dan el mismo
 * mensaje («Credenciales inválidas…»).
 */
const AUTH_ERRORS: Readonly<Record<string, [AppErrorCode, TranslationKey]>> = {
  'auth/invalid-credential': ['auth', 'auth.errors.invalidCredential'],
  'auth/invalid-login-credentials': ['auth', 'auth.errors.invalidCredential'],
  'auth/user-not-found': ['auth', 'auth.errors.invalidCredential'],
  'auth/wrong-password': ['auth', 'auth.errors.invalidCredential'],
  'auth/missing-password': ['auth', 'auth.errors.invalidCredential'],
  'auth/invalid-email': ['auth', 'auth.errors.invalidEmail'],
  'auth/email-already-in-use': ['auth', 'auth.errors.emailInUse'],
  'auth/weak-password': ['auth', 'auth.errors.weakPassword'],
  'auth/too-many-requests': ['auth', 'auth.errors.tooManyRequests'],
  'auth/network-request-failed': ['network', 'auth.errors.network'],
  'auth/user-disabled': ['auth', 'auth.errors.userDisabled'],
  'auth/requires-recent-login': ['unauthenticated', 'auth.errors.requiresRecentLogin'],
  'auth/user-token-expired': ['unauthenticated', 'errors.unauthenticated'],
};

export interface MapAuthErrorOptions {
  /** Reautenticación (cambiar contraseña, eliminar cuenta): el fallo es la contraseña actual. */
  reauth?: boolean;
}

function codeOf(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

export function mapAuthError(error: unknown, options: MapAuthErrorOptions = {}): AppError {
  if (error instanceof AppError) return error;
  const code = codeOf(error);
  if (!code?.startsWith('auth/')) return mapFirebaseError(error);

  const mapped = AUTH_ERRORS[code];
  if (!mapped) return new AppError('auth', 'auth.errors.unknown', error);
  if (options.reauth && mapped[1] === 'auth.errors.invalidCredential') {
    return new AppError('auth', 'auth.errors.wrongPassword', error);
  }
  return new AppError(mapped[0], mapped[1], error);
}

export async function withAuthErrors<T>(
  operation: () => Promise<T>,
  options: MapAuthErrorOptions = {},
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw mapAuthError(error, options);
  }
}
