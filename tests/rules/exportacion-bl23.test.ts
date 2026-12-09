import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import {
  asistenciaData,
  EQ2,
  entrenamientoData,
  equipoData,
  P,
  path,
  seedScenario,
  U,
} from './fixtures';
import { createRulesTestEnv, dbAs, seed, seededAudit, ts } from './helpers';

/**
 * BL-23 · Exportar mis datos con los eventos sin convocatoria y las incidencias de los partidos
 * (ADR-0074). El jugador y su familia leen las incidencias en las que aparece el jugador, aunque
 * no puedan leer el equipo del partido (temporada anterior o jugador externo). Las consultas de
 * `exportacion.service` filtran por cada campo que señala a un jugador.
 */

let env: RulesTestEnvironment;

const incidencia = (campos: Record<string, unknown>) => ({
  equipo_uid: EQ2,
  equipo: 'propio',
  parte: 1,
  minuto: 10,
  minuto_anadido: 0,
  anulada: false,
  registrado_por: P.coach2,
  registrado_en: ts('2026-01-01T11:00:00Z'),
  ...seededAudit(),
  ...campos,
});

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedScenario(env);
  await seed(env, {
    // par-2 es de eq-2: el jugador de eq-1 jugó como externo.
    [path('partidos/par-2/incidencias/inc-ext')]: incidencia({
      tipo: 'gol',
      jugador_uid: P.jug,
    }),
    [path('partidos/par-2/incidencias/inc-cambio')]: incidencia({
      tipo: 'sustitucion',
      entra_uid: P.jug,
      sale_uid: P.jug2,
    }),
    [path('partidos/par-2/incidencias/inc-ajena')]: incidencia({
      tipo: 'amarilla',
      jugador_uid: P.jug2,
    }),
    // Equipo de la temporada anterior: ya no está en `miembros`.
    [path('equipos/eq-ant')]: {
      ...equipoData('Alevín A 24/25', [P.jug]),
      temporada_uid: 't-2425',
      ...seededAudit(),
    },
    [path('entrenamientos/ent-ant')]: {
      ...entrenamientoData('eq-ant'),
      temporada_uid: 't-2425',
      ...seededAudit(),
    },
    [path(`entrenamientos/ent-ant/asistencia/${P.jug}`)]: {
      ...asistenciaData('eq-ant', 'p-coach-ant', P.jug),
      ...seededAudit(),
    },
  });
});
afterAll(async () => {
  await env.cleanup();
});

const CAMPOS = ['jugador_uid', 'entra_uid', 'sale_uid', 'asistencia_uid'] as const;

const incidenciasDe = (uid: string, partido: string, campo: string, jugador: string) =>
  query(
    collection(dbAs(env, uid), path(`partidos/${partido}/incidencias`)),
    where('eliminado_en', '==', null),
    where(campo, '==', jugador),
  );

describe('incidencias del partido en las que aparece el jugador', () => {
  it.each(CAMPOS)('%s: el jugador y su familia las listan aunque no lean el equipo', async (c) => {
    await assertSucceeds(getDocs(incidenciasDe(U.jug, 'par-2', c, P.jug)));
    await assertSucceeds(getDocs(incidenciasDe(U.fam, 'par-2', c, P.jug)));
  });

  it('leen una a una las suyas, no las ajenas ni el partido entero', async () => {
    for (const uid of [U.jug, U.fam]) {
      const db = dbAs(env, uid);
      await assertSucceeds(getDoc(doc(db, path('partidos/par-2/incidencias/inc-ext'))));
      await assertSucceeds(getDoc(doc(db, path('partidos/par-2/incidencias/inc-cambio'))));
      await assertFails(getDoc(doc(db, path('partidos/par-2/incidencias/inc-ajena'))));
      await assertFails(getDocs(collection(db, path('partidos/par-2/incidencias'))));
    }
  });

  it.each(CAMPOS)('%s: otro jugador u otra familia, no', async (c) => {
    // par-1 es de eq-1, que ni jug2 ni fam2 pueden leer.
    await assertFails(getDocs(incidenciasDe(U.jug2, 'par-1', c, P.jug)));
    await assertFails(getDocs(incidenciasDe(U.fam2, 'par-1', c, P.jug)));
  });

  it('el staff de otro equipo tampoco', async () => {
    await assertFails(getDocs(incidenciasDe(U.coach, 'par-2', 'jugador_uid', P.jug2)));
    await assertFails(getDoc(doc(dbAs(env, U.coach), path('partidos/par-2/incidencias/inc-ext'))));
  });
});

describe('eventos de sus equipos de cualquier temporada, sin convocatoria', () => {
  const equiposDe = (uid: string, jugador: string) =>
    query(
      collection(dbAs(env, uid), path('equipos')),
      where('eliminado_en', '==', null),
      where('jugadores_uids', 'array-contains', jugador),
    );
  const entrenamientosDe = (uid: string, equipo: string) =>
    query(
      collection(dbAs(env, uid), path('entrenamientos')),
      where('eliminado_en', '==', null),
      where('equipo_uid', '==', equipo),
    );

  it('el jugador y su familia listan sus equipos, sus eventos y su asistencia', async () => {
    for (const uid of [U.jug, U.fam]) {
      const db = dbAs(env, uid);
      await assertSucceeds(getDocs(equiposDe(uid, P.jug)));
      await assertSucceeds(getDocs(entrenamientosDe(uid, 'eq-ant')));
      await assertSucceeds(getDoc(doc(db, path(`entrenamientos/ent-ant/asistencia/${P.jug}`))));
    }
  });

  it('quien no estuvo en el equipo no lista sus eventos ni lee la asistencia', async () => {
    for (const uid of [U.jug2, U.fam2]) {
      await assertFails(getDocs(entrenamientosDe(uid, 'eq-ant')));
      await assertFails(
        getDoc(doc(dbAs(env, uid), path(`entrenamientos/ent-ant/asistencia/${P.jug}`))),
      );
    }
  });
});
