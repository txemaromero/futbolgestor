import { AppError, type AppErrorCode } from '../domain/errors';
import type { TranslationKey } from '../i18n/types';

/**
 * Traduce errores de Firebase (Firestore, Storage, Functions) a `AppError` con clave i18n
 * (§5). `mapAuthError` (Auth) llega en la Fase 2 y reutiliza este mismo esquema.
 */
const BY_CODE: Readonly<Record<string, [AppErrorCode, TranslationKey]>> = {
  'permission-denied': ['permission-denied', 'errors.permissionDenied'],
  'storage/unauthorized': ['permission-denied', 'errors.permissionDenied'],
  unauthenticated: ['unauthenticated', 'errors.unauthenticated'],
  'storage/unauthenticated': ['unauthenticated', 'errors.unauthenticated'],
  'not-found': ['not-found', 'errors.notFound'],
  'storage/object-not-found': ['not-found', 'errors.notFound'],
  'already-exists': ['already-exists', 'errors.alreadyExists'],
  aborted: ['conflict', 'errors.conflict'],
  'failed-precondition': ['conflict', 'errors.conflict'],
  unavailable: ['network', 'errors.network'],
  'deadline-exceeded': ['network', 'errors.network'],
  'storage/retry-limit-exceeded': ['network', 'errors.network'],
  'invalid-argument': ['invalid-data', 'errors.invalidData'],
  'out-of-range': ['invalid-data', 'errors.invalidData'],
  'resource-exhausted': ['quota', 'errors.quota'],
  'storage/quota-exceeded': ['quota', 'errors.quota'],
};

function codeOf(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    if (typeof code === 'string') {
      // Functions antepone `functions/`; Firestore no lleva prefijo.
      return code.startsWith('functions/') ? code.slice('functions/'.length) : code;
    }
  }
  return undefined;
}

export function mapFirebaseError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const code = codeOf(error);
  const mapped = code ? BY_CODE[code] : undefined;
  return mapped
    ? new AppError(mapped[0], mapped[1], error)
    : new AppError('unknown', 'errors.unknown', error);
}

/** Ejecuta una operación de Firebase y convierte cualquier fallo en `AppError`. */
export async function withFirebaseErrors<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw mapFirebaseError(error);
  }
}
