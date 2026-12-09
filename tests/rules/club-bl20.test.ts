import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { club, seedScenario, U } from './fixtures';
import { auditUpdate, createRulesTestEnv, dbAs } from './helpers';

/**
 * BL-20 (ADR-0085): la zona horaria del club (`configuracion.zona_horaria`) es opcional y solo
 * admite la peninsular o la de Canarias. La cambia el coordinador, como el resto del club.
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

const CONFIG = {
  max_jugadores_equipo: 25,
  amarillas_para_sancion: 5,
  partidos_sancion_roja: 1,
  horas_cierre_convocatoria: 0,
};
const configurar = (uid: string, zona: unknown) =>
  updateDoc(doc(dbAs(env, uid), club()), {
    configuracion: zona === undefined ? CONFIG : { ...CONFIG, zona_horaria: zona },
    ...auditUpdate(uid),
  });

describe('zona horaria del club', () => {
  it('el coordinador elige la peninsular o la de Canarias, o ninguna', async () => {
    await assertSucceeds(configurar(U.coord, 'Atlantic/Canary'));
    await assertSucceeds(configurar(U.coord, 'Europe/Madrid'));
    await assertSucceeds(configurar(U.coord, undefined));
  });

  it('ninguna otra zona ni otro tipo', async () => {
    for (const zona of ['America/Lima', 'Europe/Lisbon', 'canarias', '', 1]) {
      await assertFails(configurar(U.coord, zona));
    }
  });

  it('ni el entrenador ni otro coordinador la cambian', async () => {
    for (const uid of [U.coach, U.coordB]) {
      await assertFails(configurar(uid, 'Atlantic/Canary'));
    }
  });
});
