import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { EQ1, P, path, seedScenario, U } from './fixtures';
import { auditCreate, createRulesTestEnv, dbAs, ts } from './helpers';

/**
 * Fase 11 · cola offline (§13, ADR-0065). Sin cambios en las reglas: estos tests fijan lo que
 * la cola da por supuesto para que el reenvío de un reporte de salud sea idempotente:
 * - el jugador lo crea con el ID que fijó la app al encolarlo;
 * - reescribirlo después es una edición, que se le deniega;
 * - y puede leerlo, para comprobar que el envío anterior ya llegó.
 */

let env: RulesTestEnvironment;

const reporte = {
  jugador_uid: P.jug,
  equipo_uid: EQ1,
  tipo: 'molestia',
  zona: 'Rodilla',
  gravedad: 'leve',
  fecha_inicio: ts('2026-12-01T10:00:00Z'),
  estado: 'activa',
  reportado_por: P.jug,
  revisada: false,
};
const ruta = path('salud/rep-cola-1');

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

describe('reporte de salud con ID fijo (cola offline)', () => {
  it('el jugador lo crea con el ID de la cola; un reenvío se deniega y lo puede leer', async () => {
    const db = dbAs(env, U.jug);
    await assertSucceeds(setDoc(doc(db, ruta), { ...reporte, ...auditCreate(U.jug) }));
    await assertFails(setDoc(doc(db, ruta), { ...reporte, ...auditCreate(U.jug) }));
    await assertSucceeds(getDoc(doc(db, ruta)));
    await assertSucceeds(getDoc(doc(dbAs(env, U.fam), ruta)));
  });

  it('nadie ajeno lo lee para comprobarlo, ni lo crea en nombre de otro jugador', async () => {
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.jug), ruta), { ...reporte, ...auditCreate(U.jug) }),
    );
    await assertFails(getDoc(doc(dbAs(env, U.jug2), ruta)));
    await assertFails(getDoc(doc(dbAs(env, U.fam2), ruta)));
    await assertFails(
      setDoc(doc(dbAs(env, U.jug2), path('salud/rep-cola-2')), {
        ...reporte,
        reportado_por: P.jug2,
        ...auditCreate(U.jug2),
      }),
    );
  });
});
