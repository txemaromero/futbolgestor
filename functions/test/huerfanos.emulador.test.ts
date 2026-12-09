import { randomUUID } from 'node:crypto';

import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { describe, expect, it } from 'vitest';

import { limpiarHuerfanos } from '../src/scheduled/huerfanos';
import { hayStorage } from './emulador';

const app = hayStorage
  ? initializeApp({ projectId: 'demo-futbolgestor' }, `test-${randomUUID()}`)
  : (null as never);
const db = hayStorage ? getFirestore(app) : (null as never);
const bucket = hayStorage
  ? getStorage(app).bucket('demo-futbolgestor.appspot.com')
  : (null as never);

const subir = (ruta: string) =>
  bucket
    .file(ruta)
    .save(Buffer.from('%PDF-1.4'), { contentType: 'application/pdf', resumable: false });
const existe = async (ruta: string) => (await bucket.file(ruta).exists())[0];

describe.skipIf(!hayStorage)('limpieza de ficheros huérfanos (emulador, ADR-0069)', () => {
  it('borra los ficheros sin metadatos o con borrado lógico pasadas 24 h; nada más', async () => {
    const club = `club-${randomUUID()}`;
    const ruta = (doc: string) => `clubs/${club}/medico/p-ana/${doc}`;
    await db.doc(`clubs/${club}`).set({ nombre: 'Club huérfanos' });
    await db.doc(`clubs/${club}/documentos_medicos/vigente`).set({ eliminado_en: null });
    await db
      .doc(`clubs/${club}/documentos_medicos/eliminado`)
      .set({ eliminado_en: Timestamp.now() });
    for (const doc of ['vigente', 'eliminado', 'sin-metadatos']) await subir(ruta(doc));
    await subir(`clubs/${club}/logo.png`);

    // Recién subidos: aún dentro del margen (una subida puede estar a medias).
    expect((await limpiarHuerfanos({ db, bucket })).borrados).not.toContain(ruta('sin-metadatos'));
    expect(await existe(ruta('sin-metadatos'))).toBe(true);

    const enDosDias = new Date(Date.now() + 48 * 3_600_000);
    const { borrados } = await limpiarHuerfanos({ db, bucket }, enDosDias);
    expect(borrados.filter((b) => b.includes(club)).sort()).toEqual([
      ruta('eliminado'),
      ruta('sin-metadatos'),
    ]);
    expect(await existe(ruta('vigente'))).toBe(true);
    expect(await existe(ruta('eliminado'))).toBe(false);
    expect(await existe(ruta('sin-metadatos'))).toBe(false);
    expect(await existe(`clubs/${club}/logo.png`)).toBe(true);
  });
});
