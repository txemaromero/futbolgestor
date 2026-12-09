import { describe, expect, it } from 'vitest';

import { AppError, isAppError } from '../domain/errors';
import { mapFirebaseError, withFirebaseErrors } from './errors';

const fbError = (code: string) => Object.assign(new Error(code), { code });

describe('mapFirebaseError', () => {
  it.each([
    ['permission-denied', 'permission-denied', 'errors.permissionDenied'],
    ['storage/unauthorized', 'permission-denied', 'errors.permissionDenied'],
    ['unauthenticated', 'unauthenticated', 'errors.unauthenticated'],
    ['not-found', 'not-found', 'errors.notFound'],
    ['already-exists', 'already-exists', 'errors.alreadyExists'],
    ['aborted', 'conflict', 'errors.conflict'],
    ['failed-precondition', 'conflict', 'errors.conflict'],
    ['unavailable', 'network', 'errors.network'],
    ['functions/deadline-exceeded', 'network', 'errors.network'],
    ['invalid-argument', 'invalid-data', 'errors.invalidData'],
    ['resource-exhausted', 'quota', 'errors.quota'],
  ])('%s → %s', (code, appCode, key) => {
    const mapped = mapFirebaseError(fbError(code));
    expect(mapped).toBeInstanceOf(AppError);
    expect(mapped.code).toBe(appCode);
    expect(mapped.messageKey).toBe(key);
    expect((mapped.cause as Error).message).toBe(code);
  });

  it('códigos desconocidos o errores sin código → unknown', () => {
    expect(mapFirebaseError(fbError('algo-raro')).code).toBe('unknown');
    expect(mapFirebaseError(new Error('x')).code).toBe('unknown');
    expect(mapFirebaseError('texto').messageKey).toBe('errors.unknown');
  });

  it('un AppError pasa sin cambios', () => {
    const original = new AppError('conflict', 'errors.conflict');
    expect(mapFirebaseError(original)).toBe(original);
    expect(isAppError(original)).toBe(true);
    expect(isAppError(new Error('x'))).toBe(false);
  });
});

describe('withFirebaseErrors', () => {
  it('devuelve el resultado o lanza el error mapeado', async () => {
    await expect(withFirebaseErrors(async () => 42)).resolves.toBe(42);
    await expect(
      withFirebaseErrors(async () => Promise.reject(fbError('permission-denied'))),
    ).rejects.toMatchObject({
      code: 'permission-denied',
    });
  });
});
