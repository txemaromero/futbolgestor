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
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { bienestarPreData, EQ1, EQ2, P, path, seedScenario, U } from './fixtures';
import { auditCreate, auditUpdate, createRulesTestEnv, dbAs, ts } from './helpers';

/**
 * Fase 6: privacidad de bienestar y salud (§8.6) y los cambios de reglas de la fase
 * (ADR-0045): saber que un formulario no existe, equipo del evento, seguimiento y reporte.
 */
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

const bien = (id: string) => path(`bienestar/${id}`);

describe('bienestar: formulario que aún no existe', () => {
  it('cualquier miembro activo sabe que no existe (para crearlo o editarlo)', async () => {
    for (const uid of [U.jug, U.fam, U.coach]) {
      await assertSucceeds(getDoc(doc(dbAs(env, uid), bien(`par-1_${P.jug}_post`))));
      await assertSucceeds(getDoc(doc(dbAs(env, uid), bien(`par-1_${P.jug}_pre/privado/ciclo`))));
    }
  });

  it('ni bloqueados ni ajenos al club; y un formulario que existe sigue siendo privado', async () => {
    for (const uid of [U.bloq, U.out, U.coordB]) {
      await assertFails(getDoc(doc(dbAs(env, uid), bien(`par-1_${P.jug}_post`))));
    }
    await assertFails(getDoc(doc(dbAs(env, U.jug2), bien(`ent-1_${P.jug}_pre`))));
  });
});

describe('bienestar: equipo del evento', () => {
  it('el formulario va con el equipo del evento', async () => {
    const db = dbAs(env, U.jug);
    await assertSucceeds(
      setDoc(doc(db, bien(`par-1_${P.jug}_pre`)), {
        ...bienestarPreData(P.jug, EQ1, 'par-1'),
        evento_tipo: 'partido',
        ...auditCreate(U.jug),
      }),
    );
    await assertFails(
      setDoc(doc(db, bien(`ent-1_${P.jug}_post`)), {
        jugador_uid: P.jug,
        equipo_uid: EQ2,
        evento_tipo: 'entrenamiento',
        evento_uid: 'ent-1',
        fase: 'post',
        fecha: ts('2026-12-01T18:00:00Z'),
        rpe: 5,
        duracion_min: 90,
        ...auditCreate(U.jug),
      }),
    );
    // Evento inexistente.
    await assertFails(
      setDoc(doc(db, bien(`ent-x_${P.jug}_pre`)), {
        ...bienestarPreData(P.jug, EQ1, 'ent-x'),
        ...auditCreate(U.jug),
      }),
    );
  });

  it('un jugador externo rellena el del evento de otro equipo: lo ve ese staff, no el suyo', async () => {
    await assertSucceeds(
      setDoc(doc(dbAs(env, U.jug), bien(`ent-2_${P.jug}_pre`)), {
        ...bienestarPreData(P.jug, EQ2, 'ent-2'),
        ...auditCreate(U.jug),
      }),
    );
    await assertSucceeds(getDoc(doc(dbAs(env, U.coach2), bien(`ent-2_${P.jug}_pre`))));
    await assertFails(getDoc(doc(dbAs(env, U.coach), bien(`ent-2_${P.jug}_pre`))));
  });

  it('el staff lista los formularios de su evento; otro staff no', async () => {
    const q = (uid: string) =>
      getDocs(
        query(
          collection(dbAs(env, uid), path('bienestar')),
          where('equipo_uid', '==', EQ1),
          where('evento_uid', '==', 'ent-1'),
        ),
      );
    await assertSucceeds(q(U.coach));
    await assertSucceeds(q(U.asist));
    await assertFails(q(U.coach2));
    await assertFails(q(U.jug));
  });
});

describe('salud: privacidad y edición', () => {
  const porJugador = (uid: string, jugador: string) =>
    getDocs(query(collection(dbAs(env, uid), path('salud')), where('jugador_uid', '==', jugador)));

  it('el jugador y su familia listan las suyas; otros no', async () => {
    await assertSucceeds(porJugador(U.jug, P.jug));
    await assertSucceeds(porJugador(U.fam, P.jug));
    await assertFails(porJugador(U.jug2, P.jug));
    await assertFails(porJugador(U.fam2, P.jug));
  });

  it('el entrenador revisa y edita; el ayudante, el jugador y la familia no', async () => {
    const cambio = (uid: string) =>
      updateDoc(doc(dbAs(env, uid), path('salud/sal-1')), { revisada: true, ...auditUpdate(uid) });
    await assertSucceeds(cambio(U.coach));
    for (const uid of [U.asist, U.jug, U.fam, U.coach2]) await assertFails(cambio(uid));
  });

  it('el jugador reporta en privado (sin revisar); no puede reportar ya revisado', async () => {
    const reporte = (revisada: boolean) =>
      setDoc(doc(collection(dbAs(env, U.jug), path('salud'))), {
        jugador_uid: P.jug,
        equipo_uid: EQ1,
        tipo: 'molestia',
        zona: 'Rodilla',
        gravedad: 'leve',
        fecha_inicio: ts('2026-12-01T10:00:00Z'),
        estado: 'activa',
        reportado_por: P.jug,
        revisada,
        ...auditCreate(U.jug),
      });
    await assertSucceeds(reporte(false));
    await assertFails(reporte(true));
  });

  it('seguimiento: lo añade el entrenador; lo ven el jugador y su familia', async () => {
    const seguimiento = (uid: string, persona: string) =>
      setDoc(doc(collection(dbAs(env, uid), path('salud/sal-1/seguimiento'))), {
        fecha: ts('2026-12-02T10:00:00Z'),
        nota: 'Fisioterapia',
        progreso_pct: 40,
        registrado_por: persona,
        ...auditCreate(uid),
      });
    await assertSucceeds(seguimiento(U.coach, P.coach));
    await assertFails(seguimiento(U.asist, P.asist));
    await assertFails(seguimiento(U.jug, P.jug));
    for (const uid of [U.jug, U.fam, U.asist]) {
      await assertSucceeds(getDocs(collection(dbAs(env, uid), path('salud/sal-1/seguimiento'))));
    }
    await assertFails(getDocs(collection(dbAs(env, U.jug2), path('salud/sal-1/seguimiento'))));
  });
});

describe('preferencia del ciclo en el perfil (§8.6)', () => {
  it('la jugadora la cambia en sus datos privados; otra jugadora no', async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs(env, U.jug), path(`personas/${P.jug}/privado/datos`)), {
        registrar_fase_menstrual: true,
        ...auditUpdate(U.jug),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.jug2), path(`personas/${P.jug}/privado/datos`)), {
        registrar_fase_menstrual: true,
        ...auditUpdate(U.jug2),
      }),
    );
    await assertFails(
      updateDoc(doc(dbAs(env, U.jug), path(`personas/${P.jug}/privado/datos`)), {
        registrar_fase_menstrual: 'sí',
        ...auditUpdate(U.jug),
      }),
    );
  });
});
