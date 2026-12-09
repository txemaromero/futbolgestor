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
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import {
  C,
  CB,
  club,
  EQ1,
  EQ2,
  equipoData,
  miembroData,
  P,
  path,
  personaData,
  seedScenario,
  T,
  U,
} from './fixtures';
import {
  auditCreate,
  auditUpdate,
  createRulesTestEnv,
  dbAs,
  seed,
  seedDoc,
  seededAudit,
  ts,
} from './helpers';

/**
 * Fase 3 (coordinador): las escrituras exactas de estructura.service, equipos.service,
 * personas.service, solicitudes.service y club-admin.service pasan las reglas, y las
 * restricciones nuevas (temporada cerrada, nombre del código) se cumplen.
 */
let env: RulesTestEnvironment;

/** `dbAs` devuelve la instancia compat; las funciones modulares la aceptan en ejecución. */
type Db = ReturnType<typeof dbAs>;

const T_OLD = 't-2425';
const T_NEW = '2026-27';
const P_LIBRE = 'p-libre';
const U_LIBRE = 'u-libre';

const auditoria = (db: Db, actor: string, accion: string, entidadUid: string) =>
  [
    doc(collection(db, path('auditoria'))),
    {
      actor_uid: actor,
      accion,
      entidad: 'equipo',
      entidad_uid: entidadUid,
      resumen: 'resumen',
      timestamp: serverTimestamp(),
    },
  ] as const;

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedScenario(env);
  const a = seededAudit();
  await seed(env, {
    [path(`temporadas/${T_OLD}`)]: {
      nombre: '2024/25',
      slug: '2024-25',
      fecha_inicio: ts('2024-07-01T00:00:00Z'),
      fecha_fin: ts('2025-06-30T00:00:00Z'),
      estado: 'cerrada',
      es_activa: false,
      ...a,
    },
    [path(`temporadas/${T_NEW}`)]: {
      nombre: '2026/27',
      slug: '2026-27',
      fecha_inicio: ts('2026-07-01T00:00:00Z'),
      fecha_fin: ts('2027-06-30T00:00:00Z'),
      estado: 'abierta',
      es_activa: false,
      ...a,
    },
    [path('equipos/eq-old')]: { ...equipoData('Alevín 24/25'), temporada_uid: T_OLD, ...a },
    [path(`personas/${P_LIBRE}`)]: {
      ...personaData('Libre', { roles: ['jugador'], user: U_LIBRE }),
      ...a,
    },
    [path(`miembros/${U_LIBRE}`)]: miembroData(P_LIBRE, { roles: ['jugador'] }),
    [path('personas/p-sin-cuenta')]: {
      ...personaData('Sin cuenta', { roles: ['jugador'] }),
      email: `${U.pend}@test.local`,
      ...a,
    },
  });
});
afterAll(async () => {
  await env.cleanup();
});

describe('temporada cerrada = solo lectura (ADR-0027)', () => {
  it('no se crean ni editan divisiones o equipos de una temporada cerrada', async () => {
    const db = dbAs(env, U.coord);
    await assertFails(
      setDoc(doc(db, path('equipos/eq-x')), {
        ...equipoData('X'),
        temporada_uid: T_OLD,
        ...auditCreate(U.coord),
      }),
    );
    await assertFails(
      setDoc(doc(db, path('divisiones/div-x')), {
        temporada_uid: T_OLD,
        categoria_uid: 'cat-ale',
        nombre: 'Preferente',
        nivel: 1,
        es_activa: true,
        ...auditCreate(U.coord),
      }),
    );
    await assertFails(
      updateDoc(doc(db, path('equipos/eq-old')), { nombre: 'Otro', ...auditUpdate(U.coord) }),
    );
    // Ni moviéndolo a una abierta.
    await assertFails(
      updateDoc(doc(db, path('equipos/eq-old')), { temporada_uid: T, ...auditUpdate(U.coord) }),
    );
    // En una abierta, sí.
    await assertSucceeds(
      updateDoc(doc(db, path(`equipos/${EQ1}`)), { nombre: 'Alevín A1', ...auditUpdate(U.coord) }),
    );
    await assertSucceeds(getDoc(doc(db, path('equipos/eq-old'))));
  });

  it('una cerrada solo admite desactivarse; ni se renombra ni se reabre', async () => {
    const db = dbAs(env, U.coord);
    const ref = doc(db, path(`temporadas/${T_OLD}`));
    await assertFails(updateDoc(ref, { nombre: '2024/25 bis', ...auditUpdate(U.coord) }));
    await assertFails(updateDoc(ref, { estado: 'abierta', ...auditUpdate(U.coord) }));
    await assertSucceeds(updateDoc(ref, { es_activa: false, ...auditUpdate(U.coord) }));
  });

  it('cerrar una abierta (estado → cerrada)', async () => {
    const ref = doc(dbAs(env, U.coord), path(`temporadas/${T_NEW}`));
    await assertSucceeds(updateDoc(ref, { estado: 'cerrada', ...auditUpdate(U.coord) }));
  });
});

describe('activar temporada (estructura.service.activarTemporada)', () => {
  it('la transacción desactiva la anterior y apunta el club a la nueva', async () => {
    const db = dbAs(env, U.coord);
    await assertSucceeds(
      runTransaction(db as unknown as Firestore, async (tx) => {
        await tx.get(doc(db, path(`temporadas/${T}`)));
        await tx.get(doc(db, path(`temporadas/${T_NEW}`)));
        tx.update(doc(db, path(`temporadas/${T}`)), { es_activa: false, ...auditUpdate(U.coord) });
        tx.update(doc(db, path(`temporadas/${T_NEW}`)), {
          es_activa: true,
          ...auditUpdate(U.coord),
        });
        tx.update(doc(db, club()), { temporada_activa_uid: T_NEW, ...auditUpdate(U.coord) });
        const [ref, data] = auditoria(db, U.coord, 'otro', T_NEW);
        tx.set(ref, { ...data, entidad: 'temporada' });
      }),
    );
  });

  it('un entrenador no puede activarla', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.coach), path(`temporadas/${T_NEW}`)), {
        es_activa: true,
        ...auditUpdate(U.coach),
      }),
    );
  });
});

describe('copiar estructura (estructura.service.copiarEstructura)', () => {
  it('divisiones y equipos con staff y sin jugadores en un batch', async () => {
    const db = dbAs(env, U.coord);
    const batch = writeBatch(db);
    batch.set(doc(db, path(`divisiones/${T_NEW}--div-1`)), {
      temporada_uid: T_NEW,
      categoria_uid: 'cat-ale',
      nombre: 'Preferente',
      nivel: 1,
      es_activa: true,
      ...auditCreate(U.coord),
    });
    batch.set(doc(db, path(`equipos/${T_NEW}--${EQ1}`)), {
      ...equipoData('Alevín A'),
      temporada_uid: T_NEW,
      division_uid: `${T_NEW}--div-1`,
      entrenador_principal_uid: P.coach,
      entrenadores_uids: [P.coach],
      ayudantes_uids: [P.asist],
      jugadores_uids: [],
      ...auditCreate(U.coord),
    });
    const [ref, data] = auditoria(db, U.coord, 'otro', T_NEW);
    batch.set(ref, data);
    await assertSucceeds(batch.commit());
  });
});

describe('CU-06: asignar jugadores (equipos.service.asignarJugadores)', () => {
  async function asignar(db: Db, actor: string) {
    return runTransaction(db as unknown as Firestore, async (tx) => {
      await tx.get(doc(db, path(`equipos/${EQ1}`)));
      await tx.get(doc(db, path(`equipos/${EQ2}`)));
      await tx.get(doc(db, path(`personas/${P_LIBRE}`)));
      await tx.get(doc(db, path(`miembros/${U_LIBRE}`)));
      tx.update(doc(db, path(`equipos/${EQ1}`)), {
        jugadores_uids: [P.jug, P.bloq, P_LIBRE],
        ...auditUpdate(actor),
      });
      tx.update(doc(db, path(`personas/${P_LIBRE}`)), { equipo_uid: EQ1, ...auditUpdate(actor) });
      tx.update(doc(db, path(`miembros/${U_LIBRE}`)), {
        persona_uid: P_LIBRE,
        roles: ['jugador'],
        estado: 'activo',
        equipos_entrenador: [],
        equipos_ayudante: [],
        equipos_jugador: [EQ1],
        jugadores_tutelados: [],
        equipos_familiar: [],
        ...auditUpdate(actor),
      });
      const [r1, d1] = auditoria(db, actor, 'asignacion_jugadores', EQ1);
      tx.set(r1, d1);
      const [r2, d2] = auditoria(db, actor, 'excepcion_edad', P_LIBRE);
      tx.set(r2, { ...d2, entidad: 'persona' });
    });
  }

  it('el coordinador guarda la plantilla, persona.equipo_uid, miembros y auditoría', async () => {
    await assertSucceeds(asignar(dbAs(env, U.coord), U.coord));
  });

  it('un entrenador no puede asignar ni en su propio equipo', async () => {
    await assertFails(asignar(dbAs(env, U.coach), U.coach));
  });

  it('un coordinador de otro club tampoco', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.coordB), path(`equipos/${EQ1}`)), {
        jugadores_uids: [],
        ...auditUpdate(U.coordB),
      }),
    );
  });
});

describe('asignar staff (equipos.service.asignarStaff)', () => {
  it('equipo + miembro del staff + auditoría', async () => {
    const db = dbAs(env, U.coord);
    const batch = writeBatch(db);
    batch.update(doc(db, path(`equipos/${EQ2}`)), {
      entrenador_principal_uid: P.coach2,
      entrenadores_uids: [P.coach2],
      ayudantes_uids: [P.asist],
      ...auditUpdate(U.coord),
    });
    batch.update(doc(db, path(`miembros/${U.asist}`)), {
      equipos_ayudante: [EQ1, EQ2],
      ...auditUpdate(U.coord),
    });
    const [ref, data] = auditoria(db, U.coord, 'asignacion_staff', EQ2);
    batch.set(ref, data);
    await assertSucceeds(batch.commit());
  });

  it('un ayudante no se asigna a sí mismo a otro equipo', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.asist), path(`miembros/${U.asist}`)), {
        equipos_ayudante: [EQ1, EQ2],
        ...auditUpdate(U.asist),
      }),
    );
  });
});

describe('solicitudes (solicitudes.service)', () => {
  const miembroNuevo = (persona: string) => ({
    persona_uid: persona,
    roles: ['jugador'],
    estado: 'activo',
    equipos_entrenador: [],
    equipos_ayudante: [],
    equipos_jugador: [],
    jugadores_tutelados: [],
    equipos_familiar: [],
  });

  it('aprobar creando una persona nueva', async () => {
    const db = dbAs(env, U.coord);
    const personaRef = doc(collection(db, path('personas')));
    const batch = writeBatch(db);
    batch.set(personaRef, {
      ...personaData('Pendiente', { roles: ['jugador'], user: U.pend }),
      email: `${U.pend}@test.local`,
      ...auditCreate(U.coord),
    });
    batch.set(doc(db, path(`miembros/${U.pend}`)), {
      ...miembroNuevo(personaRef.id),
      ...auditCreate(U.coord),
    });
    batch.update(doc(db, path(`solicitudes/${U.pend}`)), {
      estado: 'aprobada',
      persona_sugerida_uid: personaRef.id,
      ...auditUpdate(U.coord),
    });
    const [ref, data] = auditoria(db, U.coord, 'aprobacion_solicitud', U.pend);
    batch.set(ref, { ...data, entidad: 'solicitud' });
    await assertSucceeds(batch.commit());
    // El nuevo miembro ya lee el club.
    await assertSucceeds(getDoc(doc(dbAs(env, U.pend), club())));
  });

  it('aprobar vinculando la persona existente propuesta por email', async () => {
    const db = dbAs(env, U.coord);
    const batch = writeBatch(db);
    batch.update(doc(db, path('personas/p-sin-cuenta')), {
      user_uid: U.pend,
      email: `${U.pend}@test.local`,
      ...auditUpdate(U.coord),
    });
    batch.set(doc(db, path(`miembros/${U.pend}`)), {
      ...miembroNuevo('p-sin-cuenta'),
      ...auditCreate(U.coord),
    });
    batch.update(doc(db, path(`solicitudes/${U.pend}`)), {
      estado: 'aprobada',
      persona_sugerida_uid: 'p-sin-cuenta',
      ...auditUpdate(U.coord),
    });
    await assertSucceeds(batch.commit());
  });

  it('rechazar', async () => {
    const db = dbAs(env, U.coord);
    const batch = writeBatch(db);
    batch.update(doc(db, path(`solicitudes/${U.pend}`)), {
      estado: 'rechazada',
      ...auditUpdate(U.coord),
    });
    const [ref, data] = auditoria(db, U.coord, 'rechazo_solicitud', U.pend);
    batch.set(ref, { ...data, entidad: 'solicitud' });
    await assertSucceeds(batch.commit());
  });

  it('nadie más que el coordinador aprueba (ni el propio solicitante)', async () => {
    for (const uid of [U.coach, U.pend]) {
      await assertFails(
        setDoc(doc(dbAs(env, uid), path(`miembros/${U.pend}`)), {
          ...miembroNuevo(P.jug),
          ...auditCreate(uid),
        }),
      );
      await assertFails(
        updateDoc(doc(dbAs(env, uid), path(`solicitudes/${U.pend}`)), {
          estado: 'aprobada',
          ...auditUpdate(uid),
        }),
      );
    }
  });
});

describe('personas (personas.service)', () => {
  it('alta con datos privados y consentimiento en un batch', async () => {
    const db = dbAs(env, U.coord);
    const ref = doc(collection(db, path('personas')));
    const batch = writeBatch(db);
    batch.set(ref, { ...personaData('Nueva', { roles: ['jugador'] }), ...auditCreate(U.coord) });
    batch.set(doc(db, path(`personas/${ref.id}/privado/datos`)), {
      fecha_nacimiento: ts('2013-04-02T10:00:00Z'),
      contacto_emergencia: { nombre: 'Luis', telefono: '600111222' },
      consentimiento: {
        otorgado_por: P.coord,
        fecha: ts('2026-01-15T10:00:00Z'),
        version: '2025-1',
      },
      ...auditCreate(U.coord),
    });
    await assertSucceeds(batch.commit());
  });

  it('bloquear: persona + miembro bloqueado + auditoría; luego no lee el club', async () => {
    const db = dbAs(env, U.coord);
    const batch = writeBatch(db);
    batch.update(doc(db, path(`personas/${P.jug2}`)), { bloqueado: true, ...auditUpdate(U.coord) });
    batch.update(doc(db, path(`miembros/${U.jug2}`)), {
      estado: 'bloqueado',
      ...auditUpdate(U.coord),
    });
    const [ref, data] = auditoria(db, U.coord, 'bloqueo_persona', P.jug2);
    batch.set(ref, { ...data, entidad: 'persona' });
    await assertSucceeds(batch.commit());
    await assertFails(getDoc(doc(dbAs(env, U.jug2), club())));
  });

  it('vincular familiar ↔ jugador y recalcular el miembro del familiar', async () => {
    const db = dbAs(env, U.coord);
    const batch = writeBatch(db);
    batch.update(doc(db, path(`personas/${P.fam2}`)), {
      tutelados_uids: [P.jug2, P.jug],
      ...auditUpdate(U.coord),
    });
    batch.update(doc(db, path(`personas/${P.jug}`)), {
      familiares_uids: [P.fam, P.fam2],
      ...auditUpdate(U.coord),
    });
    batch.update(doc(db, path(`miembros/${U.fam2}`)), {
      jugadores_tutelados: [P.jug, P.jug2],
      equipos_familiar: [EQ1, EQ2],
      ...auditUpdate(U.coord),
    });
    const [ref, data] = auditoria(db, U.coord, 'vinculo_familiar', P.jug);
    batch.set(ref, { ...data, entidad: 'persona' });
    await assertSucceeds(batch.commit());
    // Ahora el familiar lee los datos privados de su nuevo tutelado.
    await assertSucceeds(getDoc(doc(dbAs(env, U.fam2), path(`personas/${P.jug}/privado/datos`))));
  });

  it('un familiar no se vincula a sí mismo con otro jugador', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.fam2), path(`personas/${P.fam2}`)), {
        tutelados_uids: [P.jug2, P.jug],
        ...auditUpdate(U.fam2),
      }),
    );
  });
});

describe('club e identidad (club-admin.service)', () => {
  it('renombrar el club actualiza el nombre del código de invitación', async () => {
    const db = dbAs(env, U.coord);
    const batch = writeBatch(db);
    batch.update(doc(db, club()), {
      nombre: 'Club A Renovado',
      equipaciones: {
        principal: { camiseta: '#0B2A4A', pantalon: '#FFFFFF', medias: '#0B2A4A' },
        secundaria: { camiseta: '#FFFFFF', pantalon: '#0B2A4A', medias: '#FFFFFF' },
      },
      nif: null,
      ...auditUpdate(U.coord),
    });
    batch.update(doc(db, 'codigos_invitacion/ABCD1234'), { club_nombre: 'Club A Renovado' });
    await assertSucceeds(batch.commit());
  });

  it('el código solo cambia su nombre, y solo lo cambia su coordinador', async () => {
    const ref = (uid: string) => doc(dbAs(env, uid), 'codigos_invitacion/ABCD1234');
    await assertFails(updateDoc(ref(U.coord), { club_uid: CB }));
    await assertFails(updateDoc(ref(U.coach), { club_nombre: 'X' }));
    await assertFails(updateDoc(ref(U.coordB), { club_nombre: 'X' }));
  });

  it('regenerar el código: nuevo índice, club y borrado del anterior', async () => {
    const db = dbAs(env, U.coord);
    const batch = writeBatch(db);
    batch.set(doc(db, 'codigos_invitacion/NEWC0DE9'), {
      club_uid: C,
      club_nombre: 'Club A',
      creado_por: U.coord,
      creado_en: serverTimestamp(),
    });
    batch.update(doc(db, club()), { codigo_invitacion: 'NEWC0DE9', ...auditUpdate(U.coord) });
    batch.delete(doc(db, 'codigos_invitacion/ABCD1234'));
    const [ref, data] = auditoria(db, U.coord, 'otro', C);
    batch.set(ref, { ...data, entidad: 'club' });
    await assertSucceeds(batch.commit());
  });

  it('nadie apunta el club a un código que no existe', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.coord), club()), {
        codigo_invitacion: 'ZZZZ9999',
        ...auditUpdate(U.coord),
      }),
    );
  });
});

describe('sistemas de juego predefinidos (estructura.service.sembrarSistemasPredefinidos)', () => {
  it('se siembran con IDs deterministas; repetir el alta no sobrescribe', async () => {
    const db = dbAs(env, U.coord);
    const sistema = {
      nombre: '1-3-2-1',
      modalidad: 'F7',
      num_jugadores: 7,
      posiciones: Array.from({ length: 7 }, (_, i) => ({
        posicion: 'mediocentro',
        x: 0.5,
        y: i / 7,
      })),
      predefinido: true,
    };
    const batch = writeBatch(db);
    batch.set(doc(db, path('sistemas_juego/predef-f7-1-3-2-1')), {
      ...sistema,
      ...auditCreate(U.coord),
    });
    await assertSucceeds(batch.commit());
    // Ya sembrado (con su fecha de creación): repetir el alta lo sobrescribiría y se rechaza.
    // Se siembra con una fecha pasada para no depender de que el emulador dé la misma hora a
    // dos escrituras seguidas.
    await seedDoc(env, path('sistemas_juego/predef-f7-1-3-2-1'), { ...sistema, ...seededAudit() });
    await assertFails(
      setDoc(doc(db, path('sistemas_juego/predef-f7-1-3-2-1')), {
        ...sistema,
        ...auditCreate(U.coord),
      }),
    );
  });
});
