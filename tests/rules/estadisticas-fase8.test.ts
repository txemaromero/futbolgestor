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
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import {
  bienestarPreData,
  EQ1,
  EQ2,
  P,
  partidoData,
  path,
  saludData,
  seedScenario,
  U,
} from './fixtures';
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
 * Fase 8: estadísticas (§8.8, ADR-0055). El pase de lista guarda en el evento el estado de cada
 * jugador (`asistencia_resumen`, sin motivos) y las lecturas de las pantallas de estadísticas:
 * eventos del equipo, estadísticas de partido propias, bienestar y salud por equipo y jugador.
 */
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedScenario(env);
  const stats = (jugador: string, minutos: number) => ({
    equipo_uid: EQ1,
    jugador_uid: jugador,
    convocado: true,
    titular: true,
    minutos,
    goles: 1,
    goles_propia: 0,
    asistencias: 0,
    amarillas: 0,
    rojas: 0,
    ...seededAudit(),
  });
  await seed(env, {
    [path('partidos/par-cerrado/estadisticas_jugador/p-jug')]: stats(P.jug, 50),
    [path('partidos/par-cerrado/estadisticas_jugador/p-bloq')]: stats(P.bloq, 30),
    [path('bienestar/ent-1_p-jug_pre')]: { ...bienestarPreData(P.jug, EQ1), ...seededAudit() },
    [path('bienestar/ent-2_p-jug2_pre')]: {
      ...bienestarPreData(P.jug2, EQ2, 'ent-2'),
      ...seededAudit(),
    },
    [path('salud/les-1')]: { ...saludData(P.jug, EQ1, { tipo: 'lesion' }), ...seededAudit() },
  });
});
afterAll(async () => {
  await env.cleanup();
});

const resumen = { [P.jug]: 'presente', [P.bloq]: 'ausente' };

describe('resumen del pase de lista en el evento', () => {
  it('el ayudante pasa lista y guarda el resumen en la misma transacción', async () => {
    const db = dbAs(env, U.asist);
    await assertSucceeds(
      runTransaction(db, async (tx) => {
        const ref = doc(db, path('entrenamientos/ent-1'));
        await tx.get(ref);
        tx.update(ref, {
          asistencia_registrada_en: serverTimestamp(),
          asistencia_registrada_por: P.asist,
          asistencia_resumen: resumen,
          ...auditUpdate(U.asist),
        });
        tx.set(doc(db, path(`entrenamientos/ent-1/asistencia/${P.bloq}`)), {
          equipo_uid: EQ1,
          estado: 'ausente',
          motivo: 'lesion',
          registrado_por: P.asist,
          registrado_en: serverTimestamp(),
          ...auditCreate(U.asist),
        });
      }),
    );
  });

  it('partido: el staff valida la asistencia con su resumen', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.asist), path('partidos/par-1')), {
        asistencia_validada: true,
        asistencia_resumen: resumen,
        ...auditUpdate(U.asist),
      }),
    );
  });

  it('el resumen solo admite estados (ni motivos ni valores inventados) y lo escribe el staff', async () => {
    const cambio = (uid: string, ruta: string, valor: unknown) =>
      updateDoc(doc(dbAs(env, uid), path(ruta)), {
        asistencia_resumen: valor,
        ...auditUpdate(uid),
      });
    await assertFails(cambio(U.coach, 'entrenamientos/ent-1', { [P.jug]: 'tarde' }));
    await assertFails(
      cambio(U.coach, 'entrenamientos/ent-1', { [P.jug]: { estado: 'ausente', motivo: 'lesion' } }),
    );
    await assertFails(cambio(U.coach, 'entrenamientos/ent-1', ['presente']));
    await assertFails(cambio(U.jug, 'entrenamientos/ent-1', resumen));
    await assertFails(cambio(U.coach2, 'partidos/par-1', resumen));
  });
});

describe('lecturas de las estadísticas', () => {
  const eventosEquipo = (uid: string, equipo: string) =>
    getDocs(
      query(
        collection(dbAs(env, uid), path('entrenamientos')),
        where('equipo_uid', '==', equipo),
        where('eliminado_en', '==', null),
        where('fecha_inicio', '>=', ts('2026-01-01T00:00:00Z')),
      ),
    );

  it('jugador y familiar leen los eventos (con su resumen) de su equipo; el de otro, no', async () => {
    await assertSucceeds(eventosEquipo(U.jug, EQ1));
    await assertSucceeds(eventosEquipo(U.fam, EQ1));
    await assertFails(eventosEquipo(U.jug2, EQ1));
    await assertFails(eventosEquipo(U.fam2, EQ1));
  });

  it('estadísticas de partido: las propias o las del tutelado; las de un compañero, no', async () => {
    const stats = (uid: string, jugador: string) =>
      getDoc(doc(dbAs(env, uid), path(`partidos/par-cerrado/estadisticas_jugador/${jugador}`)));
    await assertSucceeds(stats(U.jug, P.jug));
    await assertSucceeds(stats(U.fam, P.jug));
    await assertFails(stats(U.jug, P.bloq));
    await assertFails(stats(U.fam2, P.jug));
    // El staff y el coordinador listan las del partido (TA y TR del equipo).
    const lista = (uid: string) =>
      getDocs(collection(dbAs(env, uid), path('partidos/par-cerrado/estadisticas_jugador')));
    await assertSucceeds(lista(U.asist));
    await assertSucceeds(lista(U.coord));
    await assertFails(lista(U.coach2));
    await assertFails(lista(U.jug));
  });

  it('bienestar y salud por equipo y jugador: el staff, el jugador y su familia', async () => {
    const consulta = (uid: string, coleccion: string, equipo: string, jugador: string) =>
      getDocs(
        query(
          collection(dbAs(env, uid), path(coleccion)),
          where('equipo_uid', '==', equipo),
          where('jugador_uid', '==', jugador),
          where('eliminado_en', '==', null),
        ),
      );
    for (const coleccion of ['bienestar', 'salud']) {
      await assertSucceeds(consulta(U.coach, coleccion, EQ1, P.jug));
      await assertSucceeds(consulta(U.asist, coleccion, EQ1, P.jug));
      await assertSucceeds(consulta(U.jug, coleccion, EQ1, P.jug));
      await assertSucceeds(consulta(U.fam, coleccion, EQ1, P.jug));
      await assertSucceeds(consulta(U.coord, coleccion, EQ1, P.jug));
      // Otro equipo, un compañero o un familiar ajeno: no.
      await assertFails(consulta(U.coach2, coleccion, EQ1, P.jug));
      await assertFails(consulta(U.jug, coleccion, EQ1, P.bloq));
      await assertFails(consulta(U.fam2, coleccion, EQ1, P.jug));
    }
  });

  it('el bienestar del equipo con rango de fechas (estadísticas de equipo): solo su staff', async () => {
    const equipo = (uid: string) =>
      getDocs(
        query(
          collection(dbAs(env, uid), path('bienestar')),
          where('equipo_uid', '==', EQ1),
          where('eliminado_en', '==', null),
          where('fecha', '>=', ts('2026-11-01T00:00:00Z')),
        ),
      );
    await assertSucceeds(equipo(U.coach));
    await assertSucceeds(equipo(U.coord));
    await assertFails(equipo(U.jug));
    await assertFails(equipo(U.coach2));
  });
});

describe('partido con el acta cerrada', () => {
  it('el resumen de asistencia ya no cambia', async () => {
    await seed(env, {
      [path('partidos/par-cerrado-2')]: {
        ...partidoData(EQ1, {
          estado: 'finalizado',
          parte_actual: 2,
          asistencia_validada: true,
          asistencia_resumen: resumen,
          acta_cerrada: true,
          acta_cerrada_en: ts('2026-01-01T12:00:00Z'),
          acta_cerrada_por: P.coach,
        }),
        ...seededAudit(),
      },
    });
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach), path('partidos/par-cerrado-2')), {
        asistencia_resumen: { [P.jug]: 'ausente' },
        ...auditUpdate(U.coach),
      }),
    );
  });
});
