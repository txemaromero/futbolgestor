import {
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updatePassword,
} from 'firebase/auth';
import { describe, expect, it, vi } from 'vitest';

import { createTranslator } from '../i18n';
import { mockAuth, mockCurrentUser } from '../../test/mocks/libraries';
import { mapAuthError } from './auth-errors';
import {
  changePassword,
  deleteCurrentAuthUser,
  fijarIdiomaCorreos,
  refreshIdToken,
  reloadCurrentUser,
  requestPasswordReset,
  resendVerificationEmail,
  signIn,
  signOut,
  signUp,
  subscribeAuthState,
} from './auth.service';

const fbError = (code: string) => Object.assign(new Error(code), { code });

describe('mapAuthError (§8.1)', () => {
  it('CA: credenciales incorrectas → «Credenciales inválidas. Verifica tu email y contraseña»', () => {
    const t = createTranslator('es');
    for (const code of ['auth/invalid-credential', 'auth/user-not-found', 'auth/wrong-password']) {
      expect(t(mapAuthError(fbError(code)).messageKey)).toBe(
        'Credenciales inválidas. Verifica tu email y contraseña.',
      );
    }
  });

  it.each([
    ['auth/email-already-in-use', 'auth', 'auth.errors.emailInUse'],
    ['auth/weak-password', 'auth', 'auth.errors.weakPassword'],
    ['auth/too-many-requests', 'auth', 'auth.errors.tooManyRequests'],
    ['auth/network-request-failed', 'network', 'auth.errors.network'],
    ['auth/user-disabled', 'auth', 'auth.errors.userDisabled'],
    ['auth/invalid-email', 'auth', 'auth.errors.invalidEmail'],
    ['auth/requires-recent-login', 'unauthenticated', 'auth.errors.requiresRecentLogin'],
    ['auth/codigo-desconocido', 'auth', 'auth.errors.unknown'],
  ])('%s → %s / %s', (code, appCode, key) => {
    const mapped = mapAuthError(fbError(code));
    expect(mapped.code).toBe(appCode);
    expect(mapped.messageKey).toBe(key);
  });

  it('en una reautenticación, la credencial inválida es la contraseña actual', () => {
    expect(mapAuthError(fbError('auth/wrong-password'), { reauth: true }).messageKey).toBe(
      'auth.errors.wrongPassword',
    );
  });

  it('los errores que no son de Auth se delegan en mapFirebaseError', () => {
    expect(mapAuthError(fbError('permission-denied')).code).toBe('permission-denied');
  });
});

describe('auth.service', () => {
  it('signIn normaliza el email antes de llamar a Firebase', async () => {
    const user = await signIn('  Ana@Test.LOCAL ', 'Secreta123');
    expect(signInWithEmailAndPassword).toHaveBeenCalledWith(
      mockAuth,
      'ana@test.local',
      'Secreta123',
    );
    expect(user).toEqual({ uid: 'u-1', email: 'ana@test.local', emailVerified: true });
  });

  it('signIn traduce los errores de Firebase', async () => {
    vi.mocked(signInWithEmailAndPassword).mockRejectedValueOnce(fbError('auth/invalid-credential'));
    await expect(signIn('ana@test.local', 'x')).rejects.toMatchObject({
      messageKey: 'auth.errors.invalidCredential',
    });
  });

  it('signUp crea la cuenta con el email normalizado y envía la verificación', async () => {
    await signUp('ANA@test.local', 'Secreta1234');
    expect(createUserWithEmailAndPassword).toHaveBeenCalledWith(
      mockAuth,
      'ana@test.local',
      'Secreta1234',
    );
    expect(sendEmailVerification).toHaveBeenCalledWith(mockCurrentUser);
  });

  it('subscribeAuthState entrega el usuario o null', () => {
    const onUser = vi.fn();
    subscribeAuthState(onUser);
    const listener = vi.mocked(onAuthStateChanged).mock.calls[0]![1] as (u: unknown) => void;
    listener(mockCurrentUser);
    listener(null);
    expect(onUser.mock.calls).toEqual([
      [{ uid: 'u-1', email: 'ana@test.local', emailVerified: true }],
      [null],
    ]);
  });

  it('reenviar verificación exige usuario actual', async () => {
    await resendVerificationEmail();
    expect(sendEmailVerification).toHaveBeenCalledTimes(1);
    mockAuth.currentUser = null;
    await expect(resendVerificationEmail()).rejects.toMatchObject({ code: 'unauthenticated' });
  });

  it('reloadCurrentUser recarga y fuerza un token nuevo (email_verified en las reglas)', async () => {
    await expect(reloadCurrentUser()).resolves.toMatchObject({ emailVerified: true });
    expect(reload).toHaveBeenCalledWith(mockCurrentUser);
    expect(mockCurrentUser.getIdToken).toHaveBeenCalledWith(true);
    mockAuth.currentUser = null;
    await expect(reloadCurrentUser()).resolves.toBeNull();
  });

  it('recuperar contraseña es neutro: no revela si el email existe', async () => {
    vi.mocked(sendPasswordResetEmail).mockRejectedValueOnce(fbError('auth/user-not-found'));
    await expect(requestPasswordReset(' Nadie@Test.local ')).resolves.toBeUndefined();
    expect(sendPasswordResetEmail).toHaveBeenCalledWith(mockAuth, 'nadie@test.local');

    vi.mocked(sendPasswordResetEmail).mockRejectedValueOnce(fbError('auth/network-request-failed'));
    await expect(requestPasswordReset('ana@test.local')).rejects.toMatchObject({ code: 'network' });
  });

  it('los correos de Firebase (verificación y contraseña) salen en el idioma fijado (BL-27)', async () => {
    expect(mockAuth.languageCode).toBeNull();
    fijarIdiomaCorreos('en');
    expect(mockAuth.languageCode).toBe('en');
    fijarIdiomaCorreos('es');
    expect(mockAuth.languageCode).toBe('es');
  });

  it('cambiar contraseña reautentica con la actual y actualiza', async () => {
    await changePassword('Actual1234', 'Nueva12345');
    expect(reauthenticateWithCredential).toHaveBeenCalledWith(mockCurrentUser, {
      email: 'ana@test.local',
      password: 'Actual1234',
    });
    expect(updatePassword).toHaveBeenCalledWith(mockCurrentUser, 'Nueva12345');
  });

  it('una contraseña actual errónea se informa como tal y no se actualiza', async () => {
    vi.mocked(reauthenticateWithCredential).mockRejectedValueOnce(fbError('auth/wrong-password'));
    await expect(changePassword('Mal', 'Nueva12345')).rejects.toMatchObject({
      messageKey: 'auth.errors.wrongPassword',
    });
    expect(updatePassword).not.toHaveBeenCalled();
  });

  it('cerrar sesión, borrar la cuenta y refrescar el token', async () => {
    await signOut();
    await deleteCurrentAuthUser();
    await refreshIdToken();
    expect(firebaseSignOut).toHaveBeenCalledWith(mockAuth);
    expect(deleteUser).toHaveBeenCalledWith(mockCurrentUser);
    expect(mockCurrentUser.getIdToken).toHaveBeenCalledWith(true);
  });
});
