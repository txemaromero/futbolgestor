import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, runTransaction } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { convocatoriaData, EQ1, P, path, seedScenario, U } from './fixtures';
import { auditCreate, createRulesTestEnv, dbAs } from './helpers';

/**
 * ADR-0093: al guardar o publicar, la app lee en la transacción la convocatoria del evento
 * (`{tipo}_{eventoUid}`), que la primera vez aún no existe. La regla de lectura dependía del
 * documento (`resource.data.equipo_uid`), así que solo la coordinación podía crearla: un
 * entrenador recibía «No tienes permiso». Como con los formularios de bienestar (ADR-0045),
 * cualquier miembro activo puede saber que una convocatoria todavía no existe.
 */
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

const NUEVA = path('convocatorias/partido_par-nuevo');

/** Lo que hace `guardarConvocatoria`: leer la convocatoria y, si no existe, crearla. */
const crearComoLaApp = (uid: string) => {
  const db = dbAs(env, uid);
  return runTransaction(db, async (tx) => {
    const ref = doc(db, NUEVA);
    const actual = await tx.get(ref);
    expect(actual.exists()).toBe(false);
    tx.set(ref, {
      ...convocatoriaData(EQ1, [P.jug], 'borrador', { evento_uid: 'par-nuevo' }),
      ...auditCreate(uid),
    });
  });
};

describe('convocatoria nueva (ADR-0093)', () => {
  it('el entrenador del equipo la crea en una transacción que antes la lee', async () => {
    await assertSucceeds(crearComoLaApp(U.coach));
    await assertSucceeds(getDoc(doc(dbAs(env, U.coach), NUEVA)));
  });

  it('cualquier miembro activo sabe que aún no existe; quien no es miembro activo, no', async () => {
    for (const uid of [U.coach, U.coach2, U.asist, U.jug, U.fam]) {
      await assertSucceeds(getDoc(doc(dbAs(env, uid), NUEVA)));
    }
    for (const uid of [U.out, U.pend, U.bloq, U.coordB]) {
      await assertFails(getDoc(doc(dbAs(env, uid), NUEVA)));
    }
  });

  it('la excepción es solo para las que no existen: las demás siguen protegidas', async () => {
    // El entrenador de otro equipo no lee la del equipo 1 ni la puede crear.
    await assertFails(getDoc(doc(dbAs(env, U.coach2), path('convocatorias/conv-1'))));
    await assertFails(crearComoLaApp(U.coach2));
    // Un borrador sigue sin verlo el jugador.
    await assertFails(getDoc(doc(dbAs(env, U.jug), path('convocatorias/conv-borrador'))));
  });
});
