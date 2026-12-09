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
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { convocatoriaData, EQ1, EQ2, P, path, seedScenario, U } from './fixtures';
import {
  auditCreate,
  auditUpdate,
  createRulesTestEnv,
  dbAs,
  seed,
  seededAudit,
  ts,
  type DocData,
} from './helpers';

/**
 * Fase 5: publicación en transacción, jugadores externos, «No puedo» por lesión, pase de
 * lista del ayudante con escalado de lesiones (ADR-0042) y lesiones sin revisar.
 */
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedScenario(env);
  const a = seededAudit();
  await seed(env, {
    // Convocatoria de EQ2 con un jugador externo (P.jug, de EQ1).
    [path('convocatorias/conv-ext')]: {
      ...convocatoriaData(EQ2, [P.jug2], 'publicada', { jugadores_externos_uids: [P.jug] }),
      ...a,
    },
    [path(`convocatorias/conv-ext/respuestas/${P.jug}`)]: {
      equipo_uid: EQ2,
      jugador_uid: P.jug,
      estado: 'pendiente',
      respondido_por: null,
      respondido_en: null,
      ...a,
    },
    [path('salud/s-borrador')]: {
      jugador_uid: P.jug,
      equipo_uid: EQ1,
      tipo: 'lesion',
      gravedad: 'leve',
      fecha_inicio: ts('2026-11-20T10:00:00Z'),
      estado: 'activa',
      reportado_por: P.asist,
      revisada: false,
      ...a,
    },
  });
});
afterAll(async () => {
  await env.cleanup();
});

const saludBorrador = (reportadoPor: string, extra: DocData = {}): DocData => ({
  jugador_uid: P.jug,
  equipo_uid: EQ1,
  tipo: 'lesion',
  gravedad: 'leve',
  fecha_inicio: ts('2026-12-01T18:00:00Z'),
  estado: 'activa',
  origen_evento_uid: 'ent-1',
  reportado_por: reportadoPor,
  revisada: false,
  ...extra,
});

describe('publicar (CU-02)', () => {
  it('el entrenador publica en una transacción: convocatoria, evento enlazado y 20 respuestas', async () => {
    const db = dbAs(env, U.coach);
    const jugadores = Array.from({ length: 20 }, (_, i) => `p-j${i}`);
    await assertSucceeds(
      runTransaction(db as unknown as Firestore, async (tx) => {
        tx.set(doc(db, path('convocatorias/entrenamiento_ent-1')), {
          ...convocatoriaData(EQ1, jugadores, 'publicada', {
            evento_tipo: 'entrenamiento',
            evento_uid: 'ent-1',
            publicada_en: serverTimestamp(),
          }),
          ...auditCreate(U.coach),
        });
        tx.update(doc(db, path('entrenamientos/ent-1')), {
          convocatoria_uid: 'entrenamiento_ent-1',
          ...auditUpdate(U.coach),
        });
        for (const j of jugadores) {
          tx.set(doc(db, path(`convocatorias/entrenamiento_ent-1/respuestas/${j}`)), {
            equipo_uid: EQ1,
            jugador_uid: j,
            estado: 'pendiente',
            respondido_por: null,
            respondido_en: null,
            ...auditCreate(U.coach),
          });
        }
      }),
    );
  });

  it('no crea respuestas de quien no está convocado', async () => {
    const db = dbAs(env, U.coach);
    await assertFails(
      runTransaction(db as unknown as Firestore, async (tx) => {
        tx.set(doc(db, path('convocatorias/conv-1/respuestas/p-intruso')), {
          equipo_uid: EQ1,
          jugador_uid: 'p-intruso',
          estado: 'pendiente',
          respondido_por: null,
          respondido_en: null,
          ...auditCreate(U.coach),
        });
      }),
    );
  });
});

describe('jugadores de otros equipos', () => {
  it('el externo y su familia listan la convocatoria por jugadores_externos_uids', async () => {
    const q = (uid: string, op: 'array-contains' | 'array-contains-any', valor: unknown) =>
      getDocs(
        query(
          collection(dbAs(env, uid), path('convocatorias')),
          where('jugadores_externos_uids', op, valor),
          where('estado', 'in', ['publicada', 'cerrada', 'cancelada']),
        ),
      );
    await assertSucceeds(q(U.jug, 'array-contains', P.jug));
    await assertSucceeds(q(U.fam, 'array-contains-any', [P.jug]));
    await assertFails(q(U.jug2, 'array-contains', P.jug));
  });

  it('el externo responde la suya', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.jug), path(`convocatorias/conv-ext/respuestas/${P.jug}`)), {
        equipo_uid: EQ2,
        jugador_uid: P.jug,
        estado: 'confirmada',
        respondido_por: P.jug,
        respondido_en: serverTimestamp(),
        ...auditUpdate(U.jug),
      }),
    );
  });
});

describe('«No puedo» por lesión (§8.4)', () => {
  it('respuesta e incidencia de salud sin revisar en la misma transacción', async () => {
    const db = dbAs(env, U.fam);
    await assertSucceeds(
      runTransaction(db as unknown as Firestore, async (tx) => {
        tx.update(doc(db, path(`convocatorias/conv-1/respuestas/${P.jug}`)), {
          estado: 'rechazada',
          motivo: 'lesion',
          comentario: 'Tobillo',
          respondido_por: P.fam,
          respondido_en: serverTimestamp(),
          ...auditUpdate(U.fam),
        });
        tx.set(doc(collection(db, path('salud'))), {
          ...saludBorrador(P.fam, { tipo: 'molestia', origen_evento_uid: 'par-1' }),
          ...auditCreate(U.fam),
        });
      }),
    );
  });

  it('el jugador no crea incidencias ya revisadas', async () => {
    const db = dbAs(env, U.jug);
    const batch = writeBatch(db);
    batch.set(doc(collection(db, path('salud'))), {
      ...saludBorrador(P.jug, { revisada: true }),
      ...auditCreate(U.jug),
    });
    await assertFails(batch.commit());
  });
});

describe('pase de lista del ayudante (CU-04)', () => {
  it('18 registros, el evento y una lesión en borrador en una transacción', async () => {
    const db = dbAs(env, U.asist);
    await assertSucceeds(
      runTransaction(db as unknown as Firestore, async (tx) => {
        for (let i = 0; i < 18; i++) {
          tx.set(doc(db, path(`entrenamientos/ent-1/asistencia/p-j${i}`)), {
            equipo_uid: EQ1,
            estado: i === 0 ? 'ausente' : 'presente',
            ...(i === 0 ? { motivo: 'lesion' } : {}),
            registrado_por: P.asist,
            registrado_en: serverTimestamp(),
            ...auditCreate(U.asist),
          });
        }
        tx.update(doc(db, path('entrenamientos/ent-1')), {
          asistencia_registrada_en: serverTimestamp(),
          asistencia_registrada_por: P.asist,
          ...auditUpdate(U.asist),
        });
        tx.set(doc(collection(db, path('salud'))), {
          ...saludBorrador(P.asist),
          ...auditCreate(U.asist),
        });
      }),
    );
  });

  it('el ayudante no crea incidencias revisadas, sin evento ni de otro equipo', async () => {
    const db = dbAs(env, U.asist);
    const crear = (data: DocData) => {
      const batch = writeBatch(db);
      batch.set(doc(collection(db, path('salud'))), { ...data, ...auditCreate(U.asist) });
      return batch.commit();
    };
    await assertFails(crear(saludBorrador(P.asist, { revisada: true })));
    await assertFails(crear(saludBorrador(P.asist, { origen_evento_uid: null })));
    await assertFails(crear(saludBorrador(P.asist, { equipo_uid: EQ2 })));
    await assertFails(crear(saludBorrador(P.coach)));
  });

  it('cancela el entrenamiento y su convocatoria; no edita la convocatoria', async () => {
    const db = dbAs(env, U.asist);
    await assertSucceeds(
      updateDoc(doc(db, path('convocatorias/conv-1')), {
        estado: 'cancelada',
        ...auditUpdate(U.asist),
      }),
    );
    await assertFails(
      updateDoc(doc(db, path('convocatorias/conv-borrador')), {
        estado: 'publicada',
        ...auditUpdate(U.asist),
      }),
    );
    await assertFails(
      updateDoc(doc(db, path('convocatorias/conv-borrador')), {
        estado: 'cancelada',
        mensaje: 'Otro',
        ...auditUpdate(U.asist),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach2), path('convocatorias/conv-1')), {
        estado: 'cancelada',
        ...auditUpdate(U.coach2),
      }),
    );
  });

  it('valida la asistencia del partido para poder iniciarlo', async () => {
    const db = dbAs(env, U.asist);
    const batch = writeBatch(db);
    batch.set(doc(db, path(`partidos/par-1/asistencia/${P.jug}`)), {
      equipo_uid: EQ1,
      estado: 'presente',
      registrado_por: P.asist,
      registrado_en: serverTimestamp(),
      ...auditCreate(U.asist),
    });
    batch.update(doc(db, path('partidos/par-1')), {
      asistencia_validada: true,
      ...auditUpdate(U.asist),
    });
    await assertSucceeds(batch.commit());
  });
});

describe('lesiones sin revisar (escalado, §8.5)', () => {
  const sinRevisar = (uid: string, equipo?: string) =>
    getDocs(
      query(
        collection(dbAs(env, uid), path('salud')),
        ...(equipo ? [where('equipo_uid', '==', equipo)] : []),
        where('revisada', '==', false),
        where('eliminado_en', '==', null),
      ),
    );

  it('el coordinador las lista todas y el staff, las de su equipo', async () => {
    await assertSucceeds(sinRevisar(U.coord));
    await assertSucceeds(sinRevisar(U.coach, EQ1));
    await assertSucceeds(sinRevisar(U.asist, EQ1));
  });

  it('nadie más las lista', async () => {
    await assertFails(sinRevisar(U.coach2, EQ1));
    await assertFails(sinRevisar(U.coach));
    await assertFails(sinRevisar(U.jug));
  });
});
