import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { edadDeportiva } from '../../apps/mobile/src/domain/coordinador/edad';
import {
  desdeAgenda,
  detectarConflictos,
  type EquipoConflictos,
} from '../../apps/mobile/src/domain/eventos/conflictos';
import { marcador, type IncidenciaPartido } from '../../apps/mobile/src/domain/partido/incidencias';
import {
  conteoAsistencia,
  eventosConAsistencia,
  eventosEntre,
} from '../../apps/mobile/src/domain/stats/asistencia';
import { estadoCaducidad } from '../../apps/mobile/src/domain/documentos/documentos';
import { acwr } from '../../apps/mobile/src/domain/stats/bienestar';
import { sumarDias } from '../../apps/mobile/src/domain/intervalos';
import type { Entrenamiento, Partido } from '../../apps/mobile/src/models';
import { actividadDemo, PARTIDOS_DEMO } from '../../scripts/lib/demo-actividad';
import {
  buildDemoDataset,
  buildInitDataset,
  DEMO_CLUB_ID,
  DEMO_PASSWORD,
  DEMO_TEAM_ID,
  INIT_CLUB_ID,
  pdfDemo,
  INIT_EMAIL,
  TEMPORADA_ACTIVA,
  TEMPORADA_ANTERIOR,
  type DocData,
} from '../../scripts/lib/demo-dataset';
import { auditUpdate, createRulesTestEnv, dbAs, seed } from './helpers';

/**
 * Datos demo (§16): el dataset de `seed-demo-club` cumple lo que pide la especificación y es
 * coherente con las reglas (cada usuario demo ve exactamente lo que le corresponde).
 */
const NOW = new Date(2025, 8, 15, 10);
const demo = buildDemoDataset(NOW);
const d = (rel: string) => demo.docs[`clubs/${DEMO_CLUB_ID}/${rel}`] as DocData;
const en = (prefix: string) =>
  Object.entries(demo.docs).filter(([p]) => p.startsWith(`clubs/${DEMO_CLUB_ID}/${prefix}/`));
const p = (rel: string) => `clubs/${DEMO_CLUB_ID}/${rel}`;

describe('dataset del Club Demo (puro)', () => {
  it('usuarios de §16 con la contraseña común', () => {
    expect(demo.users.map((u) => u.email).sort()).toEqual(
      [
        'coordinador@demo.com',
        'entrenador@demo.com',
        'ayudante@demo.com',
        'jugador1@demo.com',
        'jugador2@demo.com',
        'familiar1@demo.com',
        'familiar2@demo.com',
        'multirol@demo.com',
      ].sort(),
    );
    expect(new Set(demo.users.map((u) => u.password))).toEqual(new Set([DEMO_PASSWORD]));
  });

  it('dos temporadas, 4 categorías y 4 equipos activos de 16–18 jugadores con staff', () => {
    expect(d(`temporadas/${TEMPORADA_ACTIVA}`)).toMatchObject({
      es_activa: true,
      estado: 'abierta',
    });
    expect(d(`temporadas/${TEMPORADA_ANTERIOR}`)).toMatchObject({
      es_activa: false,
      estado: 'cerrada',
    });
    expect(en('categorias').map(([, c]) => `${c.nombre} ${c.modalidad} ${c.genero}`)).toEqual([
      'Alevín F7 mixto',
      'Infantil F11 mixto',
      'Cadete femenino F11 femenino',
      'Juvenil F11 masculino',
    ]);
    const activos = en('equipos').filter(([, e]) => e.temporada_uid === TEMPORADA_ACTIVA);
    expect(activos.map(([path]) => path.split('/').pop())).toContain(DEMO_TEAM_ID);
    expect(activos).toHaveLength(4);
    for (const [, e] of activos) {
      const jugadores = e.jugadores_uids as string[];
      expect(jugadores.length).toBeGreaterThanOrEqual(16);
      expect(jugadores.length).toBeLessThanOrEqual(18);
      expect(e.entrenadores_uids).toHaveLength(1);
      expect(e.ayudantes_uids).toHaveLength(1);
    }
    expect(en('recursos').length).toBeGreaterThanOrEqual(4);
    expect(en('sistemas_juego')).toHaveLength(9);
    expect(demo.docs[`clubs/${DEMO_CLUB_ID}`]).toMatchObject({ equipaciones: expect.any(Object) });
  });

  it('cada jugador está en un solo equipo, con su equipo_uid y una edad de su categoría', () => {
    const temporada = { fecha_inicio: d(`temporadas/${TEMPORADA_ACTIVA}`).fecha_inicio as Date };
    const activos = en('equipos').filter(([, e]) => e.temporada_uid === TEMPORADA_ACTIVA);
    const vistos = new Set<string>();
    for (const [path, e] of activos) {
      const equipoUid = path.split('/').pop();
      const categoria = d(`categorias/${e.categoria_uid as string}`);
      for (const j of e.jugadores_uids as string[]) {
        expect(vistos.has(j)).toBe(false);
        vistos.add(j);
        expect(d(`personas/${j}`)).toMatchObject({ equipo_uid: equipoUid, roles: ['jugador'] });
        const edad = edadDeportiva(
          d(`personas/${j}/privado/datos`).fecha_nacimiento as Date,
          temporada,
        );
        expect(edad).toBeGreaterThanOrEqual(categoria.edad_min as number);
        expect(edad).toBeLessThanOrEqual(categoria.edad_max as number);
      }
    }
  });

  it('miembros calculados: jugador, familiar (2 tutelados) y multirol', () => {
    expect(d('miembros/demo-jugador1')).toMatchObject({
      equipos_jugador: [DEMO_TEAM_ID],
      roles: ['jugador'],
    });
    expect(d('miembros/demo-familiar1')).toMatchObject({
      jugadores_tutelados: ['p-alevin-a-01', `p-${DEMO_TEAM_ID}-01`],
      equipos_familiar: ['alevin-a', DEMO_TEAM_ID],
    });
    expect(d('miembros/demo-multirol')).toMatchObject({
      roles: ['coordinador', 'entrenador'],
      equipos_entrenador: ['juvenil-a'],
    });
    expect(d('miembros/demo-entrenador')).toMatchObject({ equipos_entrenador: [DEMO_TEAM_ID] });
    // Los vínculos son bidireccionales y todas las referencias existen.
    for (const [, persona] of en('personas').filter(([path]) => !path.includes('/privado/'))) {
      for (const f of persona.familiares_uids as string[]) {
        expect((d(`personas/${f}`).tutelados_uids as string[]).length).toBeGreaterThan(0);
      }
    }
  });

  it('calendario demo: 4 semanas de entrenamientos y partidos, con agenda y sin conflictos', () => {
    const entrenos = en('entrenamientos');
    // El partido ya jugado del equipo demo (Fase 7) tiene su propio test.
    const partidos = en('partidos').filter(([, p]) => p.estado === 'programado');
    const agenda = en('agenda');
    // NOW = lunes 15-sep-2025: 2 entrenamientos y 1 partido por equipo y semana.
    expect(entrenos).toHaveLength(4 * 4 * 2);
    expect(partidos).toHaveLength(4 * 4);
    expect(agenda).toHaveLength(entrenos.length + partidos.length + 1);
    for (const [path, e] of [...entrenos, ...partidos]) {
      const id = path.split('/').pop() ?? '';
      const tipo = path.includes('/partidos/') ? 'partido' : 'entrenamiento';
      expect(d(`agenda/${tipo}_${id}`)).toMatchObject({
        evento_uid: id,
        equipo_uid: e.equipo_uid,
        fecha_inicio: e.fecha_inicio,
      });
      expect(e.estado).toBe('programado');
      expect((e.fecha_inicio as Date) >= NOW).toBe(true);
    }
    const equipos = en('equipos')
      .filter(([, e]) => e.temporada_uid === TEMPORADA_ACTIVA)
      .map(
        ([path, e]) => ({ ...(e as object), uid: path.split('/').pop() ?? '' }) as EquipoConflictos,
      );
    const existentes = agenda.map(([, a]) => desdeAgenda(a as never));
    for (const evento of existentes) {
      expect(detectarConflictos(evento, existentes, { equipos })).toEqual([]);
    }
  });

  it('convocatoria demo publicada del primer partido, con jugador1 pendiente', () => {
    const [ruta, conv] = en('convocatorias')[0] ?? [];
    const id = ruta?.split('/').pop() ?? '';
    expect(conv).toMatchObject({
      estado: 'publicada',
      equipo_uid: DEMO_TEAM_ID,
      evento_tipo: 'partido',
    });
    expect(d(`partidos/${conv?.evento_uid as string}`)).toMatchObject({ convocatoria_uid: id });
    const respuestas = Object.entries(demo.docs).filter(([r]) =>
      r.includes(`/convocatorias/${id}/respuestas/`),
    );
    expect(respuestas).toHaveLength((conv?.jugadores_uids as string[]).length);
    expect(d(`convocatorias/${id}/respuestas/p-${DEMO_TEAM_ID}-01`)).toMatchObject({
      estado: 'pendiente',
    });
    expect(respuestas.filter(([, r]) => r.estado === 'confirmada')).toHaveLength(6);
  });

  it('calendario demo fuera de la temporada: se genera en sus últimas semanas', () => {
    const tarde = buildDemoDataset(new Date(2026, 10, 28, 10));
    const fechas = Object.entries(tarde.docs)
      .filter(
        ([path, e]) =>
          /\/(entrenamientos|partidos)\/[^/]+$/.test(path) && e.estado === 'programado',
      )
      .map(([, e]) => e.fecha_inicio as Date);
    expect(fechas.length).toBeGreaterThan(0);
    expect(fechas.every((f) => f <= new Date(2026, 5, 30, 23) && f >= new Date(2026, 5, 1))).toBe(
      true,
    );
  });

  it('una lesión en recuperación con seguimiento en el equipo demo', () => {
    expect(d('salud/demo-lesion-1')).toMatchObject({
      equipo_uid: DEMO_TEAM_ID,
      tipo: 'lesion',
      estado: 'en_recuperacion',
    });
    expect(en('salud/demo-lesion-1/seguimiento')).toHaveLength(2);
    // Su resumen de disponibilidad (BL-14): el seed no ejecuta la función que lo mantiene.
    const jugador = String(d('salud/demo-lesion-1')?.jugador_uid);
    expect(d(`disponibilidad/${jugador}`)).toMatchObject({
      jugador_uid: jugador,
      lesion_activa: true,
    });
  });

  it('partido jugado del equipo demo: acta cerrada con estadísticas y sanción del dominio', () => {
    const [ruta, jugado] = en('partidos').find(([, x]) => x.acta_cerrada === true) ?? [];
    const id = ruta?.split('/').pop() ?? '';
    // El sábado anterior al lunes del calendario (NOW = lunes 15-sep-2025).
    expect(id).toBe(`par-${DEMO_TEAM_ID}-20250913`);
    expect(jugado).toMatchObject({
      estado: 'finalizado',
      marcador: { propio: 2, rival: 1 },
      asistencia_validada: true,
      acta_cerrada_por: 'p-entrenador',
    });
    expect(
      (jugado?.alineacion as { es_titular: boolean }[]).filter((x) => x.es_titular),
    ).toHaveLength(11);
    expect(en(`partidos/${id}/incidencias`)).toHaveLength(10);
    expect(en(`partidos/${id}/estadisticas_jugador`)).toHaveLength(15);
    expect(d(`partidos/${id}/estadisticas_jugador/p-${DEMO_TEAM_ID}-11`)).toMatchObject({
      goles: 1,
      asistencias: 1,
      minutos: 90,
    });
    expect(d(`partidos/${id}/estadisticas_jugador/p-${DEMO_TEAM_ID}-14`)).toMatchObject({
      titular: false,
      goles: 1,
      minutos: 30,
    });
    expect(d(`partidos/${id}/estadisticas_jugador/p-${DEMO_TEAM_ID}-04`)).toMatchObject({
      rojas: 1,
      minutos: 85,
    });
    expect(d(`sanciones/${id}_p-${DEMO_TEAM_ID}-04_roja`)).toMatchObject({
      equipo_uid: DEMO_TEAM_ID,
      partidos_restantes: 1,
      origen_partido_uid: id,
    });
    // El lesionado (5) no juega.
    expect(d(`partidos/${id}/estadisticas_jugador/p-${DEMO_TEAM_ID}-05`)).toBeUndefined();
  });

  it('documentos médicos con su PDF: uno caducado y otro a punto de caducar', () => {
    const docs = en('documentos_medicos');
    expect(docs).toHaveLength(3);
    const estados = docs.map(([, x]) => estadoCaducidad(x.caduca_en as Date, NOW).estado);
    expect(estados.sort()).toEqual(['caduca_pronto', 'caducado', 'vigente']);
    for (const [ruta, x] of docs) {
      const id = ruta.split('/').pop() ?? '';
      expect(x.storage_path).toBe(`clubs/${DEMO_CLUB_ID}/medico/${String(x.jugador_uid)}/${id}`);
      const fichero = demo.files?.[String(x.storage_path)];
      expect(fichero?.contentType).toBe('application/pdf');
      expect(fichero?.contenido.startsWith('%PDF-1.4\n')).toBe(true);
      expect(fichero?.contenido.endsWith('%%EOF\n')).toBe(true);
      expect(x.tamano_bytes).toBe(fichero?.contenido.length);
      // Lo subió la familia del jugador o la coordinación.
      const familia = d(`personas/${String(x.jugador_uid)}`).familiares_uids as string[];
      expect([...familia, 'p-coordinador']).toContain(x.subido_por);
    }
  });

  it('el PDF demo es ASCII y tiene la tabla de referencias bien calculada', () => {
    const pdf = pdfDemo('Autorización (torneo) \\ ñ');
    expect(/^[\n\x20-\x7e]*$/.test(pdf)).toBe(true);
    expect(pdf).toContain('(Autorizacion \\(torneo\\) \\\\ n)');
    const inicio = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    expect(pdf.slice(inicio).startsWith('xref\n0 6\n')).toBe(true);
    const offsets = [...pdf.slice(inicio).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) =>
      Number(m[1]),
    );
    expect(offsets).toHaveLength(5);
    offsets.forEach((o, i) => expect(pdf.slice(o).startsWith(`${i + 1} 0 obj\n`)).toBe(true));
  });

  it('es determinista (repetir el seed deja el mismo estado)', () => {
    expect(JSON.stringify(buildDemoDataset(NOW))).toBe(JSON.stringify(demo));
  });
});

/** Actividad de `backfill-demo-activity` (Fase 8) encima del seed, a fecha `NOW`. */
const actividad = actividadDemo(demo.docs, { now: NOW });
const todo = { ...demo.docs, ...actividad.docs };
const deTodo = (prefix: string) =>
  Object.entries(todo).filter(([ruta]) => ruta.startsWith(`clubs/${DEMO_CLUB_ID}/${prefix}`));
const jugador = (n: number) => `p-${DEMO_TEAM_ID}-${String(n).padStart(2, '0')}`;

function eventosDemo() {
  const lista = <T>(coleccion: string) =>
    deTodo(`${coleccion}/`)
      .filter(([ruta, x]) => ruta.split('/').length === 4 && x.equipo_uid === DEMO_TEAM_ID)
      .map(([ruta, x]) => ({ ...x, uid: ruta.split('/').pop() ?? '' }) as T);
  return eventosConAsistencia(lista<Entrenamiento>('entrenamientos'), lista<Partido>('partidos'));
}

describe('actividad demo (backfill-demo-activity, puro)', () => {
  it('30 días: entrenamientos con su lista y 4 partidos jugados contando el del seed', () => {
    const entrenos = deTodo('entrenamientos/').filter(
      ([ruta, x]) => ruta.split('/').length === 4 && x.estado === 'finalizado',
    );
    // Martes y jueves entre el 16-ago y el 14-sep de 2025.
    expect(entrenos.map(([ruta]) => ruta.split('-').pop())).toEqual([
      '20250819',
      '20250821',
      '20250826',
      '20250828',
      '20250902',
      '20250904',
      '20250909',
      '20250911',
    ]);
    for (const [ruta, x] of entrenos) {
      const lista = x.asistencia_resumen as Record<string, string>;
      expect(Object.keys(lista)).toHaveLength(18);
      for (const [j, estado] of Object.entries(lista)) {
        expect(todo[`${ruta}/asistencia/${j}`]).toMatchObject({ estado });
      }
    }
    const jugados = deTodo('partidos/').filter(
      ([ruta, x]) => ruta.split('/').length === 4 && x.acta_cerrada === true,
    );
    expect(jugados).toHaveLength(PARTIDOS_DEMO);
    expect(actividad.resumen).toMatchObject({ entrenamientos: 8, partidos: 3, sanciones: 0 });
  });

  it('cada partido generado es coherente: marcador, convocatoria, estadísticas y agenda', () => {
    const generados = Object.entries(actividad.docs).filter(
      ([ruta]) => ruta.split('/').length === 4 && ruta.includes('/partidos/'),
    );
    expect(generados.map(([ruta]) => ruta.split('-').pop())).toEqual([
      '20250823',
      '20250830',
      '20250906',
    ]);
    for (const [ruta, x] of generados) {
      const id = ruta.split('/').pop() ?? '';
      const incidencias = deTodo(`partidos/${id}/incidencias/`).map(
        ([r, i]) => ({ ...i, uid: r.split('/').pop() }) as unknown as IncidenciaPartido,
      );
      expect(x.marcador).toEqual(marcador(incidencias));
      expect(x).toMatchObject({ estado: 'finalizado', asistencia_validada: true });
      const alineacion = x.alineacion as { es_titular: boolean }[];
      expect(alineacion.filter((a) => a.es_titular)).toHaveLength(11);
      expect(deTodo(`partidos/${id}/estadisticas_jugador/`)).toHaveLength(alineacion.length);
      expect(todo[p(`convocatorias/partido_${id}`)]).toMatchObject({ estado: 'cerrada' });
      expect(todo[p(`agenda/partido_${id}`)]).toMatchObject({ cancelado: false });
      // El lesionado (5, desde el 5-sep) no está convocado después de lesionarse.
      const respuesta = todo[p(`convocatorias/partido_${id}/respuestas/${jugador(5)}`)];
      if (id.endsWith('20250906')) expect(respuesta).toBeUndefined();
      else expect(respuesta).toMatchObject({ estado: expect.any(String) });
    }
  });

  it('perfiles: jugador1 asiste casi siempre, jugador2 falta (< 60 %) y el 5 está lesionado', () => {
    const ultimos30 = eventosEntre(eventosDemo(), sumarDias(NOW, -30), NOW);
    expect(conteoAsistencia(ultimos30, jugador(1)).tasa).toBeGreaterThanOrEqual(0.8);
    expect(conteoAsistencia(ultimos30, jugador(2)).tasa).toBeLessThan(0.6);
    const recientes = eventosEntre(ultimos30, sumarDias(NOW, -9), NOW);
    expect(recientes.length).toBeGreaterThan(0);
    for (const e of recientes) expect(e.resumen[jugador(5)]).not.toBe('presente');
  });

  it('bienestar: hay formularios de todo el periodo, no todos, y el ACWR de jugador1 tiene datos', () => {
    const formularios = deTodo('bienestar/');
    expect(formularios.length).toBe(actividad.resumen.bienestar);
    const posts = formularios
      .map(([, x]) => x)
      .filter((x) => x.fase === 'post' && x.jugador_uid === jugador(1))
      .map((x) => x as { rpe: number; duracion_min: number; fecha: Date });
    expect(acwr(posts, NOW).ratio).not.toBeNull();
    // Del partido del seed también hay formularios (y alguno pendiente en el conjunto).
    expect(formularios.some(([ruta]) => ruta.includes(`par-${DEMO_TEAM_ID}-20250913_`))).toBe(true);
    const presencias = eventosDemo().reduce(
      (t, e) => t + Object.values(e.resumen).filter((x) => x === 'presente').length,
      0,
    );
    expect(formularios.length).toBeLessThan(presencias * 2);
  });

  it('no pisa ningún documento del seed y es determinista', () => {
    expect(Object.keys(actividad.docs).filter((ruta) => ruta in demo.docs)).toEqual([]);
    expect(JSON.stringify(actividadDemo(demo.docs, { now: NOW }))).toBe(JSON.stringify(actividad));
  });

  it('otro equipo (alevín, F7): sus partidos y su propia lesión en seguimiento', () => {
    const alevin = actividadDemo(demo.docs, { now: NOW, equipoUid: 'alevin-a' });
    expect(alevin.resumen.partidos).toBe(PARTIDOS_DEMO);
    expect(alevin.docs[p('salud/lesion-demo-alevin-a')]).toMatchObject({
      estado: 'en_recuperacion',
      jugador_uid: 'p-alevin-a-05',
    });
    expect(alevin.docs[p('disponibilidad/p-alevin-a-05')]).toMatchObject({ lesion_activa: true });
    const partido = Object.entries(alevin.docs).find(
      ([ruta]) => ruta.split('/').length === 4 && ruta.includes('/partidos/'),
    )?.[1];
    expect(partido).toMatchObject({
      sistema_juego_uid: 'predef-f7-1-3-2-1',
      configuracion: { partes: 2, minutos_por_parte: 25 },
    });
    expect(() => actividadDemo(demo.docs, { now: NOW, equipoUid: 'no-existe' })).toThrow();
  });
});

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seed(env, demo.docs);
});
afterAll(async () => {
  await env.cleanup();
});

describe('dataset del Club Demo contra las reglas', () => {
  it('el coordinador (y el multirol) gestionan el club', async () => {
    await assertSucceeds(getDocs(collection(dbAs(env, 'demo-coordinador'), p('personas'))));
    await assertSucceeds(getDocs(collection(dbAs(env, 'demo-multirol'), p('miembros'))));
    await assertSucceeds(
      getDoc(doc(dbAs(env, 'demo-coordinador'), p('personas/p-juvenil-a-03/privado/datos'))),
    );
  });

  it('el staff del equipo demo lee los datos privados de sus jugadores, no de otros', async () => {
    for (const uid of ['demo-entrenador', 'demo-ayudante']) {
      await assertSucceeds(
        getDoc(doc(dbAs(env, uid), p(`personas/p-${DEMO_TEAM_ID}-03/privado/datos`))),
      );
      await assertFails(getDoc(doc(dbAs(env, uid), p('personas/p-juvenil-a-03/privado/datos'))));
    }
  });

  it('familiar1 ve a sus dos tutelados, nunca a otras familias', async () => {
    const db = dbAs(env, 'demo-familiar1');
    await assertSucceeds(getDoc(doc(db, p(`personas/p-${DEMO_TEAM_ID}-01/privado/datos`))));
    await assertSucceeds(getDoc(doc(db, p('personas/p-alevin-a-01/privado/datos'))));
    await assertFails(getDoc(doc(db, p(`personas/p-${DEMO_TEAM_ID}-02/privado/datos`))));
    await assertFails(getDoc(doc(db, p('personas/p-familiar2'))));
  });

  it('jugador1 lee su equipo pero no la gestión del club', async () => {
    const db = dbAs(env, 'demo-jugador1');
    await assertSucceeds(getDoc(doc(db, p(`equipos/${DEMO_TEAM_ID}`))));
    await assertSucceeds(getDoc(doc(db, p(`personas/p-${DEMO_TEAM_ID}-01/privado/datos`))));
    await assertFails(getDocs(collection(db, p('miembros'))));
  });

  it('calendario: cada uno ve los eventos de sus equipos; la agenda, solo el staff', async () => {
    const entreno = `entrenamientos/ent-${DEMO_TEAM_ID}-20250916`;
    await assertSucceeds(getDoc(doc(dbAs(env, 'demo-jugador1'), p(entreno))));
    await assertSucceeds(getDoc(doc(dbAs(env, 'demo-familiar1'), p(entreno))));
    await assertFails(
      getDoc(doc(dbAs(env, 'demo-jugador1'), p('entrenamientos/ent-juvenil-a-20250916'))),
    );
    await assertSucceeds(
      getDoc(doc(dbAs(env, 'demo-entrenador'), p('agenda/entrenamiento_ent-juvenil-a-20250916'))),
    );
    await assertFails(
      getDoc(
        doc(dbAs(env, 'demo-jugador1'), p(`agenda/entrenamiento_ent-${DEMO_TEAM_ID}-20250916`)),
      ),
    );
  });

  it('jugador1 confirma la convocatoria demo; el entrenador ve las respuestas', async () => {
    const [ruta, conv] = en('convocatorias')[0] ?? [];
    const id = ruta?.split('/').pop() ?? '';
    // Las reglas comparan el cierre con la hora real: se abre para el test.
    await seed(env, {
      [p(`convocatorias/${id}`)]: {
        ...conv,
        cierre_respuestas_en: new Date(Date.now() + 86_400_000),
      },
    });
    const resp = p(`convocatorias/${id}/respuestas/p-${DEMO_TEAM_ID}-01`);
    await assertSucceeds(
      updateDoc(doc(dbAs(env, 'demo-jugador1'), resp), {
        estado: 'confirmada',
        respondido_por: `p-${DEMO_TEAM_ID}-01`,
        respondido_en: serverTimestamp(),
        ...auditUpdate('demo-jugador1'),
      }),
    );
    await assertSucceeds(
      getDocs(collection(dbAs(env, 'demo-entrenador'), p(`convocatorias/${id}/respuestas`))),
    );
    await assertFails(
      getDocs(collection(dbAs(env, 'demo-jugador2'), p(`convocatorias/${id}/respuestas`))),
    );
  });

  it('documentos médicos: familiar1 y el entrenador ven los de jugador1; familiar2 no', async () => {
    const jugador1 = `p-${DEMO_TEAM_ID}-01`;
    const deJugador1 = (uid: string) =>
      getDocs(
        query(
          collection(dbAs(env, uid), p('documentos_medicos')),
          where('jugador_uid', '==', jugador1),
          where('eliminado_en', '==', null),
        ),
      );
    for (const uid of ['demo-familiar1', 'demo-jugador1', 'demo-entrenador', 'demo-coordinador']) {
      await assertSucceeds(deJugador1(uid));
    }
    for (const uid of ['demo-familiar2', 'demo-ayudante', 'demo-jugador2']) {
      await assertFails(deJugador1(uid));
    }
  });

  it('salud: el entrenador y la familia del lesionado ven su lesión; otra familia no', async () => {
    await assertSucceeds(getDoc(doc(dbAs(env, 'demo-entrenador'), p('salud/demo-lesion-1'))));
    await assertSucceeds(
      getDocs(collection(dbAs(env, 'demo-entrenador'), p('salud/demo-lesion-1/seguimiento'))),
    );
    await assertFails(getDoc(doc(dbAs(env, 'demo-familiar2'), p('salud/demo-lesion-1'))));
  });

  it('estadísticas con la actividad demo: cada rol lee lo suyo (Fase 8)', async () => {
    await seed(env, actividad.docs);
    const jugador1 = dbAs(env, 'demo-jugador1');
    const partido = p(`partidos/par-${DEMO_TEAM_ID}-20250906`);
    // Eventos del equipo con su resumen; estadísticas propias, no las de un compañero.
    await assertSucceeds(
      getDocs(
        query(
          collection(jugador1, p('entrenamientos')),
          where('equipo_uid', '==', DEMO_TEAM_ID),
          where('eliminado_en', '==', null),
          where('fecha_inicio', '>=', sumarDias(NOW, -30)),
        ),
      ),
    );
    await assertSucceeds(getDoc(doc(jugador1, `${partido}/estadisticas_jugador/${jugador(1)}`)));
    await assertFails(getDoc(doc(jugador1, `${partido}/estadisticas_jugador/${jugador(3)}`)));
    // Su bienestar por equipo y jugador; el del equipo entero, no.
    const bienestar = (uid: string, jugadorUid?: string) =>
      getDocs(
        query(
          collection(dbAs(env, uid), p('bienestar')),
          where('equipo_uid', '==', DEMO_TEAM_ID),
          ...(jugadorUid ? [where('jugador_uid', '==', jugadorUid)] : []),
          where('eliminado_en', '==', null),
          where('fecha', '>=', sumarDias(NOW, -30)),
        ),
      );
    await assertSucceeds(bienestar('demo-jugador1', jugador(1)));
    await assertSucceeds(bienestar('demo-familiar1', jugador(1)));
    await assertFails(bienestar('demo-jugador1'));
    await assertSucceeds(bienestar('demo-entrenador'));
    // El staff lista las estadísticas del partido; el coordinador cuenta los formularios.
    await assertSucceeds(
      getDocs(collection(dbAs(env, 'demo-ayudante'), `${partido}/estadisticas_jugador`)),
    );
    const cuenta = await getCountFromServer(
      query(
        collection(dbAs(env, 'demo-coordinador'), p('bienestar')),
        where('eliminado_en', '==', null),
        where('equipo_uid', '==', DEMO_TEAM_ID),
        where('fecha', '>=', sumarDias(NOW, -30)),
        where('fecha', '<=', NOW),
      ),
    );
    expect(cuenta.data().count).toBe(actividad.resumen.bienestar);
  });

  it('la temporada anterior está cerrada: sus equipos son de solo lectura', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, 'demo-coordinador'), p(`equipos/${TEMPORADA_ANTERIOR}--alevin-a`)), {
        nombre: 'Otro',
        ...auditUpdate('demo-coordinador'),
      }),
    );
  });

  it('init-firestore: el coordinador inicial administra su club', async () => {
    const init = buildInitDataset(NOW);
    await seed(env, init.docs);
    const [coordinador] = init.users;
    expect(coordinador?.email).toBe(INIT_EMAIL);
    const db = dbAs(env, coordinador?.uid ?? '');
    await assertSucceeds(getDoc(doc(db, `clubs/${INIT_CLUB_ID}`)));
    await assertSucceeds(getDocs(collection(db, `clubs/${INIT_CLUB_ID}/sistemas_juego`)));
    expect(init.docs[`clubs/${INIT_CLUB_ID}/temporadas/2025-26`]).toMatchObject({
      es_activa: true,
    });
  });
});
