import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { addDoc, collection, deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import {
  bienestarPreData,
  documentoData,
  EQ1,
  EQ2,
  P,
  path,
  saludData,
  seedScenario,
  U,
} from './fixtures';
import { auditCreate, auditSoftDelete, auditUpdate, createRulesTestEnv, dbAs, ts } from './helpers';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedScenario(env);
});
afterAll(async () => {
  await env.cleanup();
});

describe('bienestar', () => {
  const bien = (id: string) => path(`bienestar/${id}`);
  const post = (jugador: string) => ({
    jugador_uid: jugador,
    equipo_uid: EQ1,
    evento_tipo: 'entrenamiento',
    evento_uid: 'ent-1',
    fase: 'post',
    fecha: ts('2026-12-01T20:00:00Z'),
    rpe: 6,
    duracion_min: 90,
  });

  it('el jugador crea el suyo con ID determinista', async () => {
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.jug), bien(`ent-1_${P.jug}_post`)), {
        ...post(P.jug),
        ...auditCreate(U.jug),
      }),
    );
  });

  it('el familiar crea el de su tutelado', async () => {
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.fam), bien(`ent-1_${P.jug}_post`)), {
        ...post(P.jug),
        ...auditCreate(U.fam),
      }),
    );
  });

  it('rechaza ID no determinista, otro jugador y valores fuera de 0–10', async () => {
    await assertFails(
      setDoc(doc(dbAs(env, U.jug), bien('cualquiera')), { ...post(P.jug), ...auditCreate(U.jug) }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.jug), bien(`ent-1_${P.jug2}_post`)), {
        ...post(P.jug2),
        ...auditCreate(U.jug),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.fam2), bien(`ent-1_${P.jug}_post`)), {
        ...post(P.jug),
        ...auditCreate(U.fam2),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.jug), bien(`ent-1_${P.jug}_post`)), {
        ...post(P.jug),
        rpe: 11,
        ...auditCreate(U.jug),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.jug), bien(`ent-9_${P.jug}_pre`)), {
        ...bienestarPreData(P.jug, EQ1, 'ent-9'),
        fatiga: -1,
        ...auditCreate(U.jug),
      }),
    );
  });

  it('el staff no rellena formularios por el jugador', async () => {
    await assertFails(
      setDoc(doc(dbAs(env, U.coach), bien(`ent-1_${P.jug}_post`)), {
        ...post(P.jug),
        ...auditCreate(U.coach),
      }),
    );
  });

  it('lo leen coordinador, staff del equipo, el jugador y su familia', async () => {
    for (const uid of [U.coord, U.coach, U.asist, U.jug, U.fam]) {
      await assertSucceeds(getDoc(doc(dbAs(env, uid), bien(`ent-1_${P.jug}_pre`))));
    }
    for (const uid of [U.coach2, U.jug2, U.fam2]) {
      await assertFails(getDoc(doc(dbAs(env, uid), bien(`ent-1_${P.jug}_pre`))));
    }
  });

  it('se edita durante 24 h; después no', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.jug), bien(`ent-1_${P.jug}_pre`)), {
        fatiga: 6,
        ...auditUpdate(U.jug),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.jug), bien(`ent-0_${P.jug}_pre`)), {
        fatiga: 6,
        ...auditUpdate(U.jug),
      }),
    );
  });

  it('la fase del ciclo la ve el staff del equipo, no el coordinador (§8.6)', async () => {
    const ciclo = bien(`ent-1_${P.jug}_pre/privado/ciclo`);
    for (const uid of [U.coach, U.asist, U.jug, U.fam])
      await assertSucceeds(getDoc(doc(dbAs(env, uid), ciclo)));
    for (const uid of [U.coord, U.coach2, U.jug2])
      await assertFails(getDoc(doc(dbAs(env, uid), ciclo)));
  });

  it('la jugadora registra su fase del ciclo junto al formulario', async () => {
    const ref = doc(dbAs(env, U.jug), bien(`ent-1_${P.jug}_pre/privado/ciclo`));
    await assertSucceeds(
      updateDoc(ref, { fase_menstrual: 'prefiero_no_decir', ...auditUpdate(U.jug) }),
    );
    await assertFails(updateDoc(ref, { fase_menstrual: 'otra', ...auditUpdate(U.jug) }));
  });
});

describe('salud (lesiones, enfermedades, molestias)', () => {
  it('coordinador y entrenador del equipo crean y editan', async () => {
    await assertSucceeds(
      addDoc(collection(dbAs(env, U.coach), path('salud')), {
        ...saludData(P.jug, EQ1),
        ...auditCreate(U.coach),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.coord), path('salud/sal-1')), {
        estado: 'en_recuperacion',
        ...auditUpdate(U.coord),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.coach), path('salud/sal-1')), {
        estado: 'alta',
        fecha_alta: ts('2026-11-27T10:00:00Z'),
        ...auditUpdate(U.coach),
      }),
    );
  });

  it('el ayudante lee pero no escribe; el entrenador ajeno ni lee', async () => {
    await assertSucceeds(getDoc(doc(dbAs(env, U.asist), path('salud/sal-1'))));
    await assertFails(
      updateDoc(doc(dbAs(env, U.asist), path('salud/sal-1')), {
        estado: 'alta',
        ...auditUpdate(U.asist),
      }),
    );
    await assertFails(getDoc(doc(dbAs(env, U.coach2), path('salud/sal-1'))));
    await assertFails(
      addDoc(collection(dbAs(env, U.coach2), path('salud')), {
        ...saludData(P.jug, EQ1),
        ...auditCreate(U.coach2),
      }),
    );
  });

  it('el jugador reporta de forma privada (sin revisar) y lee los suyos', async () => {
    const reporte = { ...saludData(P.jug, EQ1), reportado_por: P.jug, revisada: false };
    await assertSucceeds(
      addDoc(collection(dbAs(env, U.jug), path('salud')), { ...reporte, ...auditCreate(U.jug) }),
    );
    await assertFails(
      addDoc(collection(dbAs(env, U.jug), path('salud')), {
        ...reporte,
        revisada: true,
        ...auditCreate(U.jug),
      }),
    );
    await assertFails(
      addDoc(collection(dbAs(env, U.jug), path('salud')), {
        ...reporte,
        reportado_por: P.coach,
        ...auditCreate(U.jug),
      }),
    );
    await assertSucceeds(getDoc(doc(dbAs(env, U.jug), path('salud/sal-1'))));
    await assertFails(
      updateDoc(doc(dbAs(env, U.jug), path('salud/sal-1')), {
        estado: 'alta',
        ...auditUpdate(U.jug),
      }),
    );
  });

  it('el familiar reporta y lee los de su tutelado; nunca los de otras familias', async () => {
    await assertSucceeds(
      addDoc(collection(dbAs(env, U.fam), path('salud')), {
        ...saludData(P.jug, EQ1),
        reportado_por: P.fam,
        revisada: false,
        ...auditCreate(U.fam),
      }),
    );
    await assertSucceeds(getDoc(doc(dbAs(env, U.fam), path('salud/sal-1'))));
    await assertFails(getDoc(doc(dbAs(env, U.fam), path('salud/sal-2'))));
    await assertFails(getDoc(doc(dbAs(env, U.jug2), path('salud/sal-1'))));
  });

  it('seguimiento: lo escribe el entrenador; lo leen staff, jugador y familia', async () => {
    const seg = (por: string, uid: string) => ({
      fecha: ts('2026-11-25T10:00:00Z'),
      nota: 'Fisio',
      progreso_pct: 60,
      registrado_por: por,
      ...auditCreate(uid),
    });
    await assertSucceeds(
      addDoc(
        collection(dbAs(env, U.coach), path('salud/sal-1/seguimiento')),
        seg(P.coach, U.coach),
      ),
    );
    await assertFails(
      addDoc(
        collection(dbAs(env, U.asist), path('salud/sal-1/seguimiento')),
        seg(P.asist, U.asist),
      ),
    );
    await assertFails(
      addDoc(collection(dbAs(env, U.jug), path('salud/sal-1/seguimiento')), seg(P.jug, U.jug)),
    );
    for (const uid of [U.asist, U.jug, U.fam])
      await assertSucceeds(getDoc(doc(dbAs(env, uid), path('salud/sal-1/seguimiento/seg-1'))));
    await assertFails(getDoc(doc(dbAs(env, U.fam2), path('salud/sal-1/seguimiento/seg-1'))));
  });
});

describe('sanciones', () => {
  it('las escriben el staff del equipo y el coordinador', async () => {
    const s = (uid: string) => ({
      jugador_uid: P.jug,
      equipo_uid: EQ1,
      motivo: 'manual',
      partidos_restantes: 2,
      ...auditCreate(uid),
    });
    await assertSucceeds(addDoc(collection(dbAs(env, U.coord), path('sanciones')), s(U.coord)));
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.asist), path('sanciones/san-1')), {
        partidos_restantes: 0,
        ...auditUpdate(U.asist),
      }),
    );
    await assertFails(addDoc(collection(dbAs(env, U.jug), path('sanciones')), s(U.jug)));
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach2), path('sanciones/san-1')), {
        partidos_restantes: 0,
        ...auditUpdate(U.coach2),
      }),
    );
  });

  it('las ven el staff, el jugador y su familia', async () => {
    for (const uid of [U.coach, U.jug, U.fam])
      await assertSucceeds(getDoc(doc(dbAs(env, uid), path('sanciones/san-1'))));
    await assertFails(getDoc(doc(dbAs(env, U.fam2), path('sanciones/san-1'))));
  });
});

describe('documentos médicos (matriz §7.2)', () => {
  it('suben el coordinador y el familiar del jugador; el staff no', async () => {
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.fam), path('documentos_medicos/doc-f')), {
        ...documentoData(P.jug, 'doc-f', P.fam),
        ...auditCreate(U.fam),
      }),
    );
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.coord), path('documentos_medicos/doc-c')), {
        ...documentoData(P.jug, 'doc-c', P.coord),
        ...auditCreate(U.coord),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.coach), path('documentos_medicos/doc-e')), {
        ...documentoData(P.jug, 'doc-e', P.coach),
        ...auditCreate(U.coach),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.fam2), path('documentos_medicos/doc-g')), {
        ...documentoData(P.jug, 'doc-g', P.fam2),
        ...auditCreate(U.fam2),
      }),
    );
  });

  it('la ruta de Storage y el tipo de fichero se validan', async () => {
    await assertFails(
      setDoc(doc(dbAs(env, U.fam), path('documentos_medicos/doc-x')), {
        ...documentoData(P.jug, 'otro-id', P.fam),
        ...auditCreate(U.fam),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.fam), path('documentos_medicos/doc-y')), {
        ...documentoData(P.jug, 'doc-y', P.fam),
        content_type: 'application/x-msdownload',
        ...auditCreate(U.fam),
      }),
    );
  });

  it('leen coordinador, entrenador, jugador y familia; ni ayudante ni otras familias', async () => {
    for (const uid of [U.coord, U.coach, U.jug, U.fam])
      await assertSucceeds(getDoc(doc(dbAs(env, uid), path('documentos_medicos/doc-1'))));
    for (const uid of [U.asist, U.fam2, U.coach2])
      await assertFails(getDoc(doc(dbAs(env, uid), path('documentos_medicos/doc-1'))));
  });

  it('solo el coordinador hace el borrado lógico; nadie lo borra físicamente', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.fam), path('documentos_medicos/doc-1')), auditSoftDelete(U.fam)),
    );
    await assertSucceeds(
      updateDoc(
        doc(dbAs(env, U.coord), path('documentos_medicos/doc-1')),
        auditSoftDelete(U.coord),
      ),
    );
    await assertFails(deleteDoc(doc(dbAs(env, U.coord), path('documentos_medicos/doc-1'))));
  });

  it(`${EQ2}: el entrenador de otro equipo no ve documentos de ${P.jug}`, async () => {
    await assertFails(getDoc(doc(dbAs(env, U.coach2), path('documentos_medicos/doc-1'))));
  });
});
