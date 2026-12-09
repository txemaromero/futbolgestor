import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { P, path, seedScenario, U } from './fixtures';
import { createRulesTestEnv, dbAs, seed, ts } from './helpers';

/**
 * BL-14 (ADR-0083): `disponibilidad/{jugador}` dice solo si el jugador tiene una lesión activa.
 * La lee el staff de cualquier equipo (para avisar al convocarlo como externo) y el
 * coordinador; jugadores, familias, pendientes, bloqueados y otros clubes, no. Solo la escribe
 * la función (Admin SDK).
 */
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedScenario(env);
  await seed(env, {
    // Un jugador del equipo 2: el entrenador del equipo 1 no lee su salud, pero sí esto.
    [path(`disponibilidad/${P.jug2}`)]: {
      jugador_uid: P.jug2,
      lesion_activa: true,
      actualizado_en: ts('2026-12-01T10:00:00Z'),
    },
  });
});
afterAll(async () => {
  await env.cleanup();
});

const ref = (uid: string) => doc(dbAs(env, uid), path(`disponibilidad/${P.jug2}`));
const lesionados = (uid: string) =>
  getDocs(
    query(collection(dbAs(env, uid), path('disponibilidad')), where('lesion_activa', '==', true)),
  );

describe('disponibilidad: lectura', () => {
  it('la leen el coordinador y el staff de cualquier equipo, también como lista', async () => {
    for (const uid of [U.coord, U.coach, U.coach2, U.asist]) {
      await assertSucceeds(getDoc(ref(uid)));
      await assertSucceeds(lesionados(uid));
    }
  });

  it('no la leen jugadores, familias, pendientes, bloqueados ni otros clubes', async () => {
    for (const uid of [U.jug, U.jug2, U.fam, U.fam2, U.pend, U.bloq, U.out, U.coordB]) {
      await assertFails(getDoc(ref(uid)));
      await assertFails(lesionados(uid));
    }
  });
});

describe('disponibilidad: escritura', () => {
  it('nadie la escribe desde la app, ni el coordinador', async () => {
    for (const uid of [U.coord, U.coach2, U.jug2]) {
      await assertFails(
        setDoc(doc(dbAs(env, uid), path(`disponibilidad/${P.jug}`)), {
          jugador_uid: P.jug,
          lesion_activa: false,
        }),
      );
      await assertFails(updateDoc(ref(uid), { lesion_activa: false }));
      await assertFails(deleteDoc(ref(uid)));
    }
  });
});
