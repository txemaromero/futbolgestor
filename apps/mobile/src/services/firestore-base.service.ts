import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc as firestoreUpdateDoc,
  where,
  type DocumentData,
  type DocumentReference,
  type FieldValue,
  type Query,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore';

import type { AppError } from '../domain/errors';
import { getDb } from '../firebase';
import type { Entity, EntityPatch, NewEntity } from '../models';
import { mapFirebaseError, withFirebaseErrors } from './errors';
import { fromFirestore, toFirestore } from './firestore-mappers';

/**
 * Servicio base de Firestore (§5): auditoría, borrado lógico y suscripciones.
 * Todos los servicios de dominio escriben a través de estas funciones.
 */

// ---------------------------------------------------------------------------
// Campos de auditoría (los valida `validAudit*` en firestore.rules)
// ---------------------------------------------------------------------------

export interface AuditOnCreate {
  creado_en: FieldValue;
  creado_por: string;
  actualizado_en: FieldValue;
  actualizado_por: string;
  eliminado_en: null;
  eliminado_por: null;
}

export interface AuditOnUpdate {
  actualizado_en: FieldValue;
  actualizado_por: string;
}

export function auditOnCreate(actorUid: string): AuditOnCreate {
  return {
    creado_en: serverTimestamp(),
    creado_por: actorUid,
    actualizado_en: serverTimestamp(),
    actualizado_por: actorUid,
    eliminado_en: null,
    eliminado_por: null,
  };
}

export function auditOnUpdate(actorUid: string): AuditOnUpdate {
  return { actualizado_en: serverTimestamp(), actualizado_por: actorUid };
}

export function auditOnSoftDelete(
  actorUid: string,
): AuditOnUpdate & { eliminado_en: FieldValue; eliminado_por: string } {
  return { ...auditOnUpdate(actorUid), eliminado_en: serverTimestamp(), eliminado_por: actorUid };
}

export function auditOnRestore(
  actorUid: string,
): AuditOnUpdate & { eliminado_en: null; eliminado_por: null } {
  return { ...auditOnUpdate(actorUid), eliminado_en: null, eliminado_por: null };
}

// ---------------------------------------------------------------------------
// Escrituras simples
// ---------------------------------------------------------------------------

export function docRef(path: string): DocumentReference {
  return doc(getDb(), path);
}

/**
 * Crea una entidad con auditoría. Con `id` el ID es determinista (operaciones repetibles:
 * reenviar sobrescribe el mismo documento); sin `id`, lo genera Firestore.
 */
export async function createDoc<T extends Entity>(
  collectionPath: string,
  data: NewEntity<T>,
  actorUid: string,
  id?: string,
): Promise<string> {
  const payload = { ...toFirestore(data), ...auditOnCreate(actorUid) };
  return withFirebaseErrors(async () => {
    if (id) {
      await setDoc(doc(getDb(), collectionPath, id), payload);
      return id;
    }
    const ref = await addDoc(collection(getDb(), collectionPath), payload);
    return ref.id;
  });
}

export async function updateDoc<T extends Entity>(
  docPath: string,
  patch: EntityPatch<T>,
  actorUid: string,
): Promise<void> {
  const payload = { ...toFirestore(patch), ...auditOnUpdate(actorUid) };
  await withFirebaseErrors(() => firestoreUpdateDoc(docRef(docPath), payload));
}

/**
 * Actualización sin tipar (campos que pueden ponerse a `null`). Úsala con `conNulos` para que
 * vaciar un campo opcional del formulario lo borre en Firestore.
 */
export async function updateFields(
  docPath: string,
  fields: object,
  actorUid: string,
): Promise<void> {
  const payload = { ...toFirestore(fields), ...auditOnUpdate(actorUid) };
  await withFirebaseErrors(() => firestoreUpdateDoc(docRef(docPath), payload));
}

/** Los opcionales vacíos (`undefined`) pasan a `null`, que sí borra el valor guardado. */
export function conNulos<T extends object>(
  datos: T,
  opcionales: readonly (keyof T & string)[],
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(datos as Record<string, unknown>) };
  for (const k of opcionales) if (out[k] === undefined) out[k] = null;
  return out;
}

/** Borrado lógico: nunca se borra el documento (las reglas lo impiden). */
export async function softDelete(docPath: string, actorUid: string): Promise<void> {
  await withFirebaseErrors(() =>
    firestoreUpdateDoc(docRef(docPath), { ...auditOnSoftDelete(actorUid) }),
  );
}

export async function restore(docPath: string, actorUid: string): Promise<void> {
  await withFirebaseErrors(() =>
    firestoreUpdateDoc(docRef(docPath), { ...auditOnRestore(actorUid) }),
  );
}

// ---------------------------------------------------------------------------
// Escrituras compuestas (writeBatch / runTransaction)
// ---------------------------------------------------------------------------

/** Lo común a `WriteBatch` y `Transaction`. */
export interface DocWriter {
  set(ref: DocumentReference, data: DocumentData): unknown;
  update(ref: DocumentReference, data: DocumentData): unknown;
}

export function writeCreate(
  writer: DocWriter,
  ref: DocumentReference,
  data: object,
  actorUid: string,
): void {
  writer.set(ref, { ...toFirestore(data), ...auditOnCreate(actorUid) });
}

export function writeUpdate(
  writer: DocWriter,
  ref: DocumentReference,
  patch: object,
  actorUid: string,
): void {
  writer.update(ref, { ...toFirestore(patch), ...auditOnUpdate(actorUid) });
}

// ---------------------------------------------------------------------------
// Lecturas: por defecto excluyen los eliminados
// ---------------------------------------------------------------------------

export interface ReadOptions {
  includeDeleted?: boolean;
}

/** Consulta que excluye los eliminados (`eliminado_en == null`) salvo que se pida lo contrario. */
export function activeQuery(
  collectionPath: string,
  constraints: readonly QueryConstraint[] = [],
  options: ReadOptions = {},
): Query {
  const base = collection(getDb(), collectionPath);
  const filters = options.includeDeleted
    ? constraints
    : [where('eliminado_en', '==', null), ...constraints];
  return query(base, ...filters);
}

function isDeleted(data: DocumentData | undefined): boolean {
  return data?.eliminado_en != null;
}

export async function getEntity<T extends Entity>(
  docPath: string,
  options: ReadOptions = {},
): Promise<T | null> {
  return withFirebaseErrors(async () => {
    const snap = await getDoc(docRef(docPath));
    const data = snap.data();
    if (!snap.exists() || !data || (!options.includeDeleted && isDeleted(data))) return null;
    return fromFirestore<T>(snap.id, data);
  });
}

export async function listEntities<T extends Entity>(
  collectionPath: string,
  constraints: readonly QueryConstraint[] = [],
  options: ReadOptions = {},
): Promise<T[]> {
  return withFirebaseErrors(async () => {
    const snap = await getDocs(activeQuery(collectionPath, constraints, options));
    return snap.docs.map((d) => fromFirestore<T>(d.id, d.data()));
  });
}

// ---------------------------------------------------------------------------
// Tiempo real (§5): subscribeXxx(params, onData, onError): Unsubscribe
// ---------------------------------------------------------------------------

/** Si un dato en tiempo real viene de la caché en memoria de Firestore (sin confirmar). */
export interface MetaSnapshot {
  fromCache: boolean;
}

const metaDe = (snap: { metadata?: { fromCache?: boolean } }): MetaSnapshot => ({
  fromCache: snap.metadata?.fromCache === true,
});

/** Un documento en tiempo real (`meta.fromCache`: sin confirmar por el servidor, ADR-0064). */
export function subscribeEntity<T extends Entity>(
  docPath: string,
  onData: (entity: T | null, meta?: MetaSnapshot) => void,
  onError: (error: AppError) => void,
  options: ReadOptions = {},
): Unsubscribe {
  return onSnapshot(
    docRef(docPath),
    (snap) => {
      const data = snap.data();
      const meta = metaDe(snap);
      onData(
        snap.exists() && data && (options.includeDeleted || !isDeleted(data))
          ? fromFirestore<T>(snap.id, data)
          : null,
        meta,
      );
    },
    (error) => onError(mapFirebaseError(error)),
  );
}

export function subscribeEntities<T extends Entity>(
  collectionPath: string,
  constraints: readonly QueryConstraint[],
  onData: (entities: T[], meta?: MetaSnapshot) => void,
  onError: (error: AppError) => void,
  options: ReadOptions = {},
): Unsubscribe {
  return onSnapshot(
    activeQuery(collectionPath, constraints, options),
    (snap) =>
      onData(
        snap.docs.map((d) => fromFirestore<T>(d.id, d.data())),
        metaDe(snap),
      ),
    (error) => onError(mapFirebaseError(error)),
  );
}

/**
 * Une varias suscripciones (una por equipo o jugador, porque las reglas autorizan cada consulta
 * por igualdad) en una lista: avisa cuando han llegado todas y en cada cambio posterior.
 */
export function unirSuscripciones<T>(
  claves: readonly string[],
  suscribir: (clave: string, onData: (items: T[], meta?: MetaSnapshot) => void) => Unsubscribe,
  onData: (items: T[], meta?: MetaSnapshot) => void,
): Unsubscribe {
  const unicas = [...new Set(claves)];
  if (unicas.length === 0) {
    const timer = setTimeout(() => onData([], { fromCache: false }), 0);
    return () => clearTimeout(timer);
  }
  const listas = new Map<number, T[]>();
  const enCache = new Map<number, boolean>();
  const unsubs = unicas.map((clave, i) =>
    suscribir(clave, (items, meta) => {
      listas.set(i, items);
      enCache.set(i, meta?.fromCache === true);
      if (listas.size === unicas.length) {
        // Sin confirmar si alguna parte viene de la caché en memoria.
        onData([...listas.values()].flat(), { fromCache: [...enCache.values()].some(Boolean) });
      }
    }),
  );
  return () => unsubs.forEach((u) => u());
}
