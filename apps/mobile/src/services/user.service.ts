import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';

import type { AppError } from '../domain/errors';
import { getDb } from '../firebase';
import type { PreferenciasNotificacion, UserProfile } from '../models';
import { suscribirConCache } from './cache.service';
import { mapFirebaseError, withFirebaseErrors } from './errors';
import { fromFirestore, toFirestore } from './firestore-mappers';
import { paths } from './paths';

/**
 * Perfil de cuenta `users/{authUid}` (§6). Lo escribe solo el propio usuario. No lleva la
 * auditoría completa de los documentos de dominio (ADR-0019): solo `creado_en`/`actualizado_en`.
 */
export const DEFAULT_NOTIFICATION_PREFS: Readonly<PreferenciasNotificacion> = {
  convocatorias: true,
  cambios_evento: true,
  respuestas: true,
  salud: true,
  recordatorios: true,
  partidos: true,
};

/** Campos que el usuario puede editar desde la app. */
export type UserProfilePatch = Partial<
  Pick<
    UserProfile,
    | 'nombre'
    | 'apellidos'
    | 'telefono'
    | 'foto_url'
    | 'idioma'
    | 'tema'
    | 'club_activo_uid'
    | 'rol_activo'
    | 'perfil_completo'
    | 'biometria_activada'
    | 'preferencias_notificacion'
  >
>;

export function newUserProfileData(
  email: string,
): Omit<UserProfile, 'uid' | 'creado_en' | 'actualizado_en'> {
  return {
    email,
    nombre: '',
    apellidos: '',
    idioma: null,
    tema: 'system',
    club_ids: [],
    perfil_completo: false,
    email_verificado: false,
    biometria_activada: false,
    preferencias_notificacion: { ...DEFAULT_NOTIFICATION_PREFS },
  };
}

/**
 * Crea `users/{uid}` la primera vez que el usuario entra y mantiene `email_verificado`
 * sincronizado con Auth. Idempotente.
 */
export async function ensureUserProfile(user: {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}): Promise<void> {
  const ref = doc(getDb(), paths.user(user.uid));
  await withFirebaseErrors(async () => {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...newUserProfileData(user.email ?? ''),
        email_verificado: user.emailVerified,
        creado_en: serverTimestamp(),
        actualizado_en: serverTimestamp(),
      });
      return;
    }
    if (snap.data()?.email_verificado !== user.emailVerified) {
      await updateDoc(ref, {
        email_verificado: user.emailVerified,
        actualizado_en: serverTimestamp(),
      });
    }
  });
}

/** El perfil, con caché persistente para abrir la app sin conexión (§8.1, §13). */
export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return suscribirConCache<UserProfile | null>(
    `perfil:${uid}`,
    (entregar, fallar) =>
      onSnapshot(
        doc(getDb(), paths.user(uid)),
        (snap) => {
          const data = snap.data();
          const fromCache = snap.metadata?.fromCache === true;
          entregar(snap.exists() && data ? fromFirestore<UserProfile>(snap.id, data) : null, {
            fromCache,
          });
        },
        (error) => fallar(mapFirebaseError(error)),
      ),
    onData,
    onError,
  );
}

export async function updateUserProfile(uid: string, patch: UserProfilePatch): Promise<void> {
  await withFirebaseErrors(() =>
    updateDoc(doc(getDb(), paths.user(uid)), {
      ...toFirestore(patch),
      actualizado_en: serverTimestamp(),
    }),
  );
}
