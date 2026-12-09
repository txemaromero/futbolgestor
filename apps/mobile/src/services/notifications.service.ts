import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';

import { idDispositivo } from '../domain/bandeja';
import type { AppError } from '../domain/errors';
import { getDb, getFirebase } from '../firebase';
import type { Idioma, Notificacion } from '../models';
import { mapFirebaseError, withFirebaseErrors } from './errors';
import { fromFirestore } from './firestore-mappers';
import { paths } from './paths';

/**
 * Bandeja `users/{uid}/notificaciones` y dispositivos `users/{uid}/dispositivos` (§12, Fase 9).
 *
 * Las genera el servidor (Cloud Functions), así que no llevan los campos de auditoría de
 * `firestore-base.service`: las reglas solo dejan cambiar `leida` en la bandeja y
 * `expo_push_token, plataforma, idioma, actualizado_en` en los dispositivos. Por eso estas escrituras
 * van directas a Firestore.
 */

/** Notificaciones que se muestran en la bandeja (las más recientes). */
export const LIMITE_BANDEJA = 100;

export function subscribeUnreadCount(
  uid: string,
  onCount: (count: number) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(getDb(), paths.notificaciones(uid)), where('leida', '==', false)),
    (snap) => onCount(snap.size),
    (error) => onError(mapFirebaseError(error)),
  );
}

export function subscribeBandeja(
  uid: string,
  onData: (notificaciones: Notificacion[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return onSnapshot(
    query(
      collection(getDb(), paths.notificaciones(uid)),
      orderBy('creado_en', 'desc'),
      limit(LIMITE_BANDEJA),
    ),
    (snap) => onData(snap.docs.map((d) => fromFirestore<Notificacion>(d.id, d.data()))),
    (error) => onError(mapFirebaseError(error)),
  );
}

export function marcarLeida(uid: string, notificacionUid: string): Promise<void> {
  return withFirebaseErrors(() =>
    updateDoc(doc(getDb(), paths.notificaciones(uid), notificacionUid), { leida: true }),
  );
}

/** Marca como leídas varias notificaciones en un único batch (Firestore admite 500). */
export function marcarTodasLeidas(uid: string, notificacionUids: readonly string[]): Promise<void> {
  if (notificacionUids.length === 0) return Promise.resolve();
  return withFirebaseErrors(async () => {
    const db = getDb();
    const batch = writeBatch(db);
    for (const id of notificacionUids.slice(0, 500)) {
      batch.update(doc(db, paths.notificaciones(uid), id), { leida: true });
    }
    await batch.commit();
  });
}

// ---------------------------------------------------------------------------------------
// Dispositivos (token de Expo)
// ---------------------------------------------------------------------------------------

/** Token registrado en esta sesión, para borrarlo al cerrar sesión. */
let registrado: { uid: string; token: string } | null = null;

/**
 * Registra el token del dispositivo con el idioma del móvil: los push salen en él cuando el
 * perfil sigue al del dispositivo (BL-27, ADR-0090).
 */
export function registrarDispositivo(
  uid: string,
  token: string,
  plataforma: 'ios' | 'android',
  idioma: Idioma,
): Promise<void> {
  return withFirebaseErrors(async () => {
    await setDoc(doc(getDb(), paths.dispositivos(uid), idDispositivo(token)), {
      expo_push_token: token,
      plataforma,
      idioma,
      actualizado_en: serverTimestamp(),
    });
    registrado = { uid, token };
  });
}

/**
 * Borra el dispositivo de esta sesión (al cerrar sesión, antes de salir: después las reglas
 * ya no lo permiten). Un fallo no impide cerrar sesión: el recibo `DeviceNotRegistered` o el
 * cambio de usuario acaban limpiándolo.
 */
export async function olvidarDispositivo(uid: string): Promise<void> {
  if (!registrado || registrado.uid !== uid) return;
  const { token } = registrado;
  registrado = null;
  try {
    // Sin conexión, el borrado no se confirma nunca: como mucho se espera unos segundos.
    await Promise.race([
      deleteDoc(doc(getDb(), paths.dispositivos(uid), idDispositivo(token))),
      new Promise((resolve) => setTimeout(resolve, ESPERA_BORRADO_MS)),
    ]);
  } catch {
    // Sin conexión o sin permisos: no bloquea el cierre de sesión.
  }
}

const ESPERA_BORRADO_MS = 4000;

/** Solo para tests. */
export function __dispositivoRegistrado() {
  return registrado;
}

// ---------------------------------------------------------------------------------------
// Acción rápida con la app cerrada (callable `responderConvocatoria`, ADR-0062)
// ---------------------------------------------------------------------------------------

export interface DatosRespuestaRemota {
  clubUid: string;
  convocatoriaUid: string;
  jugadorUid: string;
  estado: 'confirmada' | 'rechazada';
  /** Lo escrito con «No puedo (motivo)» (BL-21): se guarda con el motivo «Otro». */
  comentario?: string;
}

export function responderConvocatoriaRemota(
  datos: DatosRespuestaRemota,
): Promise<{ estado: 'confirmada' | 'rechazada'; cambiada: boolean }> {
  return withFirebaseErrors(async () => {
    const llamar = httpsCallable<
      DatosRespuestaRemota,
      { estado: 'confirmada' | 'rechazada'; cambiada: boolean }
    >(getFirebase().functions, 'responderConvocatoria');
    return (await llamar(datos)).data;
  });
}
