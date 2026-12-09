import type { Firestore } from 'firebase-admin/firestore';
import type { getStorage } from 'firebase-admin/storage';

import { HUERFANOS } from '../lib/config';
import {
  ficherosHuerfanos,
  rutaDocumento,
  type EstadoMetadatos,
  type FicheroStorage,
} from '../lib/huerfanos';

/**
 * Limpieza semanal de ficheros huérfanos de documentos médicos (ADR-0069). Club a club, lista
 * los ficheros de `clubs/{club}/medico/`, mira sus metadatos en `documentos_medicos` y borra
 * los que sobran (sin metadatos o con borrado lógico, y con más de 24 horas).
 */

export type Bucket = ReturnType<ReturnType<typeof getStorage>['bucket']>;

export interface ContextoStorage {
  db: Firestore;
  bucket: Bucket;
}

const HORA = 3_600_000;

async function ficherosDelClub(bucket: Bucket, club: string): Promise<FicheroStorage[]> {
  const [ficheros] = await bucket.getFiles({ prefix: `clubs/${club}/medico/` });
  return ficheros.map((f) => ({
    ruta: f.name,
    creadoMs: Date.parse(String(f.metadata.timeCreated ?? '')) || 0,
  }));
}

async function estadoMetadatos(
  db: Firestore,
  club: string,
  documentos: readonly string[],
): Promise<Map<string, EstadoMetadatos>> {
  if (documentos.length === 0) return new Map();
  const refs = documentos.map((d) => db.doc(`clubs/${club}/documentos_medicos/${d}`));
  const snaps = await db.getAll(...refs);
  return new Map(
    snaps.map((s) => [
      s.id,
      !s.exists ? 'no_existe' : s.get('eliminado_en') ? 'eliminado' : 'vigente',
    ]),
  );
}

export async function limpiarHuerfanos(
  { db, bucket }: ContextoStorage,
  ahora: Date = new Date(),
): Promise<{ revisados: number; borrados: string[] }> {
  const clubs = (await db.collection('clubs').listDocuments()).map((r) => r.id);
  let revisados = 0;
  const borrados: string[] = [];
  for (const club of clubs) {
    const ficheros = await ficherosDelClub(bucket, club);
    revisados += ficheros.length;
    const documentos = [
      ...new Set(ficheros.flatMap((f) => rutaDocumento(f.ruta)?.documento ?? [])),
    ];
    const sobran = ficherosHuerfanos(
      ficheros,
      await estadoMetadatos(db, club, documentos),
      ahora.getTime(),
      HUERFANOS.graciaHoras * HORA,
    );
    await Promise.all(sobran.map((ruta) => bucket.file(ruta).delete({ ignoreNotFound: true })));
    borrados.push(...sobran);
  }
  return { revisados, borrados };
}
