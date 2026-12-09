import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';

import type { AppError } from '../domain/errors';
import { getDb } from '../firebase';
import type { AccionAuditoria, RegistroAuditoria } from '../models';
import { mapFirebaseError } from './errors';
import type { DocWriter } from './firestore-base.service';
import { fromFirestore } from './firestore-mappers';
import { paths } from './paths';

/**
 * Colección `auditoria` (§14): solo se crea, nunca se edita ni se borra (lo imponen las
 * reglas). Los registros se escriben en el mismo batch o transacción que el cambio auditado.
 */
export interface EntradaAuditoria {
  accion: AccionAuditoria;
  entidad: string;
  entidad_uid: string;
  resumen?: string;
}

export function writeAudit(
  writer: DocWriter,
  clubId: string,
  actorUid: string,
  entrada: EntradaAuditoria,
): void {
  const ref = doc(collection(getDb(), paths.auditoria(clubId)));
  writer.set(ref, {
    actor_uid: actorUid,
    accion: entrada.accion,
    entidad: entrada.entidad,
    entidad_uid: entrada.entidad_uid,
    ...(entrada.resumen ? { resumen: entrada.resumen } : {}),
    timestamp: serverTimestamp(),
  });
}

export const MAX_REGISTROS_AUDITORIA = 200;

/**
 * Últimos registros (los más recientes primero). La auditoría no tiene borrado lógico, así que
 * no pasa por `activeQuery`.
 */
export function subscribeAuditoria(
  clubId: string,
  onData: (registros: RegistroAuditoria[]) => void,
  onError: (error: AppError) => void,
  max: number = MAX_REGISTROS_AUDITORIA,
): Unsubscribe {
  const q = query(
    collection(getDb(), paths.auditoria(clubId)),
    orderBy('timestamp', 'desc'),
    limit(max),
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => fromFirestore<RegistroAuditoria>(d.id, d.data()))),
    (error) => onError(mapFirebaseError(error)),
  );
}
