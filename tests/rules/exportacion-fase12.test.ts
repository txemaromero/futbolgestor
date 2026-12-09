import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, getDoc, getDocs, query, where, doc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { P, path, seedScenario, U } from './fixtures';
import { createRulesTestEnv, dbAs } from './helpers';

/**
 * Fase 12 · Exportar mis datos (§14 RGPD, ADR-0068). Sin cambios en las reglas: estos tests
 * fijan que las consultas de `exportacion.service` (filtrar solo por el jugador, en todos sus
 * equipos y temporadas) las admiten las reglas para el propio jugador y su familia, y no para
 * los demás.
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

const COLECCIONES = ['bienestar', 'salud', 'sanciones', 'documentos_medicos'] as const;

const delJugador = (uid: string, coleccion: string, jugador: string) =>
  query(
    collection(dbAs(env, uid), path(coleccion)),
    where('eliminado_en', '==', null),
    where('jugador_uid', '==', jugador),
  );

describe('exportar mis datos: lo propio y lo de los tutelados', () => {
  it.each(COLECCIONES)('%s: el jugador y su familia listan las del jugador', async (c) => {
    await assertSucceeds(getDocs(delJugador(U.jug, c, P.jug)));
    await assertSucceeds(getDocs(delJugador(U.fam, c, P.jug)));
  });

  it.each(COLECCIONES)('%s: otro jugador u otra familia, no', async (c) => {
    await assertFails(getDocs(delJugador(U.jug2, c, P.jug)));
    await assertFails(getDocs(delJugador(U.fam2, c, P.jug)));
  });

  it('las convocatorias propias de todas las fechas, la respuesta y el ciclo del previo', async () => {
    const db = dbAs(env, U.jug);
    await assertSucceeds(
      getDocs(
        query(
          collection(db, path('convocatorias')),
          where('eliminado_en', '==', null),
          where('jugadores_uids', 'array-contains', P.jug),
          where('estado', 'in', ['publicada', 'cerrada', 'cancelada']),
          where('fecha_evento', '>=', new Date(0)),
        ),
      ),
    );
    await assertSucceeds(getDoc(doc(db, path(`convocatorias/conv-1/respuestas/${P.jug}`))));
    await assertSucceeds(getDoc(doc(db, path(`bienestar/ent-1_${P.jug}_pre/privado/ciclo`))));
    // Las convocatorias de otro jugador, no.
    await assertFails(
      getDocs(
        query(
          collection(db, path('convocatorias')),
          where('eliminado_en', '==', null),
          where('jugadores_uids', 'array-contains', P.jug2),
          where('estado', 'in', ['publicada', 'cerrada', 'cancelada']),
          where('fecha_evento', '>=', new Date(0)),
        ),
      ),
    );
  });

  it('la cuenta: el perfil, los dispositivos y la bandeja propios; los ajenos, no', async () => {
    const db = dbAs(env, U.jug);
    await assertSucceeds(getDoc(doc(db, `users/${U.jug}`)));
    await assertSucceeds(getDocs(collection(db, `users/${U.jug}/dispositivos`)));
    await assertSucceeds(getDocs(collection(db, `users/${U.jug}/notificaciones`)));
    await assertFails(getDocs(collection(db, `users/${U.jug2}/notificaciones`)));
    await assertFails(getDoc(doc(db, `users/${U.jug2}`)));
  });
});
