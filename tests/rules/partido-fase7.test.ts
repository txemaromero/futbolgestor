import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { EQ1, P, partidoData, path, seedScenario, U } from './fixtures';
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
 * Fase 7: partido en vivo (§8.7). Las escrituras exactas de `partido.service` y de
 * `reloj.service`, la máquina de estados en las reglas (ADR-0049), la configuración solo en
 * `programado` y las correcciones con el partido finalizado y el acta abierta.
 */
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedScenario(env);
  await seed(env, {
    [path('partidos/par-listo')]: {
      ...partidoData(EQ1, { asistencia_validada: true }),
      ...seededAudit(),
    },
    [path('partidos/par-fin')]: {
      ...partidoData(EQ1, { estado: 'finalizado', parte_actual: 2, asistencia_validada: true }),
      ...seededAudit(),
    },
    [path('partidos/par-fin/incidencias/inc-f')]: {
      equipo_uid: EQ1,
      tipo: 'gol',
      equipo: 'propio',
      parte: 2,
      minuto: 70,
      minuto_anadido: 0,
      jugador_uid: P.jug,
      anulada: false,
      registrado_por: P.coach,
      registrado_en: ts('2026-01-01T11:00:00Z'),
      ...seededAudit(),
    },
    [`users/${U.jug}`]: { email: 'jug@test.com', nombre: 'Jugador' },
  });
});
afterAll(async () => {
  await env.cleanup();
});

const incidenciaAuto = (
  uid: string,
  persona: string,
  tipo: string,
  parte: number,
  minuto: number,
) => ({
  equipo_uid: EQ1,
  tipo,
  equipo: 'propio',
  parte,
  minuto,
  minuto_anadido: 0,
  anulada: false,
  registrado_por: persona,
  registrado_en: serverTimestamp(),
  ...auditCreate(uid),
});

describe('estados del partido (máquina de estados en las reglas)', () => {
  it('iniciar: estado, parte, reloj del servidor e `inicio_parte` en una transacción (ayudante)', async () => {
    const db = dbAs(env, U.asist);
    await assertSucceeds(
      runTransaction(db, async (tx) => {
        const ref = doc(db, path('partidos/par-listo'));
        await tx.get(ref);
        tx.update(ref, {
          estado: 'en_curso',
          parte_actual: 1,
          reloj: {
            parte_iniciada_en: serverTimestamp(),
            pausado_desde: null,
            segundos_pausados: 0,
          },
          ...auditUpdate(U.asist),
        });
        tx.set(
          doc(db, path('partidos/par-listo/incidencias/inicio-parte-1')),
          incidenciaAuto(U.asist, P.asist, 'inicio_parte', 1, 0),
        );
      }),
    );
    // Un segundo «iniciar» desde otro dispositivo no duplica la incidencia determinista.
    await assertFails(
      setDoc(
        doc(dbAs(env, U.coach), path('partidos/par-listo/incidencias/inicio-parte-1')),
        incidenciaAuto(U.coach, P.coach, 'inicio_parte', 1, 0),
      ),
    );
  });

  it('pausa, fin de parte y fin del partido con su incidencia', async () => {
    const db = dbAs(env, U.coach);
    const batch = writeBatch(db);
    batch.update(doc(db, path('partidos/par-vivo')), {
      estado: 'finalizado',
      reloj: {
        parte_iniciada_en: ts('2026-01-01T10:00:00Z'),
        pausado_desde: serverTimestamp(),
        segundos_pausados: 0,
      },
      ...auditUpdate(U.coach),
    });
    batch.set(
      doc(db, path('partidos/par-vivo/incidencias/fin-parte-1')),
      incidenciaAuto(U.coach, P.coach, 'fin_parte', 1, 30),
    );
    await assertSucceeds(batch.commit());
  });

  it('transiciones imposibles: volver atrás, saltarse el partido o reabrir el finalizado', async () => {
    const cambio = (id: string, data: Record<string, unknown>) =>
      updateDoc(doc(dbAs(env, U.coach), path(`partidos/${id}`)), {
        ...data,
        ...auditUpdate(U.coach),
      });
    await assertFails(cambio('par-fin', { estado: 'en_curso' }));
    await assertFails(cambio('par-listo', { estado: 'finalizado' }));
    await assertFails(cambio('par-vivo', { estado: 'programado' }));
    await assertFails(cambio('par-vivo', { estado: 'cancelado' }));
    await assertSucceeds(cambio('par-vivo', { estado: 'entre_partes' }));
    await assertSucceeds(cambio('par-listo', { estado: 'cancelado' }));
  });

  it('la parte no supera las de la configuración', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.asist), path('partidos/par-vivo')), {
        parte_actual: 3,
        ...auditUpdate(U.asist),
      }),
    );
  });
});

describe('preparación: configuración y sistema solo en `programado`', () => {
  const config = { configuracion: { partes: 4, minutos_por_parte: 12 } };

  it('el entrenador configura partes, minutos y sistema antes de empezar', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.coach), path('partidos/par-1')), {
        ...config,
        sistema_juego_uid: 'predef-f11-1-4-4-2',
        ...auditUpdate(U.coach),
      }),
    );
  });

  it('nadie la cambia con el partido en juego; el ayudante, nunca', async () => {
    for (const cambio of [config, { sistema_juego_uid: 'otro' }]) {
      await assertFails(
        updateDoc(doc(dbAs(env, U.coach), path('partidos/par-vivo')), {
          ...cambio,
          ...auditUpdate(U.coach),
        }),
      );
    }
    await assertFails(
      updateDoc(doc(dbAs(env, U.asist), path('partidos/par-1')), {
        ...config,
        ...auditUpdate(U.asist),
      }),
    );
  });
});

describe('incidencias del staff', () => {
  it('registrar: incidencia + marcador derivado en el mismo batch (ayudante)', async () => {
    const db = dbAs(env, U.asist);
    const batch = writeBatch(db);
    batch.set(doc(collection(db, path('partidos/par-vivo/incidencias'))), {
      equipo_uid: EQ1,
      tipo: 'gol',
      equipo: 'propio',
      parte: 1,
      minuto: 14,
      minuto_anadido: 0,
      jugador_uid: P.jug,
      asistencia_uid: P.jug2,
      anulada: false,
      registrado_por: P.asist,
      registrado_en: serverTimestamp(),
      ...auditCreate(U.asist),
    });
    batch.update(doc(db, path('partidos/par-vivo')), {
      marcador: { propio: 1, rival: 0 },
      ...auditUpdate(U.asist),
    });
    await assertSucceeds(batch.commit());
  });

  it('finalizado con el acta abierta: el staff aún anula; crear, no', async () => {
    const db = dbAs(env, U.asist);
    const batch = writeBatch(db);
    batch.update(doc(db, path('partidos/par-fin/incidencias/inc-f')), {
      anulada: true,
      ...auditUpdate(U.asist),
    });
    batch.update(doc(db, path('partidos/par-fin')), {
      marcador: { propio: 0, rival: 0 },
      ...auditUpdate(U.asist),
    });
    await assertSucceeds(batch.commit());
    await assertFails(
      setDoc(
        doc(dbAs(env, U.coach), path('partidos/par-fin/incidencias/nueva')),
        incidenciaAuto(U.coach, P.coach, 'gol', 2, 71),
      ),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.jug), path('partidos/par-fin/incidencias/inc-f')), {
        anulada: true,
        ...auditUpdate(U.jug),
      }),
    );
  });
});

describe('corregir el minuto de una incidencia (BL-17, ADR-0077)', () => {
  const incF = (uid: string) => doc(dbAs(env, uid), path('partidos/par-fin/incidencias/inc-f'));

  it('con el acta abierta, el entrenador y el ayudante cambian el minuto y el añadido', async () => {
    await assertSucceeds(
      updateDoc(incF(U.coach), { minuto: 50, minuto_anadido: 2, ...auditUpdate(U.coach) }),
    );
    await assertSucceeds(updateDoc(incF(U.asist), { minuto: 48, ...auditUpdate(U.asist) }));
  });

  it('no cambia la parte ni nada más; ni otro equipo ni el jugador', async () => {
    await assertFails(updateDoc(incF(U.coach), { parte: 1, minuto: 20, ...auditUpdate(U.coach) }));
    await assertFails(
      updateDoc(incF(U.coach), { minuto: 50, tipo: 'amarilla', ...auditUpdate(U.coach) }),
    );
    await assertFails(
      updateDoc(incF(U.coach), { minuto: 50, jugador_uid: P.jug2, ...auditUpdate(U.coach) }),
    );
    await assertFails(updateDoc(incF(U.coach2), { minuto: 50, ...auditUpdate(U.coach2) }));
    await assertFails(updateDoc(incF(U.jug), { minuto: 50, ...auditUpdate(U.jug) }));
  });

  it('con el acta cerrada, nadie cambia el minuto (el coordinador solo anula)', async () => {
    await seed(env, {
      [path('partidos/par-fin')]: {
        ...partidoData(EQ1, {
          estado: 'finalizado',
          parte_actual: 2,
          asistencia_validada: true,
          acta_cerrada: true,
        }),
        ...seededAudit(),
      },
    });
    await assertFails(updateDoc(incF(U.coach), { minuto: 50, ...auditUpdate(U.coach) }));
    await assertFails(updateDoc(incF(U.coord), { minuto: 50, ...auditUpdate(U.coord) }));
    await assertSucceeds(updateDoc(incF(U.coord), { anulada: true, ...auditUpdate(U.coord) }));
  });
});

describe('cierre del acta con toda la plantilla', () => {
  it('partido + 18 estadísticas + sanciones (nueva y descuento) + auditoría en un batch', async () => {
    await seed(env, {
      [path('sanciones/san-vieja')]: {
        jugador_uid: P.jug2,
        equipo_uid: EQ1,
        motivo: 'roja',
        partidos_restantes: 2,
        origen_partido_uid: 'par-anterior',
        ...seededAudit(),
      },
    });
    const db = dbAs(env, U.coach);
    const batch = writeBatch(db);
    batch.update(doc(db, path('partidos/par-fin')), {
      estado: 'finalizado',
      marcador: { propio: 1, rival: 0 },
      acta_cerrada: true,
      acta_cerrada_en: serverTimestamp(),
      acta_cerrada_por: P.coach,
      ...auditUpdate(U.coach),
    });
    for (let i = 0; i < 18; i++) {
      const jugador = i === 0 ? P.jug : `p-plantilla-${i}`;
      batch.set(doc(db, path(`partidos/par-fin/estadisticas_jugador/${jugador}`)), {
        jugador_uid: jugador,
        convocado: true,
        titular: i < 11,
        minutos: i < 11 ? 60 : 0,
        goles: i === 0 ? 1 : 0,
        goles_propia: 0,
        asistencias: 0,
        amarillas: i === 1 ? 2 : 0,
        rojas: i === 1 ? 1 : 0,
        equipo_uid: EQ1,
        ...auditCreate(U.coach),
      });
    }
    batch.set(doc(db, path('sanciones/par-fin_p-plantilla-1_roja')), {
      jugador_uid: 'p-plantilla-1',
      motivo: 'roja',
      partidos_restantes: 1,
      equipo_uid: EQ1,
      origen_partido_uid: 'par-fin',
      ...auditCreate(U.coach),
    });
    batch.update(doc(db, path('sanciones/san-vieja')), {
      partidos_restantes: 1,
      ...auditUpdate(U.coach),
    });
    batch.set(doc(collection(db, path('auditoria'))), {
      actor_uid: U.coach,
      accion: 'cierre_acta',
      entidad: 'partido',
      entidad_uid: 'par-fin',
      resumen: 'Rival: 1-0',
      timestamp: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });
});

describe('desfase del reloj (reloj.service)', () => {
  it('cada usuario marca la hora del servidor en su propio documento; no en el de otro', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.jug), `users/${U.jug}`), { actualizado_en: serverTimestamp() }),
    );
    await assertSucceeds(getDoc(doc(dbAs(env, U.jug), `users/${U.jug}`)));
    await assertFails(
      updateDoc(doc(dbAs(env, U.jug2), `users/${U.jug}`), { actualizado_en: serverTimestamp() }),
    );
  });
});
