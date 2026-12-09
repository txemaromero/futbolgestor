import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { addDoc, collection, doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { P, path, seedScenario, U } from './fixtures';
import { auditUpdate, createRulesTestEnv, dbAs } from './helpers';

/**
 * BL-08 (ADR-0084): el género del jugador va en sus datos privados (`privado/datos`), con la
 * misma lectura y escritura que la fecha de nacimiento, y solo admite `masculino` o `femenino`.
 * Asignar a alguien de otro género que la categoría queda en la auditoría (`excepcion_genero`).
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

const privado = (uid: string, persona: string = P.jug) =>
  doc(dbAs(env, uid), path(`personas/${persona}/privado/datos`));
const genero = (uid: string, valor: unknown, persona: string = P.jug) =>
  updateDoc(privado(uid, persona), { genero: valor, ...auditUpdate(uid) });

describe('género en los datos privados', () => {
  it('lo escriben el coordinador, el propio jugador y su familia; se puede vaciar', async () => {
    await assertSucceeds(genero(U.coord, 'femenino'));
    await assertSucceeds(genero(U.jug, 'masculino'));
    await assertSucceeds(genero(U.fam, null));
  });

  it('solo masculino o femenino', async () => {
    for (const valor of ['mixto', 'otro', 1, true]) await assertFails(genero(U.coord, valor));
  });

  it('ni el staff ni otro jugador o familia lo escriben', async () => {
    for (const uid of [U.coach, U.asist, U.jug2, U.fam2]) {
      await assertFails(genero(uid, 'femenino'));
    }
  });

  it('lo leen quienes ya leían la fecha de nacimiento: no otra familia ni otro jugador', async () => {
    await assertSucceeds(genero(U.coord, 'femenino'));
    for (const uid of [U.coord, U.coach, U.jug, U.fam]) {
      await assertSucceeds(getDoc(privado(uid)));
    }
    for (const uid of [U.jug2, U.fam2, U.coach2]) await assertFails(getDoc(privado(uid)));
  });
});

describe('auditoría: excepción de género', () => {
  it('el coordinador registra la asignación de otro género que la categoría', async () => {
    await assertSucceeds(
      addDoc(collection(dbAs(env, U.coord), path('auditoria')), {
        actor_uid: U.coord,
        accion: 'excepcion_genero',
        entidad: 'persona',
        entidad_uid: P.jug,
        resumen: 'Infantil A: Jugador',
        timestamp: serverTimestamp(),
      }),
    );
  });
});
