import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc,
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

import {
  asistenciaData,
  EQ1,
  EQ2,
  entrenamientoData,
  P,
  partidoData,
  path,
  seedScenario,
  U,
} from './fixtures';
import { auditCreate, auditUpdate, createRulesTestEnv, dbAs, seed, seededAudit } from './helpers';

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

describe('entrenamientos', () => {
  it('lo leen coordinador, staff, jugadores y familias de su equipo', async () => {
    for (const uid of [U.coord, U.coach, U.asist, U.jug, U.fam]) {
      await assertSucceeds(getDoc(doc(dbAs(env, uid), path('entrenamientos/ent-1'))));
    }
  });

  it('no lo leen staff, jugadores ni familias de otro equipo', async () => {
    for (const uid of [U.coach2, U.jug2, U.fam2]) {
      await assertFails(getDoc(doc(dbAs(env, uid), path('entrenamientos/ent-1'))));
    }
  });

  it('cada rol lista solo los de sus equipos', async () => {
    const q = (uid: string, equipo: string) =>
      getDocs(
        query(
          collection(dbAs(env, uid), path('entrenamientos')),
          where('equipo_uid', '==', equipo),
        ),
      );
    await assertSucceeds(q(U.fam, EQ1));
    await assertSucceeds(q(U.jug, EQ1));
    await assertFails(q(U.fam, EQ2));
    await assertFails(getDocs(collection(dbAs(env, U.jug), path('entrenamientos'))));
    await assertSucceeds(getDocs(collection(dbAs(env, U.coord), path('entrenamientos'))));
  });

  it('CRUD del coordinador y del entrenador de su equipo', async () => {
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.coach), path('entrenamientos/ent-n')), {
        ...entrenamientoData(EQ1),
        ...auditCreate(U.coach),
      }),
    );
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.coord), path('entrenamientos/ent-m')), {
        ...entrenamientoData(EQ2),
        ...auditCreate(U.coord),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.coach), path('entrenamientos/ent-1')), {
        lugar: 'Campo 3',
        ...auditUpdate(U.coach),
      }),
    );
  });

  it('un entrenador no crea ni edita eventos de equipos ajenos', async () => {
    await assertFails(
      setDoc(doc(dbAs(env, U.coach), path('entrenamientos/ent-x')), {
        ...entrenamientoData(EQ2),
        ...auditCreate(U.coach),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach), path('entrenamientos/ent-2')), {
        lugar: 'X',
        ...auditUpdate(U.coach),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach), path('entrenamientos/ent-1')), {
        equipo_uid: EQ2,
        ...auditUpdate(U.coach),
      }),
    );
  });

  it('el ayudante solo cambia el estado y el registro de asistencia', async () => {
    const db = dbAs(env, U.asist);
    await assertSucceeds(
      updateDoc(doc(db, path('entrenamientos/ent-1')), {
        estado: 'cancelado',
        motivo_cancelacion: 'Lluvia',
        ...auditUpdate(U.asist),
      }),
    );
    await assertFails(
      updateDoc(doc(db, path('entrenamientos/ent-1')), { lugar: 'X', ...auditUpdate(U.asist) }),
    );
    await assertFails(
      setDoc(doc(db, path('entrenamientos/ent-a')), {
        ...entrenamientoData(EQ1),
        ...auditCreate(U.asist),
      }),
    );
  });

  it('jugador y familiar no escriben eventos', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.jug), path('entrenamientos/ent-1')), {
        estado: 'cancelado',
        ...auditUpdate(U.jug),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.fam), path('entrenamientos/ent-f')), {
        ...entrenamientoData(EQ1),
        ...auditCreate(U.fam),
      }),
    );
  });
});

describe('asistencia (pase de lista)', () => {
  const asis = (evento: string, jugador: string) => path(`${evento}/asistencia/${jugador}`);

  it('staff del equipo y coordinador pasan lista', async () => {
    await assertSucceeds(
      setDoc(
        doc(dbAs(env, U.asist), asis('entrenamientos/ent-1', P.bloq)),
        asistenciaData(EQ1, P.asist, U.asist),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(dbAs(env, U.coord), asis('entrenamientos/ent-1', 'p-x')),
        asistenciaData(EQ1, P.coord, U.coord),
      ),
    );
  });

  it('jugadores, familias y staff ajeno no pasan lista', async () => {
    await assertFails(
      setDoc(
        doc(dbAs(env, U.jug), asis('entrenamientos/ent-1', P.jug)),
        asistenciaData(EQ1, P.jug, U.jug),
      ),
    );
    await assertFails(
      setDoc(
        doc(dbAs(env, U.fam), asis('entrenamientos/ent-1', P.jug)),
        asistenciaData(EQ1, P.fam, U.fam),
      ),
    );
    await assertFails(
      setDoc(
        doc(dbAs(env, U.coach2), asis('entrenamientos/ent-1', P.jug)),
        asistenciaData(EQ1, P.coach2, U.coach2),
      ),
    );
  });

  it('el equipo desnormalizado y el autor deben ser correctos', async () => {
    await assertFails(
      setDoc(
        doc(dbAs(env, U.coach), asis('entrenamientos/ent-1', P.bloq)),
        asistenciaData(EQ2, P.coach, U.coach),
      ),
    );
    await assertFails(
      setDoc(
        doc(dbAs(env, U.coach), asis('entrenamientos/ent-1', P.bloq)),
        asistenciaData(EQ1, P.coord, U.coach),
      ),
    );
  });

  it('el jugador lee la suya y su familia también; nadie más de fuera', async () => {
    await assertSucceeds(getDoc(doc(dbAs(env, U.jug), asis('entrenamientos/ent-1', P.jug))));
    await assertSucceeds(getDoc(doc(dbAs(env, U.fam), asis('entrenamientos/ent-1', P.jug))));
    await assertFails(getDoc(doc(dbAs(env, U.jug2), asis('entrenamientos/ent-1', P.jug))));
    await assertFails(getDoc(doc(dbAs(env, U.fam2), asis('entrenamientos/ent-1', P.jug))));
  });

  it('un batch de 25 jugadores no supera el límite de get() de las reglas', async () => {
    const db = dbAs(env, U.coach);
    const batch = writeBatch(db);
    for (let i = 0; i < 25; i++) {
      batch.set(
        doc(db, asis('entrenamientos/ent-1', `p-lote-${i}`)),
        asistenciaData(EQ1, P.coach, U.coach),
      );
    }
    batch.update(doc(db, path('entrenamientos/ent-1')), {
      asistencia_registrada_en: serverTimestamp(),
      asistencia_registrada_por: P.coach,
      ...auditUpdate(U.coach),
    });
    await assertSucceeds(batch.commit());
  });
});

describe('partidos: alineación, arranque y acta', () => {
  const alineacion = [
    {
      jugador_uid: P.jug,
      numero_camiseta: 9,
      posicion: 'delantero_centro',
      es_titular: true,
      orden: 1,
    },
  ];

  it('el entrenador edita la alineación con el partido programado', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.coach), path('partidos/par-1')), {
        alineacion,
        ...auditUpdate(U.coach),
      }),
    );
  });

  it('nadie edita la alineación con el partido en curso', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach), path('partidos/par-vivo')), {
        alineacion,
        ...auditUpdate(U.coach),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.coord), path('partidos/par-vivo')), {
        alineacion,
        ...auditUpdate(U.coord),
      }),
    );
  });

  it('el ayudante cambia el estado del partido pero no la alineación', async () => {
    const db = dbAs(env, U.asist);
    await assertSucceeds(
      updateDoc(doc(db, path('partidos/par-vivo')), {
        estado: 'descanso',
        ...auditUpdate(U.asist),
      }),
    );
    await assertFails(
      updateDoc(doc(db, path('partidos/par-1')), { alineacion, ...auditUpdate(U.asist) }),
    );
    await assertFails(
      updateDoc(doc(db, path('partidos/par-1')), { rival: 'Otro', ...auditUpdate(U.asist) }),
    );
  });

  it('el partido no se inicia sin la asistencia validada', async () => {
    const db = dbAs(env, U.coach);
    await assertFails(
      updateDoc(doc(db, path('partidos/par-1')), {
        estado: 'en_curso',
        parte_actual: 1,
        ...auditUpdate(U.coach),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(db, path('partidos/par-1')), {
        estado: 'en_curso',
        parte_actual: 1,
        asistencia_validada: true,
        ...auditUpdate(U.coach),
      }),
    );
  });

  it('el entrenador de otro equipo no toca el partido', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach2), path('partidos/par-1')), {
        rival: 'X',
        ...auditUpdate(U.coach2),
      }),
    );
  });

  it('jugador y familiar leen el partido de su equipo pero no lo modifican', async () => {
    for (const uid of [U.jug, U.fam]) {
      await assertSucceeds(getDoc(doc(dbAs(env, uid), path('partidos/par-1'))));
      await assertFails(
        updateDoc(doc(dbAs(env, uid), path('partidos/par-1')), { rival: 'X', ...auditUpdate(uid) }),
      );
    }
    await assertFails(getDoc(doc(dbAs(env, U.jug2), path('partidos/par-1'))));
  });

  it('cierre de acta: batch de partido + estadísticas + sanción + auditoría', async () => {
    const db = dbAs(env, U.asist);
    const batch = writeBatch(db);
    batch.update(doc(db, path('partidos/par-vivo')), {
      estado: 'finalizado',
      acta_cerrada: true,
      acta_cerrada_en: serverTimestamp(),
      acta_cerrada_por: P.asist,
      ...auditUpdate(U.asist),
    });
    batch.set(doc(db, path(`partidos/par-vivo/estadisticas_jugador/${P.jug}`)), {
      equipo_uid: EQ1,
      jugador_uid: P.jug,
      convocado: true,
      titular: true,
      minutos: 50,
      goles: 0,
      goles_propia: 0,
      asistencias: 0,
      amarillas: 1,
      rojas: 0,
      ...auditCreate(U.asist),
    });
    batch.set(doc(db, path('sanciones/san-n')), {
      jugador_uid: P.jug,
      equipo_uid: EQ1,
      motivo: 'acumulacion_amarillas',
      partidos_restantes: 1,
      origen_partido_uid: 'par-vivo',
      ...auditCreate(U.asist),
    });
    batch.set(doc(db, path('auditoria/a-acta')), {
      actor_uid: U.asist,
      accion: 'cierre_acta',
      entidad: 'partido',
      entidad_uid: 'par-vivo',
      timestamp: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });

  it('el acta no se cierra sin estado finalizado ni a nombre de otro', async () => {
    const db = dbAs(env, U.coach);
    await assertFails(
      updateDoc(doc(db, path('partidos/par-vivo')), {
        acta_cerrada: true,
        acta_cerrada_en: serverTimestamp(),
        acta_cerrada_por: P.coach,
        ...auditUpdate(U.coach),
      }),
    );
    await assertFails(
      updateDoc(doc(db, path('partidos/par-vivo')), {
        estado: 'finalizado',
        acta_cerrada: true,
        acta_cerrada_en: serverTimestamp(),
        acta_cerrada_por: P.asist,
        ...auditUpdate(U.coach),
      }),
    );
  });

  it('con el acta cerrada el partido es inmutable, también para el coordinador', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach), path('partidos/par-cerrado')), {
        rival: 'X',
        ...auditUpdate(U.coach),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.coord), path('partidos/par-cerrado')), {
        acta_cerrada: false,
        ...auditUpdate(U.coord),
      }),
    );
  });

  it('las estadísticas solo se escriben al cerrar el acta y después son inmutables', async () => {
    const stats = {
      equipo_uid: EQ1,
      jugador_uid: P.jug,
      convocado: true,
      titular: false,
      minutos: 10,
      goles: 0,
      goles_propia: 0,
      asistencias: 0,
      amarillas: 0,
      rojas: 0,
    };
    await assertFails(
      setDoc(doc(dbAs(env, U.coach), path(`partidos/par-1/estadisticas_jugador/${P.jug}`)), {
        ...stats,
        ...auditCreate(U.coach),
      }),
    );
    await assertFails(
      updateDoc(
        doc(dbAs(env, U.coord), path(`partidos/par-cerrado/estadisticas_jugador/${P.jug}`)),
        { goles: 3, ...auditUpdate(U.coord) },
      ),
    );
  });

  it('estadísticas: las del jugador las ven él, su familia y el staff; otros no', async () => {
    const ref = (uid: string) =>
      doc(dbAs(env, uid), path(`partidos/par-cerrado/estadisticas_jugador/${P.jug}`));
    for (const uid of [U.coord, U.coach, U.asist, U.jug, U.fam])
      await assertSucceeds(getDoc(ref(uid)));
    for (const uid of [U.jug2, U.fam2, U.coach2]) await assertFails(getDoc(ref(uid)));
  });
});

describe('incidencias del partido', () => {
  const incidencia = (registradoPor: string, uid: string) => ({
    equipo_uid: EQ1,
    tipo: 'gol',
    equipo: 'propio',
    parte: 1,
    minuto: 12,
    minuto_anadido: 0,
    jugador_uid: P.jug,
    anulada: false,
    registrado_por: registradoPor,
    registrado_en: serverTimestamp(),
    ...auditCreate(uid),
  });

  it('entrenador y ayudante registran incidencias con el acta abierta', async () => {
    await assertSucceeds(
      addDoc(
        collection(dbAs(env, U.asist), path('partidos/par-vivo/incidencias')),
        incidencia(P.asist, U.asist),
      ),
    );
    await assertSucceeds(
      addDoc(
        collection(dbAs(env, U.coach), path('partidos/par-vivo/incidencias')),
        incidencia(P.coach, U.coach),
      ),
    );
  });

  it('jugadores, familias y staff ajeno no registran incidencias', async () => {
    await assertFails(
      addDoc(
        collection(dbAs(env, U.jug), path('partidos/par-vivo/incidencias')),
        incidencia(P.jug, U.jug),
      ),
    );
    await assertFails(
      addDoc(
        collection(dbAs(env, U.fam), path('partidos/par-vivo/incidencias')),
        incidencia(P.fam, U.fam),
      ),
    );
    await assertFails(
      addDoc(
        collection(dbAs(env, U.coach2), path('partidos/par-vivo/incidencias')),
        incidencia(P.coach2, U.coach2),
      ),
    );
  });

  it('no se crean incidencias con el partido finalizado o el acta cerrada', async () => {
    await assertFails(
      addDoc(
        collection(dbAs(env, U.coach), path('partidos/par-cerrado/incidencias')),
        incidencia(P.coach, U.coach),
      ),
    );
    await seed(env, {
      [path('partidos/par-fin')]: {
        ...partidoData(EQ1, { estado: 'finalizado', asistencia_validada: true }),
        ...seededAudit(),
      },
    });
    await assertFails(
      addDoc(
        collection(dbAs(env, U.coach), path('partidos/par-fin/incidencias')),
        incidencia(P.coach, U.coach),
      ),
    );
  });

  it('con el acta abierta el staff anula o corrige el minuto', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.asist), path('partidos/par-vivo/incidencias/inc-v')), {
        anulada: true,
        ...auditUpdate(U.asist),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.asist), path('partidos/par-vivo/incidencias/inc-v')), {
        jugador_uid: P.bloq,
        ...auditUpdate(U.asist),
      }),
    );
  });

  it('con el acta cerrada solo el coordinador marca `anulada`', async () => {
    const ref = (uid: string) =>
      doc(dbAs(env, uid), path('partidos/par-cerrado/incidencias/inc-1'));
    await assertSucceeds(updateDoc(ref(U.coord), { anulada: true, ...auditUpdate(U.coord) }));
    await assertFails(updateDoc(ref(U.coord), { minuto: 30, ...auditUpdate(U.coord) }));
    await assertFails(updateDoc(ref(U.coach), { anulada: true, ...auditUpdate(U.coach) }));
  });

  it('el timeline lo siguen jugadores y familias del equipo', async () => {
    await assertSucceeds(
      getDocs(
        query(
          collection(dbAs(env, U.fam), path('partidos/par-cerrado/incidencias')),
          where('equipo_uid', '==', EQ1),
        ),
      ),
    );
    await assertFails(
      getDoc(doc(dbAs(env, U.jug2), path('partidos/par-cerrado/incidencias/inc-1'))),
    );
  });
});

describe('partidos: creación', () => {
  it('entrenador del equipo o coordinador, siempre en `programado`', async () => {
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.coach), path('partidos/par-n')), {
        ...partidoData(EQ1),
        ...auditCreate(U.coach),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.coach), path('partidos/par-m')), {
        ...partidoData(EQ1, { estado: 'en_curso' }),
        ...auditCreate(U.coach),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.asist), path('partidos/par-a')), {
        ...partidoData(EQ1),
        ...auditCreate(U.asist),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.coach), path('partidos/par-b')), {
        ...partidoData(EQ2),
        ...auditCreate(U.coach),
      }),
    );
  });
});
