import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { ROLES_LISTABLES_SIN_STAFF } from '../../apps/mobile/src/domain/roles';
import { P, path, seedScenario, U } from './fixtures';
import { createRulesTestEnv, dbAs } from './helpers';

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

/** La consulta de la app para el jugador y el familiar: `subscribePersonasVisibles` + `activeQuery`. */
function consultaVisibles(uid: string) {
  return query(
    collection(dbAs(env, uid), path('personas')),
    where('eliminado_en', '==', null),
    where('roles', 'array-contains-any', [...ROLES_LISTABLES_SIN_STAFF]),
  );
}

/** La de antes (y la del staff): toda la colección. */
function consultaTodas(uid: string) {
  return query(collection(dbAs(env, uid), path('personas')), where('eliminado_en', '==', null));
}

describe('personas que listan el jugador y el familiar (ADR-0094)', () => {
  it('el familiar hace la consulta de la app y ve a su hijo y al staff, no a otras familias', async () => {
    const snap = await assertSucceeds(getDocs(consultaVisibles(U.fam)));
    const uids = snap.docs.map((d) => d.id);
    expect(uids).toEqual(expect.arrayContaining([P.jug, P.coach, P.coord]));
    expect(uids).not.toContain(P.fam2);
    expect(uids).not.toContain(P.fam);
  });

  it('el jugador también puede hacerla', async () => {
    await assertSucceeds(getDocs(consultaVisibles(U.jug)));
  });

  it('sin el filtro de roles, las reglas rechazan la lista al jugador y al familiar', async () => {
    await assertFails(getDocs(consultaTodas(U.fam)));
    await assertFails(getDocs(consultaTodas(U.jug)));
    await assertSucceeds(getDocs(consultaTodas(U.coach)));
  });

  it('quien no es miembro activo no la hace ni con el filtro', async () => {
    await assertFails(getDocs(consultaVisibles(U.out)));
    await assertFails(getDocs(consultaVisibles(U.pend)));
    await assertFails(getDocs(consultaVisibles(U.coordB)));
  });
});
