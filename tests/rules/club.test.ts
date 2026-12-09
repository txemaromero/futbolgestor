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
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import {
  C,
  CB,
  club,
  clubData,
  EQ1,
  equipoData,
  miembroData,
  P,
  path,
  personaData,
  seedScenario,
  U,
} from './fixtures';
import { auditCreate, auditSoftDelete, auditUpdate, createRulesTestEnv, dbAs, ts } from './helpers';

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

describe('alta de club (§7.1): batch club + código + persona + miembro', () => {
  function altaBatch(
    uid: string,
    clubId: string,
    opts: { roles?: string[]; codigo?: string } = {},
  ) {
    const db = dbAs(env, uid);
    const codigo = opts.codigo ?? 'NUEVO123';
    const batch = writeBatch(db);
    batch.set(doc(db, `clubs/${clubId}`), {
      ...clubData('Club Nuevo', codigo),
      ...auditCreate(uid),
    });
    batch.set(doc(db, `codigos_invitacion/${codigo}`), {
      club_uid: clubId,
      club_nombre: 'Club Nuevo',
      creado_por: uid,
      creado_en: serverTimestamp(),
    });
    batch.set(doc(db, `clubs/${clubId}/personas/p-nuevo`), {
      ...personaData('Nuevo', { roles: ['coordinador'], user: uid }),
      ...auditCreate(uid),
    });
    batch.set(doc(db, `clubs/${clubId}/miembros/${uid}`), {
      ...miembroData('p-nuevo', { roles: opts.roles ?? ['coordinador'] }),
      ...auditCreate(uid),
    });
    batch.set(doc(db, `clubs/${clubId}/auditoria/a-1`), {
      actor_uid: uid,
      accion: 'alta_club',
      entidad: 'club',
      entidad_uid: clubId,
      timestamp: serverTimestamp(),
    });
    return batch.commit();
  }

  it('un usuario verificado crea su club y queda como coordinador', async () => {
    await assertSucceeds(altaBatch(U.out, 'club-nuevo'));
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.out), 'clubs/club-nuevo'), {
        nombre: 'Renombrado',
        ...auditUpdate(U.out),
      }),
    );
  });

  it('no puede darse roles extra en el alta', async () => {
    await assertFails(altaBatch(U.out, 'club-nuevo', { roles: ['coordinador', 'entrenador'] }));
  });

  it('no puede «darse de alta» como coordinador de un club existente', async () => {
    await assertFails(altaBatch(U.out, C, { codigo: 'OTRO5678' }));
  });

  it('un usuario sin email verificado no crea clubes', async () => {
    const db = env.authenticatedContext('u-noverif', { email_verified: false }).firestore();
    await assertFails(
      setDoc(doc(db, 'clubs/club-x'), {
        ...clubData('X', 'XXXX9999'),
        ...auditCreate('u-noverif'),
      }),
    );
  });

  it('el código de invitación debe existir y tener 8 caracteres', async () => {
    const db = dbAs(env, U.out);
    await assertFails(
      setDoc(doc(db, 'clubs/club-x'), { ...clubData('X', 'XXXX9999'), ...auditCreate(U.out) }),
    );
    await assertFails(
      setDoc(doc(db, 'clubs/club-y'), { ...clubData('Y', 'CORTO'), ...auditCreate(U.out) }),
    );
  });
});

describe('clubs/{c}: un coordinador solo modifica su propio club', () => {
  it('el coordinador edita su club', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.coord), club()), {
        telefono: '600000000',
        ...auditUpdate(U.coord),
      }),
    );
  });

  it('el coordinador de otro club no lo edita', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.coordB), club()), { telefono: '1', ...auditUpdate(U.coordB) }),
    );
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.coordB), club(CB)), { telefono: '1', ...auditUpdate(U.coordB) }),
    );
  });

  it('entrenador, jugador y familiar no editan el club', async () => {
    for (const uid of [U.coach, U.jug, U.fam]) {
      await assertFails(
        updateDoc(doc(dbAs(env, uid), club()), { telefono: '1', ...auditUpdate(uid) }),
      );
    }
  });

  it('la auditoría es obligatoria y no se falsea', async () => {
    const db = dbAs(env, U.coord);
    await assertFails(updateDoc(doc(db, club()), { telefono: '1' }));
    await assertFails(updateDoc(doc(db, club()), { telefono: '1', ...auditUpdate(U.coach) }));
    await assertFails(
      updateDoc(doc(db, club()), { telefono: '1', creado_por: U.coord, ...auditUpdate(U.coord) }),
    );
  });

  it('la configuración se valida', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.coord), club()), {
        configuracion: {
          max_jugadores_equipo: 500,
          amarillas_para_sancion: 5,
          partidos_sancion_roja: 1,
          horas_cierre_convocatoria: 0,
        },
        ...auditUpdate(U.coord),
      }),
    );
  });

  it('nadie borra un club', async () => {
    await assertFails(deleteDoc(doc(dbAs(env, U.coord), club())));
  });
});

describe('estructura (temporadas, categorías, divisiones, equipos, sistemas, recursos)', () => {
  const nuevos: Record<string, Record<string, unknown>> = {
    'temporadas/t-new': {
      nombre: '2026/27',
      slug: '2026-27',
      fecha_inicio: ts('2026-08-01T00:00:00Z'),
      fecha_fin: ts('2027-06-30T00:00:00Z'),
      estado: 'abierta',
      es_activa: false,
    },
    'categorias/cat-new': {
      nombre: 'Infantil',
      edad_min: 12,
      edad_max: 13,
      genero: 'mixto',
      modalidad: 'F11',
      orden: 2,
    },
    'divisiones/div-new': {
      temporada_uid: 't-2526',
      categoria_uid: 'cat-ale',
      nombre: 'Preferente',
      nivel: 1,
      es_activa: true,
    },
    'equipos/eq-new': equipoData('Infantil A'),
    'sistemas_juego/sis-new': {
      nombre: '1-2-3-1',
      modalidad: 'F7',
      num_jugadores: 7,
      posiciones: Array.from({ length: 7 }, (_, i) => ({
        posicion: 'mediocentro',
        x: 0.5,
        y: i / 7,
      })),
      predefinido: true,
    },
    'recursos/rec-new': { tipo: 'campo', nombre: 'Campo 2', es_activo: true },
  };

  for (const [rel, data] of Object.entries(nuevos)) {
    it(`${rel.split('/')[0]}: CRUD del coordinador; el resto solo lee`, async () => {
      await assertSucceeds(
        setDoc(doc(dbAs(env, U.coord), path(rel)), { ...data, ...auditCreate(U.coord) }),
      );
      for (const uid of [U.coach, U.asist, U.jug, U.fam]) {
        await assertSucceeds(getDoc(doc(dbAs(env, uid), path(rel))));
        await assertFails(updateDoc(doc(dbAs(env, uid), path(rel)), { ...auditUpdate(uid) }));
        await assertFails(
          setDoc(doc(dbAs(env, uid), path(`${rel}-2`)), { ...data, ...auditCreate(uid) }),
        );
      }
      await assertSucceeds(updateDoc(doc(dbAs(env, U.coord), path(rel)), auditSoftDelete(U.coord)));
      await assertFails(deleteDoc(doc(dbAs(env, U.coord), path(rel))));
    });
  }

  it('un entrenador no modifica equipos (ni el suyo ni ajenos)', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach), path(`equipos/${EQ1}`)), {
        nombre: 'X',
        ...auditUpdate(U.coach),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach), path('equipos/eq-2')), {
        nombre: 'X',
        ...auditUpdate(U.coach),
      }),
    );
  });

  it('los validadores rechazan datos inválidos', async () => {
    const db = dbAs(env, U.coord);
    await assertFails(
      setDoc(doc(db, path('categorias/c-bad')), {
        ...nuevos['categorias/cat-new'],
        edad_min: 14,
        edad_max: 12,
        ...auditCreate(U.coord),
      }),
    );
    await assertFails(
      setDoc(doc(db, path('categorias/c-bad2')), {
        ...nuevos['categorias/cat-new'],
        modalidad: 'F9',
        ...auditCreate(U.coord),
      }),
    );
    await assertFails(
      setDoc(doc(db, path('equipos/e-bad')), {
        ...equipoData('X'),
        campo_raro: 1,
        ...auditCreate(U.coord),
      }),
    );
    await assertFails(
      setDoc(doc(db, path('sistemas_juego/s-bad')), {
        ...nuevos['sistemas_juego/sis-new'],
        num_jugadores: 11,
        ...auditCreate(U.coord),
      }),
    );
    await assertFails(
      setDoc(doc(db, path('temporadas/t-bad')), {
        ...nuevos['temporadas/t-new'],
        fecha_fin: ts('2026-01-01T00:00:00Z'),
        ...auditCreate(U.coord),
      }),
    );
  });
});

describe('personas: datos básicos (RF-021)', () => {
  it('cualquier miembro activo lee jugadores y staff', async () => {
    for (const uid of [U.coach, U.asist, U.jug, U.jug2, U.fam, U.fam2]) {
      await assertSucceeds(getDoc(doc(dbAs(env, uid), path(`personas/${P.jug}`))));
      await assertSucceeds(getDoc(doc(dbAs(env, uid), path(`personas/${P.coach}`))));
    }
  });

  it('un familiar nunca ve a otras familias', async () => {
    await assertFails(getDoc(doc(dbAs(env, U.fam), path(`personas/${P.fam2}`))));
    await assertFails(getDoc(doc(dbAs(env, U.jug), path(`personas/${P.fam2}`))));
    await assertSucceeds(getDoc(doc(dbAs(env, U.fam), path(`personas/${P.fam}`))));
    await assertSucceeds(getDoc(doc(dbAs(env, U.jug), path(`personas/${P.fam}`))));
    await assertSucceeds(getDoc(doc(dbAs(env, U.coach), path(`personas/${P.fam2}`))));
  });

  it('un jugador lista a los jugadores del club; no lista familiares', async () => {
    const db = dbAs(env, U.jug);
    await assertSucceeds(
      getDocs(query(collection(db, path('personas')), where('roles', 'array-contains', 'jugador'))),
    );
    await assertFails(
      getDocs(
        query(collection(db, path('personas')), where('roles', 'array-contains', 'familiar')),
      ),
    );
    await assertSucceeds(getDocs(collection(dbAs(env, U.coach), path('personas'))));
  });

  it('CRUD del coordinador; el resto no edita', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.coord), path(`personas/${P.jug}`)), {
        numero_camiseta: 9,
        ...auditUpdate(U.coord),
      }),
    );
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.coord), path('personas/p-new')), {
        ...personaData('Nueva', { roles: ['jugador'] }),
        ...auditCreate(U.coord),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach), path(`personas/${P.jug}`)), {
        numero_camiseta: 9,
        ...auditUpdate(U.coach),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.fam), path(`personas/${P.jug}`)), {
        numero_camiseta: 9,
        ...auditUpdate(U.fam),
      }),
    );
  });

  it('la propia persona solo cambia su foto (no sus roles)', async () => {
    const db = dbAs(env, U.jug);
    await assertSucceeds(
      updateDoc(doc(db, path(`personas/${P.jug}`)), {
        foto_url: 'https://x/y.jpg',
        ...auditUpdate(U.jug),
      }),
    );
    await assertFails(
      updateDoc(doc(db, path(`personas/${P.jug}`)), {
        roles: ['coordinador'],
        ...auditUpdate(U.jug),
      }),
    );
  });

  it('al eliminar la cuenta la persona se desvincula y se borra lógicamente', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.jug), path(`personas/${P.jug}`)), {
        user_uid: null,
        ...auditSoftDelete(U.jug),
      }),
    );
  });
});

describe('personas/{p}/privado/datos', () => {
  const privado = (p: string) => path(`personas/${p}/privado/datos`);

  it('lo leen coordinador, staff del jugador, el propio jugador y sus familiares', async () => {
    for (const uid of [U.coord, U.coach, U.asist, U.jug, U.fam]) {
      await assertSucceeds(getDoc(doc(dbAs(env, uid), privado(P.jug))));
    }
  });

  it('no lo leen staff de otro equipo, otros jugadores ni otras familias', async () => {
    for (const uid of [U.coach2, U.jug2, U.fam2, U.out]) {
      await assertFails(getDoc(doc(dbAs(env, uid), privado(P.jug))));
    }
  });

  it('lo editan el coordinador, el propio jugador y sus familiares; el staff no', async () => {
    for (const uid of [U.coord, U.jug, U.fam]) {
      await assertSucceeds(
        updateDoc(doc(dbAs(env, uid), privado(P.jug)), {
          telefono: '611111111',
          ...auditUpdate(uid),
        }),
      );
    }
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach), privado(P.jug)), {
        telefono: '6',
        ...auditUpdate(U.coach),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.fam2), privado(P.jug)), { telefono: '6', ...auditUpdate(U.fam2) }),
    );
  });

  it('solo existe el documento `datos`', async () => {
    await assertFails(
      setDoc(doc(dbAs(env, U.coord), path(`personas/${P.jug}/privado/otro`)), {
        fecha_nacimiento: ts('2014-01-01T00:00:00Z'),
        ...auditCreate(U.coord),
      }),
    );
  });
});

describe('miembros y solicitudes: solo el coordinador', () => {
  it('el coordinador gestiona miembros', async () => {
    const db = dbAs(env, U.coord);
    await assertSucceeds(getDocs(collection(db, path('miembros'))));
    await assertSucceeds(
      updateDoc(doc(db, path(`miembros/${U.jug}`)), {
        estado: 'bloqueado',
        ...auditUpdate(U.coord),
      }),
    );
  });

  it('nadie más lista ni modifica miembros (ni el propio)', async () => {
    await assertFails(getDocs(collection(dbAs(env, U.coach), path('miembros'))));
    await assertFails(getDoc(doc(dbAs(env, U.coach), path(`miembros/${U.jug}`))));
    await assertFails(
      updateDoc(doc(dbAs(env, U.jug), path(`miembros/${U.jug}`)), {
        roles: ['coordinador'],
        ...auditUpdate(U.jug),
      }),
    );
    await assertSucceeds(getDoc(doc(dbAs(env, U.jug), path(`miembros/${U.jug}`))));
  });

  it('un usuario solicita unirse con su email; el coordinador la aprueba', async () => {
    const solicitud = { email: `${U.out}@test.local`, nombre: 'Nuevo', estado: 'pendiente' };
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.out), path(`solicitudes/${U.out}`)), {
        ...solicitud,
        ...auditCreate(U.out),
      }),
    );
    await assertSucceeds(getDocs(collection(dbAs(env, U.coord), path('solicitudes'))));
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.coord), path(`solicitudes/${U.out}`)), {
        estado: 'aprobada',
        persona_sugerida_uid: P.jug,
        ...auditUpdate(U.coord),
      }),
    );
  });

  it('no se solicita con otro email, ya aprobada, ni en nombre de otro', async () => {
    const db = dbAs(env, U.out);
    await assertFails(
      setDoc(doc(db, path(`solicitudes/${U.out}`)), {
        email: 'otro@test.local',
        nombre: 'X',
        estado: 'pendiente',
        ...auditCreate(U.out),
      }),
    );
    await assertFails(
      setDoc(doc(db, path(`solicitudes/${U.out}`)), {
        email: `${U.out}@test.local`,
        nombre: 'X',
        estado: 'aprobada',
        ...auditCreate(U.out),
      }),
    );
    await assertFails(
      setDoc(doc(db, path('solicitudes/u-otro')), {
        email: `${U.out}@test.local`,
        nombre: 'X',
        estado: 'pendiente',
        ...auditCreate(U.out),
      }),
    );
  });

  it('el solicitante no aprueba su solicitud ni lista las demás', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.pend), path(`solicitudes/${U.pend}`)), {
        estado: 'aprobada',
        ...auditUpdate(U.pend),
      }),
    );
    await assertFails(getDocs(collection(dbAs(env, U.pend), path('solicitudes'))));
    await assertFails(getDocs(collection(dbAs(env, U.coach), path('solicitudes'))));
  });

  it('el coordinador de otro club no ve estas solicitudes', async () => {
    await assertFails(getDoc(doc(dbAs(env, U.coordB), path(`solicitudes/${U.pend}`))));
    await assertFails(getDoc(doc(dbAs(env, U.coordB), path(`miembros/${U.jug}`))));
  });
});
