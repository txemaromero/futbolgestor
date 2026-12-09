import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { EQ1, P, partidoData, path, seedScenario, U } from './fixtures';
import {
  auditCreate,
  auditSoftDelete,
  auditUpdate,
  createRulesTestEnv,
  dbAs,
  seed,
  seededAudit,
  ts,
} from './helpers';

/**
 * BL-16 (ADR-0079): con el acta cerrada, el coordinador anula una incidencia y, en el mismo
 * batch, recalcula el marcador (solo baja), las estadísticas del partido (los minutos cambian;
 * goles, asistencias y tarjetas no suben) y las sanciones. Solo con la temporada abierta.
 */
let env: RulesTestEnvironment;

const T_OLD = 't-2425';

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedScenario(env);
  const a = seededAudit();
  const cerrado = (extra: Record<string, unknown> = {}) => ({
    ...partidoData(EQ1, {
      estado: 'finalizado',
      parte_actual: 2,
      asistencia_validada: true,
      marcador: { propio: 2, rival: 1 },
      acta_cerrada: true,
      acta_cerrada_en: ts('2026-01-10T12:00:00Z'),
      acta_cerrada_por: P.coach,
      ...extra,
    }),
    ...a,
  });
  const incidencia = (extra: Record<string, unknown>) => ({
    equipo_uid: EQ1,
    tipo: 'gol',
    equipo: 'propio',
    parte: 1,
    minuto: 10,
    minuto_anadido: 0,
    jugador_uid: P.jug,
    anulada: false,
    registrado_por: P.coach,
    registrado_en: ts('2026-01-10T10:10:00Z'),
    ...a,
    ...extra,
  });
  const stats = {
    equipo_uid: EQ1,
    jugador_uid: P.jug,
    convocado: true,
    titular: true,
    minutos: 30,
    goles: 2,
    goles_propia: 0,
    asistencias: 1,
    amarillas: 1,
    rojas: 0,
    ...a,
  };
  await seed(env, {
    [path('partidos/par-c')]: cerrado(),
    [path('partidos/par-c/incidencias/inc-g')]: incidencia({}),
    [path('partidos/par-c/incidencias/inc-x')]: incidencia({ anulada: true }),
    [path(`partidos/par-c/estadisticas_jugador/${P.jug}`)]: stats,
    [path(`sanciones/par-c_${P.jug}_roja`)]: {
      jugador_uid: P.jug,
      equipo_uid: EQ1,
      motivo: 'roja',
      partidos_restantes: 1,
      origen_partido_uid: 'par-c',
      ...a,
    },
    // Acta abierta (finalizado): sus estadísticas aún no existen; se siembra una para probar.
    [path('partidos/par-abierta')]: cerrado({ acta_cerrada: false, acta_cerrada_en: null }),
    [path(`partidos/par-abierta/estadisticas_jugador/${P.jug}`)]: stats,
    // Un partido de una temporada cerrada.
    [path(`temporadas/${T_OLD}`)]: {
      nombre: '2024/25',
      slug: '2024-25',
      fecha_inicio: ts('2024-08-01T00:00:00Z'),
      fecha_fin: ts('2025-06-30T00:00:00Z'),
      estado: 'cerrada',
      es_activa: false,
      ...a,
    },
    [path('partidos/par-viejo')]: cerrado({ temporada_uid: T_OLD }),
    [path('partidos/par-viejo/incidencias/inc-g')]: incidencia({}),
    [path(`partidos/par-viejo/estadisticas_jugador/${P.jug}`)]: stats,
  });
});
afterAll(async () => {
  await env.cleanup();
});

const ref = (uid: string, rel: string) => doc(dbAs(env, uid), path(rel));
const statsDe = (partido: string) => `partidos/${partido}/estadisticas_jugador/${P.jug}`;

describe('anular con el acta cerrada: el batch del coordinador', () => {
  it('incidencia, marcador, estadísticas, sanciones (anular, crear y ajustar) y auditoría', async () => {
    const db = dbAs(env, U.coord);
    const batch = writeBatch(db);
    batch.update(doc(db, path('partidos/par-c/incidencias/inc-g')), {
      anulada: true,
      ...auditUpdate(U.coord),
    });
    batch.update(doc(db, path('partidos/par-c')), {
      marcador: { propio: 1, rival: 1 },
      ...auditUpdate(U.coord),
    });
    batch.update(doc(db, path(statsDe('par-c'))), {
      goles: 1,
      minutos: 60,
      amarillas: 0,
      ...auditUpdate(U.coord),
    });
    batch.update(doc(db, path(`sanciones/par-c_${P.jug}_roja`)), auditSoftDelete(U.coord));
    batch.set(doc(db, path(`sanciones/par-c_${P.jug}_acumulacion_amarillas`)), {
      jugador_uid: P.jug,
      equipo_uid: EQ1,
      motivo: 'acumulacion_amarillas',
      partidos_restantes: 1,
      origen_partido_uid: 'par-c',
      ...auditCreate(U.coord),
    });
    batch.set(doc(collection(db, path('auditoria'))), {
      actor_uid: U.coord,
      accion: 'correccion_acta',
      entidad: 'partido',
      entidad_uid: 'par-c',
      resumen: "CD Rival · 10' · 2-1 → 1-1",
      timestamp: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });

  it('una sanción anulada por una corrección anterior se puede restaurar', async () => {
    await seed(env, {
      [path('sanciones/san-anulada')]: {
        jugador_uid: P.jug,
        equipo_uid: EQ1,
        motivo: 'acumulacion_amarillas',
        partidos_restantes: 0,
        origen_partido_uid: 'par-c',
        ...seededAudit(),
        eliminado_en: ts('2026-01-11T10:00:00Z'),
        eliminado_por: U.coord,
      },
    });
    await assertSucceeds(
      updateDoc(ref(U.coord, 'sanciones/san-anulada'), {
        partidos_restantes: 1,
        eliminado_en: null,
        eliminado_por: null,
        ...auditUpdate(U.coord),
      }),
    );
  });
});

describe('el partido con el acta cerrada', () => {
  it('el marcador solo lo baja el coordinador, y nada más', async () => {
    const marcador = (uid: string, propio: number, rival: number, extra = {}) =>
      updateDoc(ref(uid, 'partidos/par-c'), {
        marcador: { propio, rival },
        ...extra,
        ...auditUpdate(uid),
      });
    await assertSucceeds(marcador(U.coord, 2, 0));
    await assertFails(marcador(U.coord, 3, 1));
    await assertFails(marcador(U.coord, 1, 2));
    await assertFails(marcador(U.coord, 1, 1, { rival: 'Otro rival' }));
    await assertFails(marcador(U.coord, 1, 1, { acta_cerrada: false }));
    await assertFails(marcador(U.coach, 1, 1));
    await assertFails(marcador(U.asist, 1, 1));
    await assertFails(marcador(U.coordB, 1, 1));
  });

  it('con la temporada cerrada, ni el coordinador', async () => {
    await assertFails(
      updateDoc(ref(U.coord, 'partidos/par-viejo'), {
        marcador: { propio: 1, rival: 1 },
        ...auditUpdate(U.coord),
      }),
    );
    await assertFails(
      updateDoc(ref(U.coord, 'partidos/par-viejo/incidencias/inc-g'), {
        anulada: true,
        ...auditUpdate(U.coord),
      }),
    );
    await assertFails(
      updateDoc(ref(U.coord, statsDe('par-viejo')), { goles: 1, ...auditUpdate(U.coord) }),
    );
  });

  it('una incidencia anulada no se recupera', async () => {
    await assertFails(
      updateDoc(ref(U.coord, 'partidos/par-c/incidencias/inc-x'), {
        anulada: false,
        ...auditUpdate(U.coord),
      }),
    );
  });
});

describe('las estadísticas del acta cerrada', () => {
  const cambiar = (uid: string, partido: string, cambios: Record<string, unknown>) =>
    updateDoc(ref(uid, statsDe(partido)), { ...cambios, ...auditUpdate(uid) });

  it('el coordinador las recalcula: minutos a más o a menos; el resto, a menos', async () => {
    await assertSucceeds(cambiar(U.coord, 'par-c', { minutos: 60, amarillas: 0 }));
    await assertSucceeds(cambiar(U.coord, 'par-c', { minutos: 10, goles: 0, asistencias: 0 }));
  });

  it('no suben goles, asistencias ni tarjetas; no cambian convocado ni titular', async () => {
    for (const cambios of [
      { goles: 3 },
      { goles_propia: 1 },
      { asistencias: 2 },
      { amarillas: 2 },
      { rojas: 1 },
      { titular: false },
      { convocado: false },
      { equipo_uid: 'eq-2' },
    ]) {
      await assertFails(cambiar(U.coord, 'par-c', cambios));
    }
  });

  it('ni el staff ni otro club; ni con el acta abierta', async () => {
    await assertFails(cambiar(U.coach, 'par-c', { goles: 1 }));
    await assertFails(cambiar(U.asist, 'par-c', { goles: 1 }));
    await assertFails(cambiar(U.jug, 'par-c', { goles: 1 }));
    await assertFails(cambiar(U.coordB, 'par-c', { goles: 1 }));
    await assertFails(cambiar(U.coord, 'par-abierta', { goles: 1 }));
  });
});
