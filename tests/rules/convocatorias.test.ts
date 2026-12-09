import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { convocatoriaData, EQ1, EQ2, P, path, seedScenario, U } from './fixtures';
import { auditCreate, auditUpdate, createRulesTestEnv, dbAs } from './helpers';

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

const respuesta = (
  jugador: string,
  respondidoPor: string,
  estado = 'confirmada',
  extra: Record<string, unknown> = {},
) => ({
  equipo_uid: EQ1,
  jugador_uid: jugador,
  estado,
  respondido_por: respondidoPor,
  respondido_en: serverTimestamp(),
  ...extra,
});

describe('convocatorias: lectura', () => {
  it('coordinador, entrenador y ayudante del equipo la leen', async () => {
    for (const uid of [U.coord, U.coach, U.asist]) {
      await assertSucceeds(getDoc(doc(dbAs(env, uid), path('convocatorias/conv-1'))));
      await assertSucceeds(getDoc(doc(dbAs(env, uid), path('convocatorias/conv-borrador'))));
    }
  });

  it('el jugador convocado y su familia la leen; otros jugadores y familias no', async () => {
    await assertSucceeds(getDoc(doc(dbAs(env, U.jug), path('convocatorias/conv-1'))));
    await assertSucceeds(getDoc(doc(dbAs(env, U.fam), path('convocatorias/conv-1'))));
    await assertFails(getDoc(doc(dbAs(env, U.jug2), path('convocatorias/conv-1'))));
    await assertFails(getDoc(doc(dbAs(env, U.fam2), path('convocatorias/conv-1'))));
    await assertFails(getDoc(doc(dbAs(env, U.coach2), path('convocatorias/conv-1'))));
  });

  it('jugador y familia no ven los borradores', async () => {
    await assertFails(getDoc(doc(dbAs(env, U.jug), path('convocatorias/conv-borrador'))));
    await assertFails(getDoc(doc(dbAs(env, U.fam), path('convocatorias/conv-borrador'))));
  });

  it('el jugador lista las suyas publicadas', async () => {
    const q = query(
      collection(dbAs(env, U.jug), path('convocatorias')),
      where('jugadores_uids', 'array-contains', P.jug),
      where('estado', 'in', ['publicada', 'cerrada', 'cancelada']),
    );
    await assertSucceeds(getDocs(q));
    await assertFails(
      getDocs(
        query(
          collection(dbAs(env, U.jug), path('convocatorias')),
          where('jugadores_uids', 'array-contains', P.jug),
        ),
      ),
    );
  });

  it('el familiar lista las de su tutelado', async () => {
    const q = query(
      collection(dbAs(env, U.fam), path('convocatorias')),
      where('jugadores_uids', 'array-contains-any', [P.jug]),
      where('estado', 'in', ['publicada', 'cerrada', 'cancelada']),
    );
    await assertSucceeds(getDocs(q));
  });
});

describe('convocatorias: escritura', () => {
  it('el entrenador del equipo y el coordinador crean y editan', async () => {
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.coach), path('convocatorias/conv-n')), {
        ...convocatoriaData(EQ1, [P.jug], 'borrador'),
        ...auditCreate(U.coach),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.coord), path('convocatorias/conv-1')), {
        mensaje: 'Puntuales',
        ...auditUpdate(U.coord),
      }),
    );
  });

  it('ayudante, entrenador ajeno, jugador y familiar no la crean ni la editan', async () => {
    for (const uid of [U.asist, U.coach2, U.jug, U.fam]) {
      await assertFails(
        setDoc(doc(dbAs(env, uid), path(`convocatorias/conv-${uid}`)), {
          ...convocatoriaData(EQ1, [P.jug]),
          ...auditCreate(uid),
        }),
      );
      await assertFails(
        updateDoc(doc(dbAs(env, uid), path('convocatorias/conv-1')), {
          mensaje: 'X',
          ...auditUpdate(uid),
        }),
      );
    }
  });

  it('publicar: batch que cambia el estado y crea las respuestas en pendiente', async () => {
    const db = dbAs(env, U.coach);
    const batch = writeBatch(db);
    batch.update(doc(db, path('convocatorias/conv-borrador')), {
      estado: 'publicada',
      publicada_en: serverTimestamp(),
      ...auditUpdate(U.coach),
    });
    batch.set(doc(db, path(`convocatorias/conv-borrador/respuestas/${P.jug}`)), {
      equipo_uid: EQ1,
      jugador_uid: P.jug,
      estado: 'pendiente',
      respondido_por: null,
      respondido_en: null,
      ...auditCreate(U.coach),
    });
    await assertSucceeds(batch.commit());
  });

  it('el staff no responde en nombre del jugador', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach), path(`convocatorias/conv-1/respuestas/${P.jug}`)), {
        estado: 'confirmada',
        respondido_por: P.coach,
        respondido_en: serverTimestamp(),
        ...auditUpdate(U.coach),
      }),
    );
  });
});

describe('respuestas: un jugador solo actualiza la suya', () => {
  const resp = (conv: string, jugador: string) =>
    path(`convocatorias/${conv}/respuestas/${jugador}`);

  it('el jugador confirma en un toque', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.jug), resp('conv-1', P.jug)), {
        ...respuesta(P.jug, P.jug),
        ...auditUpdate(U.jug),
      }),
    );
  });

  it('el jugador rechaza con motivo y comentario', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.jug), resp('conv-1', P.jug)), {
        ...respuesta(P.jug, P.jug, 'rechazada', { motivo: 'estudios', comentario: 'Examen' }),
        ...auditUpdate(U.jug),
      }),
    );
  });

  it('el familiar responde por su tutelado', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.fam), resp('conv-1', P.jug)), {
        ...respuesta(P.jug, P.fam),
        ...auditUpdate(U.fam),
      }),
    );
  });

  it('nadie responde por otro jugador', async () => {
    await assertFails(
      setDoc(doc(dbAs(env, U.jug2), resp('conv-1', P.jug)), {
        ...respuesta(P.jug, P.jug2),
        ...auditCreate(U.jug2),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.fam2), resp('conv-1', P.jug)), {
        ...respuesta(P.jug, P.fam2),
        ...auditUpdate(U.fam2),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.jug), resp('conv-1', P.jug)), {
        ...respuesta(P.jug, P.fam),
        ...auditUpdate(U.jug),
      }),
    );
  });

  it('un jugador no convocado no responde', async () => {
    await assertFails(
      setDoc(doc(dbAs(env, U.jug2), resp('conv-1', P.jug2)), {
        ...respuesta(P.jug2, P.jug2),
        ...auditCreate(U.jug2),
      }),
    );
  });

  it('solo mientras está publicada y antes del cierre', async () => {
    await assertFails(
      setDoc(doc(dbAs(env, U.jug), resp('conv-cerrada', P.jug)), {
        ...respuesta(P.jug, P.jug),
        ...auditCreate(U.jug),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.jug), resp('conv-borrador', P.jug)), {
        ...respuesta(P.jug, P.jug),
        ...auditCreate(U.jug),
      }),
    );
  });

  it('el jugador no vuelve la respuesta a pendiente ni pone otro motivo', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.jug), resp('conv-1', P.jug)), {
        ...respuesta(P.jug, P.jug, 'pendiente'),
        ...auditUpdate(U.jug),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.jug), resp('conv-1', P.jug)), {
        ...respuesta(P.jug, P.jug, 'rechazada', { motivo: 'aburrimiento' }),
        ...auditUpdate(U.jug),
      }),
    );
  });

  it('las respuestas las leen el staff, el jugador y su familia', async () => {
    for (const uid of [U.coord, U.coach, U.asist, U.jug, U.fam]) {
      await assertSucceeds(getDoc(doc(dbAs(env, uid), resp('conv-1', P.jug))));
    }
    for (const uid of [U.jug2, U.fam2, U.coach2]) {
      await assertFails(getDoc(doc(dbAs(env, uid), resp('conv-1', P.jug))));
    }
  });

  it('el entrenador ve el resumen de respuestas de su equipo', async () => {
    await assertSucceeds(
      getDocs(collection(dbAs(env, U.coach), path('convocatorias/conv-1/respuestas'))),
    );
    await assertFails(
      getDocs(collection(dbAs(env, U.coach), path('convocatorias/conv-2/respuestas'))),
    );
    await assertFails(
      getDocs(collection(dbAs(env, U.jug), path('convocatorias/conv-1/respuestas'))),
    );
  });

  it(`${EQ2}: la convocatoria de otro equipo no admite respuestas de ${P.jug}`, async () => {
    await assertFails(
      setDoc(doc(dbAs(env, U.jug), resp('conv-2', P.jug)), {
        ...respuesta(P.jug, P.jug, 'confirmada', { equipo_uid: EQ2 }),
        ...auditCreate(U.jug),
      }),
    );
  });
});
