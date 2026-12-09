import { Timestamp, type DocumentData } from 'firebase/firestore';

/**
 * Mapeo DTO ↔ modelo (§5, ADR-0012): en el modelo las fechas son `Date`; en Firestore,
 * `Timestamp`. Los `FieldValue` (serverTimestamp, arrayUnion…) pasan sin tocar.
 */

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Firestore → modelo: `Timestamp` → `Date` en cualquier nivel. */
export function fromFirestoreValue(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate();
  if (Array.isArray(value)) return value.map(fromFirestoreValue);
  if (isPlainObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fromFirestoreValue(v)]));
  }
  return value;
}

/** Modelo → Firestore: `Date` → `Timestamp` y se eliminan las propiedades `undefined`. */
export function toFirestoreValue(value: unknown): unknown {
  if (value instanceof Date) return Timestamp.fromDate(value);
  if (Array.isArray(value)) return value.map(toFirestoreValue);
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, toFirestoreValue(v)]),
    );
  }
  return value;
}

export function toFirestore(data: object): DocumentData {
  return toFirestoreValue(data) as DocumentData;
}

/**
 * Documento de Firestore → entidad del modelo (`uid` = ID del documento).
 * La forma la garantizan las reglas (validadores estructurales); aquí solo se convierte.
 */
export function fromFirestore<T extends { uid: string }>(id: string, data: DocumentData): T {
  return { ...(fromFirestoreValue(data) as Omit<T, 'uid'>), uid: id } as T;
}
