import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, getMetadata, ref, uploadBytes } from 'firebase/storage';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { C, documentoData, EQ1, EQ2, P, path, seedScenario, U } from './fixtures';
import { auditCreate, auditUpdate, createRulesTestEnv, dbAs, ts, userCtx } from './helpers';

/**
 * Fase 10 · documentos médicos (§8.10, matriz §7.2, ADR-0017 y ADR-0063): listados por jugador,
 * acceso del entrenador según el equipo actual del jugador, metadatos del coordinador,
 * auditoría de accesos y ficheros de Storage.
 */

let env: RulesTestEnvironment;

const pdf = { contentType: 'application/pdf' };
const bytes = (size = 16) => new Uint8Array(size).fill(7);
const medico = (jugador: string, docId = 'doc-1') => `clubs/${C}/medico/${jugador}/${docId}`;
const storageAs = (uid: string) => userCtx(env, uid).storage();

const documentosDe = (uid: string, jugador: string) =>
  getDocs(
    query(
      collection(dbAs(env, uid), path('documentos_medicos')),
      where('jugador_uid', '==', jugador),
      where('eliminado_en', '==', null),
    ),
  );

/** El coordinador mueve a P.jug al EQ2 (lo que hace `equipos.service`). */
const moverJugadorAEq2 = () =>
  env.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), path(`personas/${P.jug}`)), { equipo_uid: EQ2 });
  });

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await seedScenario(env);
  await env.withSecurityRulesDisabled(async (ctx) => {
    await uploadBytes(ref(ctx.storage(), medico(P.jug)), bytes(), pdf);
  });
});
afterAll(async () => {
  await env.cleanup();
});

describe('documentos médicos · listados por jugador', () => {
  it('lista el coordinador, el entrenador del jugador, el jugador y su familia', async () => {
    for (const uid of [U.coord, U.coach, U.jug, U.fam]) {
      await assertSucceeds(documentosDe(uid, P.jug));
    }
  });

  it('no listan el ayudante, el staff de otro equipo, otros jugadores ni otras familias', async () => {
    for (const uid of [U.asist, U.coach2, U.jug2, U.fam2, U.out, U.bloq]) {
      await assertFails(documentosDe(uid, P.jug));
    }
  });

  it('sin filtrar por jugador nadie salvo el coordinador lista la colección', async () => {
    await assertSucceeds(getDocs(collection(dbAs(env, U.coord), path('documentos_medicos'))));
    await assertFails(getDocs(collection(dbAs(env, U.coach), path('documentos_medicos'))));
    await assertFails(getDocs(collection(dbAs(env, U.fam), path('documentos_medicos'))));
  });

  it('el entrenador accede según el equipo actual del jugador, no el de la subida', async () => {
    await moverJugadorAEq2();
    // El documento sigue con equipo_uid = EQ1: el entrenador del EQ1 ya no lo ve.
    await assertFails(getDoc(doc(dbAs(env, U.coach), path('documentos_medicos/doc-1'))));
    await assertFails(documentosDe(U.coach, P.jug));
    await assertSucceeds(getDoc(doc(dbAs(env, U.coach2), path('documentos_medicos/doc-1'))));
    await assertSucceeds(documentosDe(U.coach2, P.jug));
    // Y Storage dice lo mismo.
    await assertFails(getDownloadURL(ref(storageAs(U.coach), medico(P.jug))));
    await assertSucceeds(getDownloadURL(ref(storageAs(U.coach2), medico(P.jug))));
  });
});

describe('documentos médicos · metadatos', () => {
  const docPath = path('documentos_medicos/doc-1');

  it('el coordinador edita tipo, nombre, fechas y caducidad', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.coord), docPath), {
        tipo: 'seguro',
        nombre: 'Seguro deportivo',
        fecha_documento: ts('2026-10-01T10:00:00Z'),
        caduca_en: ts('2027-10-01T10:00:00Z'),
        ...auditUpdate(U.coord),
      }),
    );
  });

  it('nadie cambia el jugador, la ruta ni quién lo subió; el familiar no edita', async () => {
    const db = dbAs(env, U.coord);
    await assertFails(
      updateDoc(doc(db, docPath), { jugador_uid: P.jug2, ...auditUpdate(U.coord) }),
    );
    await assertFails(
      updateDoc(doc(db, docPath), {
        storage_path: medico(P.jug, 'otro'),
        ...auditUpdate(U.coord),
      }),
    );
    await assertFails(updateDoc(doc(db, docPath), { subido_por: P.fam, ...auditUpdate(U.coord) }));
    await assertFails(
      updateDoc(doc(dbAs(env, U.fam), docPath), { nombre: 'Otro', ...auditUpdate(U.fam) }),
    );
  });

  it('el familiar sube con caducidad; el jugador no sube los suyos', async () => {
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.fam), path('documentos_medicos/doc-2')), {
        ...documentoData(P.jug, 'doc-2', P.fam),
        caduca_en: ts('2027-06-30T10:00:00Z'),
        content_type: 'image/jpeg',
        ...auditCreate(U.fam),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.jug), path('documentos_medicos/doc-3')), {
        ...documentoData(P.jug, 'doc-3', P.jug),
        ...auditCreate(U.jug),
      }),
    );
  });

  it('el tamaño y quién lo sube se validan', async () => {
    const db = dbAs(env, U.fam);
    await assertFails(
      setDoc(doc(db, path('documentos_medicos/doc-4')), {
        ...documentoData(P.jug, 'doc-4', P.fam),
        tamano_bytes: 10 * 1024 * 1024 + 1,
        ...auditCreate(U.fam),
      }),
    );
    await assertFails(
      setDoc(doc(db, path('documentos_medicos/doc-5')), {
        ...documentoData(P.jug, 'doc-5', P.coord),
        ...auditCreate(U.fam),
      }),
    );
  });
});

describe('auditoría de accesos', () => {
  const acceso = (actor: string, accion: string) => ({
    actor_uid: actor,
    accion,
    entidad: 'documento_medico',
    entidad_uid: 'doc-1',
    resumen: 'Jug · Reconocimiento médico 2026',
    timestamp: serverTimestamp(),
  });

  it('quien ve o descarga un documento registra el acceso a su nombre', async () => {
    for (const accion of ['acceso_documento', 'descarga_documento']) {
      await assertSucceeds(
        addDoc(collection(dbAs(env, U.fam), path('auditoria')), acceso(U.fam, accion)),
      );
      await assertSucceeds(
        addDoc(collection(dbAs(env, U.coach), path('auditoria')), acceso(U.coach, accion)),
      );
    }
  });

  it('no a nombre de otro, ni desde fuera del club, ni con una acción inventada', async () => {
    await assertFails(
      addDoc(collection(dbAs(env, U.fam), path('auditoria')), acceso(U.coord, 'acceso_documento')),
    );
    await assertFails(
      addDoc(collection(dbAs(env, U.out), path('auditoria')), acceso(U.out, 'acceso_documento')),
    );
    await assertFails(
      addDoc(collection(dbAs(env, U.fam), path('auditoria')), acceso(U.fam, 'copia_documento')),
    );
  });
});

describe('Storage · ficheros médicos', () => {
  it('la familia y el jugador leen los metadatos (comprobar antes de reintentar)', async () => {
    await assertSucceeds(getMetadata(ref(storageAs(U.fam), medico(P.jug))));
    await assertSucceeds(getMetadata(ref(storageAs(U.jug), medico(P.jug))));
    await assertFails(getMetadata(ref(storageAs(U.asist), medico(P.jug))));
  });

  it('el jugador y el ayudante no suben; nadie sobrescribe un fichero', async () => {
    await assertFails(uploadBytes(ref(storageAs(U.jug), medico(P.jug, 'doc-8')), bytes(), pdf));
    await assertFails(uploadBytes(ref(storageAs(U.asist), medico(P.jug, 'doc-9')), bytes(), pdf));
    await assertFails(uploadBytes(ref(storageAs(U.fam), medico(P.jug)), bytes(), pdf));
    await assertFails(uploadBytes(ref(storageAs(U.coord), medico(P.jug)), bytes(), pdf));
  });

  it('el coordinador borra; el entrenador no', async () => {
    await assertFails(deleteObject(ref(storageAs(U.coach), medico(P.jug))));
    await assertSucceeds(deleteObject(ref(storageAs(U.coord), medico(P.jug))));
  });

  it(`un familiar de otro equipo (${EQ1} ≠ jugadores ajenos) no descarga`, async () => {
    await assertFails(getDownloadURL(ref(storageAs(U.fam2), medico(P.jug))));
    await assertFails(getDownloadURL(ref(env.unauthenticatedContext().storage(), medico(P.jug))));
  });
});
