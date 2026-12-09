import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, serverTimestamp, setDoc, Timestamp, writeBatch } from 'firebase/firestore';

/** Proyecto `demo-*`: el emulador no necesita credenciales ni proyecto real. */
export const PROJECT_ID = 'demo-futbolgestor';

const ROOT = resolve(import.meta.dirname, '..', '..');

/**
 * Crea el entorno de tests de reglas cargando `firestore.rules` y `storage.rules`.
 * El host y el puerto de cada emulador se descubren mediante las variables de entorno
 * que define `firebase emulators:exec` (FIRESTORE_EMULATOR_HOST, FIREBASE_STORAGE_EMULATOR_HOST).
 */
export async function createRulesTestEnv(): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(resolve(ROOT, 'firestore.rules'), 'utf8') },
    storage: { rules: readFileSync(resolve(ROOT, 'storage.rules'), 'utf8') },
  });
}

/** Usuario autenticado con email verificado (estado normal tras el registro). */
export function userCtx(env: RulesTestEnvironment, uid: string): RulesTestContext {
  return env.authenticatedContext(uid, { email: `${uid}@test.local`, email_verified: true });
}

export function dbAs(env: RulesTestEnvironment, uid: string) {
  return userCtx(env, uid).firestore();
}

export function anonDb(env: RulesTestEnvironment) {
  return env.unauthenticatedContext().firestore();
}

export type DocData = Record<string, unknown>;

/** Campos de auditoría que añade `firestore-base.service` al crear. */
export function auditCreate(uid: string): DocData {
  return {
    creado_en: serverTimestamp(),
    creado_por: uid,
    actualizado_en: serverTimestamp(),
    actualizado_por: uid,
    eliminado_en: null,
    eliminado_por: null,
  };
}

/** Campos de auditoría de una actualización (se fusionan con `updateDoc`). */
export function auditUpdate(uid: string): DocData {
  return { actualizado_en: serverTimestamp(), actualizado_por: uid };
}

/** Campos de auditoría de un borrado lógico. */
export function auditSoftDelete(uid: string): DocData {
  return { ...auditUpdate(uid), eliminado_en: serverTimestamp(), eliminado_por: uid };
}

/** Auditoría «ya existente» para los datos sembrados (fecha fija en el pasado). */
export function seededAudit(createdAt = new Date('2026-01-01T10:00:00Z')): DocData {
  const ts = Timestamp.fromDate(createdAt);
  return {
    creado_en: ts,
    creado_por: 'seed',
    actualizado_en: ts,
    actualizado_por: 'seed',
    eliminado_en: null,
    eliminado_por: null,
  };
}

export const ts = (iso: string) => Timestamp.fromDate(new Date(iso));

/** Timestamp relativo a ahora (horas, negativas en el pasado). */
export const tsIn = (hours: number) => Timestamp.fromMillis(Date.now() + hours * 3_600_000);

/** Siembra documentos sin reglas (en lotes de 400). */
export async function seed(
  env: RulesTestEnvironment,
  docs: Record<string, DocData>,
): Promise<void> {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const entries = Object.entries(docs);
    for (let i = 0; i < entries.length; i += 400) {
      const batch = writeBatch(db);
      for (const [path, data] of entries.slice(i, i + 400)) {
        batch.set(doc(db, path), data);
      }
      await batch.commit();
    }
  });
}

/** Siembra un único documento sin reglas. */
export async function seedDoc(env: RulesTestEnvironment, path: string, data: DocData) {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path), data);
  });
}
