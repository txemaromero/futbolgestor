import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { EQ1, entrenamientoData, path, seedScenario, U } from './fixtures';
import {
  auditCreate,
  auditUpdate,
  createRulesTestEnv,
  dbAs,
  seed,
  seededAudit,
  ts,
} from './helpers';

/**
 * BL-11 (ADR-0080): los entrenamientos de una serie llevan `serie_uid` (no cambia después) y
 * los cancelados juntos, `cancelacion_serie` (solo cancelados, de 2 a 120). La serie se lee por
 * equipo y serie, como el resto de eventos.
 */
let env: RulesTestEnvironment;

const serie = (dia: string, extra: Record<string, unknown> = {}) => ({
  ...entrenamientoData(EQ1),
  fecha_inicio: ts(`${dia}T18:00:00Z`),
  fecha_fin: ts(`${dia}T19:30:00Z`),
  serie_uid: 'ser',
  ...extra,
});

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedScenario(env);
  const a = seededAudit();
  await seed(env, {
    [path('entrenamientos/ser')]: { ...serie('2026-12-02'), ...a },
    [path('entrenamientos/ser-002')]: { ...serie('2026-12-09'), ...a },
  });
});
afterAll(async () => {
  await env.cleanup();
});

const ref = (uid: string, id: string) => doc(dbAs(env, uid), path(`entrenamientos/${id}`));

/** Cancelación con la marca de la serie (sobre lo que haya), como la escribe el servicio. */
const cancelacion = (uid: string, marca: unknown, extra: Record<string, unknown> = {}) => ({
  estado: 'cancelado',
  motivo_cancelacion: 'Fin de la temporada',
  cancelacion_serie: marca,
  ...extra,
  ...auditUpdate(uid),
});
const marca = (extra: Record<string, unknown> = {}) => ({
  desde_uid: 'ser',
  desde: ts('2026-12-02T18:00:00Z'),
  total: 2,
  ...extra,
});

describe('serie_uid', () => {
  it('el entrenador crea la serie en un batch, cada uno con su serie_uid', async () => {
    const db = dbAs(env, U.coach);
    const batch = writeBatch(db);
    for (const [id, dia] of [
      ['nueva', '2026-12-03'],
      ['nueva-002', '2026-12-10'],
    ] as const) {
      batch.set(doc(db, path(`entrenamientos/${id}`)), {
        ...serie(dia, { serie_uid: 'nueva' }),
        ...auditCreate(U.coach),
      });
    }
    await assertSucceeds(batch.commit());
  });

  it('serie_uid es un texto de hasta 128 caracteres', async () => {
    for (const serieUid of [7, 'x'.repeat(129)]) {
      await assertFails(
        setDoc(ref(U.coach, 'mala'), {
          ...serie('2026-12-03', { serie_uid: serieUid }),
          ...auditCreate(U.coach),
        }),
      );
    }
  });

  it('no cambia ni se quita al editar; el resto sí se edita', async () => {
    await assertSucceeds(
      updateDoc(ref(U.coach, 'ser'), { lugar: 'Campo 2', ...auditUpdate(U.coach) }),
    );
    await assertFails(
      updateDoc(ref(U.coach, 'ser'), { serie_uid: 'otra', ...auditUpdate(U.coach) }),
    );
    await assertFails(updateDoc(ref(U.coord, 'ser'), { serie_uid: null, ...auditUpdate(U.coord) }));
  });

  it('la serie se lista por equipo y serie; otro equipo no la lee', async () => {
    const serieDe = (uid: string) =>
      getDocs(
        query(
          collection(dbAs(env, uid), path('entrenamientos')),
          where('equipo_uid', '==', EQ1),
          where('serie_uid', '==', 'ser'),
        ),
      );
    for (const uid of [U.coord, U.coach, U.jug, U.fam]) await assertSucceeds(serieDe(uid));
    for (const uid of [U.coach2, U.jug2]) await assertFails(serieDe(uid));
  });
});

describe('cancelacion_serie', () => {
  it('entrenador y coordinador cancelan la serie en un batch con la marca', async () => {
    for (const uid of [U.coach, U.coord]) {
      const db = dbAs(env, uid);
      const batch = writeBatch(db);
      for (const id of ['ser', 'ser-002']) {
        batch.update(doc(db, path(`entrenamientos/${id}`)), cancelacion(uid, marca()));
      }
      await assertSucceeds(batch.commit());
      await env.clearFirestore();
      await seedScenario(env);
      await seed(env, {
        [path('entrenamientos/ser')]: { ...serie('2026-12-02'), ...seededAudit() },
        [path('entrenamientos/ser-002')]: { ...serie('2026-12-09'), ...seededAudit() },
      });
    }
  });

  it('solo en un entrenamiento cancelado y con la forma exacta', async () => {
    const malas = [
      cancelacion(U.coach, marca(), { estado: 'programado' }),
      cancelacion(U.coach, marca({ total: 1 })),
      cancelacion(U.coach, marca({ total: 121 })),
      cancelacion(U.coach, marca({ total: 2.5 })),
      cancelacion(U.coach, marca({ desde: '2026-12-02' })),
      cancelacion(U.coach, marca({ desde_uid: '' })),
      cancelacion(U.coach, marca({ motivo: 'x' })),
      cancelacion(U.coach, 'ser'),
    ];
    for (const datos of malas) await assertFails(updateDoc(ref(U.coach, 'ser'), datos));
  });

  it('el ayudante cancela uno desde el pase de lista, pero no una serie', async () => {
    await assertFails(updateDoc(ref(U.asist, 'ser'), cancelacion(U.asist, marca())));
    await assertSucceeds(
      updateDoc(ref(U.asist, 'ser'), {
        estado: 'cancelado',
        motivo_cancelacion: 'Lluvia',
        ...auditUpdate(U.asist),
      }),
    );
  });

  it('ni el entrenador de otro equipo ni un jugador', async () => {
    for (const uid of [U.coach2, U.jug]) {
      await assertFails(updateDoc(ref(uid, 'ser'), cancelacion(uid, marca())));
    }
  });
});
