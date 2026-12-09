import type { TranslationKey } from '../i18n/types';

/** Códigos de error de la app, independientes del proveedor (Firebase). */
export type AppErrorCode =
  | 'permission-denied'
  | 'unauthenticated'
  | 'auth'
  | 'role-required'
  | 'not-found'
  | 'already-exists'
  | 'conflict'
  | 'network'
  | 'invalid-data'
  | 'quota'
  | 'config'
  | 'unknown';

/**
 * Error tipado de la app (§5): `code` para la lógica, `messageKey` para mostrarlo con i18n
 * y `cause` con el error original (solo para logs; nunca se enseña al usuario).
 */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly messageKey: TranslationKey;
  override readonly cause?: unknown;

  constructor(code: AppErrorCode, messageKey: TranslationKey, cause?: unknown) {
    super(`${code}: ${messageKey}`);
    this.name = 'AppError';
    this.code = code;
    this.messageKey = messageKey;
    this.cause = cause;
  }
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}
