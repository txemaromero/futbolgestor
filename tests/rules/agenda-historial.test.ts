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
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { EQ1, EQ2, entrenamientoData, P, partidoData, path, seedScenario, T, U } from './fixtures';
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
 * Fase 4: colección `agenda` (ocupación para detectar conflictos, ADR-0034) e historial de
 * temporadas anteriores (RF-013, ADR-0036).
 */
let env: RulesTestEnvironment;

const agendaData = (
  tipo: string,
  evento: string,
  equipo: string,
  extra: DocData = {},
): DocData => ({
  evento_tipo: tipo,
  evento_uid: evento,
  equipo_uid: equipo,
  temporada_uid: T,
  fecha_inicio: ts('2026-12-01T18:00:00Z'),
  fecha_fin: ts('2026-12-01T19:30:00Z'),
  recurso_uids: ['campo-1'],
  cancelado: false,
  ...extra,
});

const T_OLD = 't-2425';
const EQ_OLD = 'eq-old';

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedScenario(env);
  const a = seededAudit();
  await seed(env, {
    [path('agenda/entrenamiento_ent-1')]: { ...agendaData('entrenamiento', 'ent-1', EQ1), ...a },
    [path('agenda/entrenamiento_ent-2')]: { ...agendaData('entrenamiento', 'ent-2', EQ2), ...a },
    // Temporada anterior: equipo con otro ID (copia), donde estaban jug, bloq y coach2.
    [path(`temporadas/${T_OLD}`)]: {
      nombre: '2024/25',
      slug: '2024-25',
      fecha_inicio: ts('2024-08-01T00:00:00Z'),
      fecha_fin: ts('2025-06-30T00:00:00Z'),
      estado: 'cerrada',
      es_activa: false,
      ...a,
    },
    [path(`equipos/${EQ_OLD}`)]: {
      temporada_uid: T_OLD,
      categoria_uid: 'cat-ale',
      nombre: 'Benjamín A',
      entrenadores_uids: [P.coach2],
      ayudantes_uids: [],
      jugadores_uids: [P.jug, P.bloq],
      es_activo: true,
      ...a,
    },
    [path('entrenamientos/ent-old')]: {
      ...entrenamientoData(EQ_OLD),
      temporada_uid: T_OLD,
      fecha_inicio: ts('2025-03-01T18:00:00Z'),
      fecha_fin: ts('2025-03-01T19:30:00Z'),
      estado: 'finalizado',
      ...a,
    },
    [path('partidos/par-old')]: {
      ...partidoData(EQ_OLD),
      temporada_uid: T_OLD,
      fecha_inicio: ts('2025-03-08T10:00:00Z'),
      estado: 'finalizado',
      ...a,
    },
  });
});
afterAll(async () => {
  await env.cleanup();
});

describe('agenda: lectura', () => {
  const listar = (uid: string) =>
    getDocs(
      query(
        collection(dbAs(env, uid), path('agenda')),
        where('temporada_uid', '==', T),
        where('eliminado_en', '==', null),
        where('fecha_inicio', '>=', ts('2026-11-30T00:00:00Z')),
      ),
    );

  it('coordinador y todo el staff la leen (también la de otros equipos)', async () => {
    for (const uid of [U.coord, U.coach, U.coach2, U.asist]) {
      await assertSucceeds(listar(uid));
      await assertSucceeds(getDoc(doc(dbAs(env, uid), path('agenda/entrenamiento_ent-2'))));
    }
  });

  it('jugadores, familias, bloqueados y otros clubes no la leen', async () => {
    for (const uid of [U.jug, U.fam, U.bloq, U.coordB, U.out]) {
      await assertFails(listar(uid));
      await assertFails(getDoc(doc(dbAs(env, uid), path('agenda/entrenamiento_ent-1'))));
    }
  });
});

describe('agenda: escritura junto al evento', () => {
  it('el entrenador crea el evento y su agenda en el mismo batch', async () => {
    const db = dbAs(env, U.coach);
    const batch = writeBatch(db);
    batch.set(doc(db, path('entrenamientos/ent-n')), {
      ...entrenamientoData(EQ1),
      recurso_uids: ['campo-1'],
      ...auditCreate(U.coach),
    });
    batch.set(doc(db, path('agenda/entrenamiento_ent-n')), {
      ...agendaData('entrenamiento', 'ent-n', EQ1),
      ...auditCreate(U.coach),
    });
    await assertSucceeds(batch.commit());
  });

  it('una serie semanal de 60 eventos cabe en un batch (límites de las reglas)', async () => {
    const db = dbAs(env, U.coach);
    const batch = writeBatch(db);
    for (let i = 0; i < 60; i++) {
      const id = `serie-${i}`;
      const inicio = new Date(Date.UTC(2026, 8, 1 + i * 2, 18));
      const fin = new Date(inicio.getTime() + 90 * 60_000);
      const franja = { fecha_inicio: ts(inicio.toISOString()), fecha_fin: ts(fin.toISOString()) };
      batch.set(doc(db, path(`entrenamientos/${id}`)), {
        ...entrenamientoData(EQ1),
        ...franja,
        ...auditCreate(U.coach),
      });
      batch.set(doc(db, path(`agenda/entrenamiento_${id}`)), {
        ...agendaData('entrenamiento', id, EQ1, franja),
        ...auditCreate(U.coach),
      });
    }
    await assertSucceeds(batch.commit());
  });

  it('el coordinador escribe la de cualquier equipo; un entrenador, solo la del suyo', async () => {
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.coord), path('agenda/partido_par-2')), {
        ...agendaData('partido', 'par-2', EQ2),
        ...auditCreate(U.coord),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.coach2), path('agenda/partido_par-1')), {
        ...agendaData('partido', 'par-1', EQ1),
        ...auditCreate(U.coach2),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach2), path('agenda/entrenamiento_ent-1')), {
        recurso_uids: [],
        ...auditUpdate(U.coach2),
      }),
    );
  });

  it('jugadores, familias y ayudantes no la crean', async () => {
    for (const uid of [U.jug, U.fam, U.asist]) {
      await assertFails(
        setDoc(doc(dbAs(env, uid), path('agenda/partido_par-1')), {
          ...agendaData('partido', 'par-1', EQ1),
          ...auditCreate(uid),
        }),
      );
    }
  });

  it('valida la forma: ID = tipo_evento, campos conocidos y franja válida', async () => {
    const db = dbAs(env, U.coach);
    const crear = (id: string, data: DocData) =>
      setDoc(doc(db, path(`agenda/${id}`)), { ...data, ...auditCreate(U.coach) });
    await assertFails(crear('entrenamiento_otro', agendaData('entrenamiento', 'ent-z', EQ1)));
    await assertFails(
      crear('entrenamiento_ent-z', agendaData('entrenamiento', 'ent-z', EQ1, { extra: 1 })),
    );
    await assertFails(
      crear(
        'entrenamiento_ent-z',
        agendaData('entrenamiento', 'ent-z', EQ1, { fecha_fin: ts('2026-12-01T18:00:00Z') }),
      ),
    );
    await assertFails(crear('reunion_ent-z', agendaData('reunion', 'ent-z', EQ1)));
    await assertSucceeds(crear('entrenamiento_ent-z', agendaData('entrenamiento', 'ent-z', EQ1)));
  });

  it('el ayudante solo la marca como cancelada', async () => {
    const db = dbAs(env, U.asist);
    await assertSucceeds(
      updateDoc(doc(db, path('agenda/entrenamiento_ent-1')), {
        cancelado: true,
        ...auditUpdate(U.asist),
      }),
    );
    await assertFails(
      updateDoc(doc(db, path('agenda/entrenamiento_ent-1')), {
        fecha_inicio: ts('2026-12-01T17:00:00Z'),
        ...auditUpdate(U.asist),
      }),
    );
  });

  it('no se cambia de equipo ni se borra', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.coord), path('agenda/entrenamiento_ent-1')), {
        equipo_uid: EQ2,
        ...auditUpdate(U.coord),
      }),
    );
    await assertFails(deleteDoc(doc(dbAs(env, U.coord), path('agenda/entrenamiento_ent-1'))));
  });
});

describe('auditoría de cancelaciones', () => {
  it('el staff registra «cancelacion_evento»; una acción desconocida no', async () => {
    const db = dbAs(env, U.coach);
    const registro = (accion: string) => ({
      actor_uid: U.coach,
      accion,
      entidad: 'entrenamiento',
      entidad_uid: 'ent-1',
      resumen: 'Alevín A · 2026-12-01 18:00 · Lluvia',
      timestamp: auditCreate(U.coach).creado_en,
    });
    await assertSucceeds(setDoc(doc(db, path('auditoria/a1')), registro('cancelacion_evento')));
    await assertFails(setDoc(doc(db, path('auditoria/a2')), registro('borrado_evento')));
  });
});

describe('historial: eventos de equipos de temporadas anteriores', () => {
  const listar = (uid: string, coleccion: string) =>
    getDocs(
      query(
        collection(dbAs(env, uid), path(coleccion)),
        where('equipo_uid', '==', EQ_OLD),
        where('eliminado_en', '==', null),
        where('fecha_inicio', '>=', ts('2024-08-01T00:00:00Z')),
      ),
    );

  it('los lee quien figuraba en el equipo (jugador o staff) y la familia del jugador', async () => {
    for (const uid of [U.jug, U.coach2, U.fam]) {
      await assertSucceeds(getDoc(doc(dbAs(env, uid), path('entrenamientos/ent-old'))));
      await assertSucceeds(getDoc(doc(dbAs(env, uid), path('partidos/par-old'))));
      await assertSucceeds(listar(uid, 'entrenamientos'));
      await assertSucceeds(listar(uid, 'partidos'));
    }
  });

  it('no los leen quienes no estaban, los bloqueados ni otros clubes', async () => {
    for (const uid of [U.jug2, U.fam2, U.coach, U.asist, U.bloq, U.coordB]) {
      await assertFails(getDoc(doc(dbAs(env, uid), path('entrenamientos/ent-old'))));
      await assertFails(listar(uid, 'partidos'));
    }
  });

  it('el coordinador lee todo el historial', async () => {
    await assertSucceeds(listar(U.coord, 'entrenamientos'));
    await assertSucceeds(
      getDocs(
        query(
          collection(dbAs(env, U.coord), path('partidos')),
          where('temporada_uid', 'in', [T, T_OLD]),
        ),
      ),
    );
  });

  it('figurar en un equipo antiguo no da permiso para escribir sus eventos', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach2), path('entrenamientos/ent-old')), {
        lugar: 'Otro',
        ...auditUpdate(U.coach2),
      }),
    );
  });
});
