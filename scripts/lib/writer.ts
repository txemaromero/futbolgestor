/**
 * Escritura de un dataset con firebase-admin (sin reglas). Solo contra los emuladores: los
 * scripts se niegan a ejecutarse sin `--emulator` para no tocar un proyecto real por error.
 */
import { initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

import type { Dataset, DemoFile, DocData } from './demo-dataset';

export const PROJECT_ID = 'demo-futbolgestor';
const LOTE = 400;

export function requireEmulator(argv: readonly string[]): void {
  if (!argv.includes('--emulator')) {
    console.error(
      'Este script solo escribe en los emuladores. Arranca `npm run emulators` y usa --emulator.',
    );
    process.exit(1);
  }
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
  process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';
}

/** `Date` → `Timestamp` en cualquier nivel (el resto pasa tal cual). */
export function toAdminValue(value: unknown): unknown {
  if (value instanceof Date) return Timestamp.fromDate(value);
  if (Array.isArray(value)) return value.map(toAdminValue);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toAdminValue(v)]));
  }
  return value;
}

/** Crea o actualiza los usuarios de Auth con UID fijo (idempotente). */
async function upsertUsers(app: App, dataset: Dataset): Promise<void> {
  const auth = getAuth(app);
  for (const u of dataset.users) {
    const datos = {
      email: u.email,
      password: u.password,
      emailVerified: true,
      displayName: `${u.nombre} ${u.apellidos}`,
    };
    try {
      await auth.getUser(u.uid);
      await auth.updateUser(u.uid, datos);
    } catch {
      await auth.createUser({ uid: u.uid, ...datos });
    }
  }
}

/** Escribe todos los documentos (sobrescribe: volver a ejecutar deja el mismo estado). */
async function writeDocs(app: App, docs: Record<string, DocData>): Promise<void> {
  const db = getFirestore(app);
  const entradas = Object.entries(docs);
  for (let i = 0; i < entradas.length; i += LOTE) {
    const batch = db.batch();
    for (const [path, data] of entradas.slice(i, i + LOTE)) {
      batch.set(db.doc(path), toAdminValue(data) as Record<string, unknown>);
    }
    await batch.commit();
  }
}

/** Sube los ficheros al bucket por defecto del proyecto demo (sobrescribe). */
async function writeFiles(app: App, files: Record<string, DemoFile>): Promise<void> {
  const bucket = getStorage(app).bucket(`${PROJECT_ID}.appspot.com`);
  for (const [ruta, f] of Object.entries(files)) {
    await bucket
      .file(ruta)
      .save(Buffer.from(f.contenido, 'latin1'), { contentType: f.contentType, resumable: false });
  }
}

export async function writeDataset(dataset: Dataset): Promise<void> {
  const app = initializeApp({ projectId: PROJECT_ID }, `seed-${Date.now()}`);
  await upsertUsers(app, dataset);
  await writeDocs(app, dataset.docs);
  await writeFiles(app, dataset.files ?? {});
}
