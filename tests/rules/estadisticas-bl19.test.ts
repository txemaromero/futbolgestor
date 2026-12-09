import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { bienestarPreData, P, partidoData, path, saludData, seedScenario, U } from './fixtures';
import { createRulesTestEnv, dbAs, seed, seededAudit, ts } from './helpers';

/**
 * BL-19 (ADR-0078): estadísticas de otra temporada. El staff de un equipo de una temporada
 * anterior (figura en el documento del equipo con ese rol) lee las estadísticas de partido de
 * ese equipo; su bienestar y su salud, no. Los eventos ya los leía por `wasInTeam` (ADR-0036).
 */
let env: RulesTestEnvironment;

const T_OLD = 't-2425';
const EQ_OLD = 'eq-old';
const EQ_OLD2 = 'eq-old2';

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedScenario(env);
  const a = seededAudit();
  const equipo = (nombre: string, extra: Record<string, unknown>) => ({
    temporada_uid: T_OLD,
    categoria_uid: 'cat-ale',
    nombre,
    entrenadores_uids: [],
    ayudantes_uids: [],
    jugadores_uids: [],
    es_activo: true,
    ...extra,
    ...a,
  });
  const partido = (equipoUid: string) => ({
    ...partidoData(equipoUid, {
      temporada_uid: T_OLD,
      fecha_inicio: ts('2025-03-08T10:00:00Z'),
      estado: 'finalizado',
      parte_actual: 2,
      acta_cerrada: true,
      acta_cerrada_en: ts('2025-03-08T12:00:00Z'),
      acta_cerrada_por: P.coach2,
    }),
    ...a,
  });
  const stats = (equipoUid: string, jugador: string) => ({
    equipo_uid: equipoUid,
    jugador_uid: jugador,
    convocado: true,
    titular: true,
    minutos: 50,
    goles: 1,
    goles_propia: 0,
    asistencias: 0,
    amarillas: 0,
    rojas: 0,
    ...a,
  });
  await seed(env, {
    [path(`temporadas/${T_OLD}`)]: {
      nombre: '2024/25',
      slug: '2024-25',
      fecha_inicio: ts('2024-08-01T00:00:00Z'),
      fecha_fin: ts('2025-06-30T00:00:00Z'),
      estado: 'cerrada',
      es_activa: false,
      ...a,
    },
    // coach2 era su entrenador y asist, su ayudante; jug y bloq jugaban en él.
    [path(`equipos/${EQ_OLD}`)]: equipo('Benjamín A', {
      entrenadores_uids: [P.coach2],
      ayudantes_uids: [P.asist],
      jugadores_uids: [P.jug, P.bloq],
    }),
    // coach2 figura como ayudante, pero su rol en el club es solo el de entrenador.
    [path(`equipos/${EQ_OLD2}`)]: equipo('Benjamín B', {
      ayudantes_uids: [P.coach2],
      jugadores_uids: [P.jug2],
    }),
    [path('partidos/par-old')]: partido(EQ_OLD),
    [path(`partidos/par-old/estadisticas_jugador/${P.jug}`)]: stats(EQ_OLD, P.jug),
    [path(`partidos/par-old/estadisticas_jugador/${P.bloq}`)]: stats(EQ_OLD, P.bloq),
    [path('partidos/par-old2')]: partido(EQ_OLD2),
    [path(`partidos/par-old2/estadisticas_jugador/${P.jug2}`)]: stats(EQ_OLD2, P.jug2),
    [path('bienestar/ent-old_p-jug_pre')]: {
      ...bienestarPreData(P.jug, EQ_OLD, 'ent-old'),
      ...a,
    },
    [path('salud/les-old')]: { ...saludData(P.jug, EQ_OLD, { tipo: 'lesion' }), ...a },
  });
});
afterAll(async () => {
  await env.cleanup();
});

const lista = (uid: string, partido: string) =>
  getDocs(collection(dbAs(env, uid), path(`partidos/${partido}/estadisticas_jugador`)));
const una = (uid: string, partido: string, jugador: string) =>
  getDoc(doc(dbAs(env, uid), path(`partidos/${partido}/estadisticas_jugador/${jugador}`)));

describe('estadísticas de partido de otra temporada', () => {
  it('las lee su entrenador o su ayudante de entonces (con ese rol)', async () => {
    await assertSucceeds(lista(U.coach2, 'par-old'));
    await assertSucceeds(una(U.coach2, 'par-old', P.jug));
    await assertSucceeds(lista(U.asist, 'par-old'));
    // Como antes: el coordinador y el propio jugador (y su familia).
    await assertSucceeds(lista(U.coord, 'par-old'));
    await assertSucceeds(una(U.jug, 'par-old', P.jug));
    await assertSucceeds(una(U.fam, 'par-old', P.jug));
  });

  it('no las lee quien no estaba en su cuerpo técnico, ni con otro rol que el de entonces', async () => {
    // El entrenador del equipo actual de jug no llevaba aquel equipo.
    await assertFails(lista(U.coach, 'par-old'));
    await assertFails(una(U.coach, 'par-old', P.jug));
    // coach2 figura como ayudante de EQ_OLD2, pero no tiene el rol de ayudante.
    await assertFails(lista(U.coach2, 'par-old2'));
    // Un jugador solo lee las suyas; un bloqueado, ninguna.
    await assertFails(lista(U.jug, 'par-old'));
    await assertFails(una(U.jug, 'par-old', P.bloq));
    await assertFails(una(U.bloq, 'par-old', P.bloq));
    await assertFails(lista(U.fam2, 'par-old'));
    await assertFails(lista(U.coordB, 'par-old'));
  });

  it('el bienestar y la salud del equipo de entonces siguen siendo solo de su staff actual', async () => {
    const consulta = (uid: string, coleccion: string) =>
      getDocs(
        query(
          collection(dbAs(env, uid), path(coleccion)),
          where('equipo_uid', '==', EQ_OLD),
          where('jugador_uid', '==', P.jug),
          where('eliminado_en', '==', null),
        ),
      );
    for (const coleccion of ['bienestar', 'salud']) {
      await assertFails(consulta(U.coach2, coleccion));
      await assertFails(consulta(U.asist, coleccion));
      await assertSucceeds(consulta(U.coord, coleccion));
      await assertSucceeds(consulta(U.jug, coleccion));
      await assertSucceeds(consulta(U.fam, coleccion));
    }
  });
});
