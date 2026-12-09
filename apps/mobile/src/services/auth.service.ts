import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updatePassword,
  type User,
  type Unsubscribe,
} from 'firebase/auth';

import { normalizeEmail } from '../domain/auth/validation';
import { AppError } from '../domain/errors';
import { getAuthInstance } from '../firebase';
import type { Idioma } from '../models';
import { limpiarCache } from './cache.service';
import { withAuthErrors } from './auth-errors';
import { olvidarDispositivo } from './notifications.service';

/**
 * Servicio de autenticación (§8.1). Envuelve Firebase Auth y devuelve errores `AppError`
 * con claves i18n. La sesión la decide `onAuthStateChanged` (fuente única de verdad).
 */
export interface AuthUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

const toAuthUser = (user: User): AuthUser => ({
  uid: user.uid,
  email: user.email,
  emailVerified: user.emailVerified,
});

function requireCurrentUser(): User {
  const user = getAuthInstance().currentUser;
  if (!user) throw new AppError('unauthenticated', 'errors.unauthenticated');
  return user;
}

/**
 * Idioma de los correos de Firebase Auth (verificación del email y restablecimiento de la
 * contraseña): el de la app (BL-27, ADR-0090). Sin él, Firebase usa el de la consola.
 */
export function fijarIdiomaCorreos(idioma: Idioma): void {
  getAuthInstance().languageCode = idioma;
}

export function subscribeAuthState(onUser: (user: AuthUser | null) => void): Unsubscribe {
  return onAuthStateChanged(getAuthInstance(), (user) => onUser(user ? toAuthUser(user) : null));
}

export function signIn(email: string, password: string): Promise<AuthUser> {
  return withAuthErrors(async () => {
    const cred = await signInWithEmailAndPassword(
      getAuthInstance(),
      normalizeEmail(email),
      password,
    );
    return toAuthUser(cred.user);
  });
}

/** Crea la cuenta y envía el email de verificación. */
export function signUp(email: string, password: string): Promise<AuthUser> {
  return withAuthErrors(async () => {
    const cred = await createUserWithEmailAndPassword(
      getAuthInstance(),
      normalizeEmail(email),
      password,
    );
    await sendEmailVerification(cred.user);
    return toAuthUser(cred.user);
  });
}

export function resendVerificationEmail(): Promise<void> {
  return withAuthErrors(() => sendEmailVerification(requireCurrentUser()));
}

/** Recarga el usuario (p. ej. tras verificar el email) y devuelve su estado actual. */
export function reloadCurrentUser(): Promise<AuthUser | null> {
  return withAuthErrors(async () => {
    const user = getAuthInstance().currentUser;
    if (!user) return null;
    await reload(user);
    // Fuerza un token nuevo para que las reglas vean `email_verified` actualizado.
    await user.getIdToken(true);
    return toAuthUser(getAuthInstance().currentUser ?? user);
  });
}

/**
 * Envía el email de restablecimiento. El resultado es neutro (§8.1): si el email no
 * existe, no se informa de ello.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(getAuthInstance(), normalizeEmail(email));
  } catch (error) {
    const code = (error as { code?: unknown })?.code;
    if (code === 'auth/user-not-found' || code === 'auth/invalid-email') return;
    await withAuthErrors(() => Promise.reject(error));
  }
}

/**
 * Cierra la sesión. Antes borra el dispositivo de esta sesión para que no le lleguen los push
 * de la cuenta (§12; después de salir las reglas ya no lo permiten).
 */
/** Cierra la sesión: olvida el dispositivo y borra los datos guardados para verlos sin red. */
export async function signOut(): Promise<void> {
  const uid = getAuthInstance().currentUser?.uid;
  if (uid) await olvidarDispositivo(uid);
  await limpiarCache();
  return withAuthErrors(() => firebaseSignOut(getAuthInstance()));
}

/** Reautenticación con la contraseña actual, necesaria para operaciones sensibles. */
export function reauthenticate(password: string): Promise<void> {
  return withAuthErrors(
    async () => {
      const user = requireCurrentUser();
      if (!user.email) throw new AppError('unauthenticated', 'errors.unauthenticated');
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
    },
    { reauth: true },
  );
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await reauthenticate(currentPassword);
  await withAuthErrors(() => updatePassword(requireCurrentUser(), newPassword));
}

/** Borra la cuenta de Auth (último paso de «Eliminar cuenta»; requiere reautenticación previa). */
export function deleteCurrentAuthUser(): Promise<void> {
  return withAuthErrors(() => deleteUser(requireCurrentUser()));
}

/** Refresca el token antes de operaciones sensibles (§14). */
export function refreshIdToken(): Promise<void> {
  return withAuthErrors(async () => {
    await requireCurrentUser().getIdToken(true);
  });
}
