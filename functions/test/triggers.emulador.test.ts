import { describe, expect, it } from 'vitest';

import { alActualizarEquipo, alCrearSalud, alEscribirSolicitud } from '../src/triggers/club';
import { alEscribirConvocatoria, alEscribirRespuesta } from '../src/triggers/convocatorias';
import { alEscribirSalud } from '../src/triggers/disponibilidad';
import { alActualizarEvento, alCrearIncidencia } from '../src/triggers/eventos';
import {
  baseDatos,
  bandeja,
  contexto,
  hayEmulador,
  montarClub,
  pushFalso,
  pushesDe,
  ts,
  type Club,
} from './emulador';

const db = hayEmulador ? baseDatos() : (null as never);

const convocatoria = (extra: Record<string, unknown> = {}) => ({
  equipo_uid: 'eq-1',
  evento_tipo: 'partido',
  evento_uid: 'p1',
  titulo: 'CD Rival',
  fecha_evento: ts('2026-12-06T10:00:00Z'),
  estado: 'publicada',
  jugadores_uids: ['p-ana', 'p-ben'],
  jugadores_externos_uids: [],
  notificacion_fallida_uids: [],
  actualizado_por: 'nadie',
  ...extra,
});

async function partido(c: Club, extra: Record<string, unknown> = {}) {
  const datos = {
    equipo_uid: 'eq-1',
    rival: 'CD Rival',
    fecha_inicio: ts('2026-12-06T10:00:00Z'),
    lugar: 'Campo 1',
    estado: 'programado',
    acta_cerrada: false,
    marcador: { propio: 0, rival: 0 },
    cambio_importante_en: null,
    ...extra,
  };
  await db.doc(`clubs/${c.club}/partidos/p1`).set(datos);
  return datos;
}

describe.skipIf(!hayEmulador)('triggers de convocatorias (emulador)', () => {
  it('publicar: una notificación por jugador (con acciones) al jugador y su familia', async () => {
    const c = await montarClub(db);
    const push = pushFalso();
    const despues = convocatoria({ actualizado_por: c.u.ent });
    await db.doc(`clubs/${c.club}/convocatorias/partido_p1`).set(despues);
    await alEscribirConvocatoria(contexto(db, push), {
      clubUid: c.club,
      convUid: 'partido_p1',
      antes: convocatoria({ estado: 'borrador' }),
      despues,
      eventoId: 'ev1',
    });

    expect((await bandeja(db, c.u.ana)).map((n) => n.tipo)).toEqual(['convocatoria_publicada']);
    const madre = await bandeja(db, c.u.madre);
    expect(madre.map((n) => (n.params as Record<string, unknown>).jugador).sort()).toEqual([
      'Ana Pérez',
      'Ben Ruiz',
    ]);
    expect(await bandeja(db, c.u.bloq)).toEqual([]);
    expect(await bandeja(db, c.u.ent)).toEqual([]);
    const [m] = pushesDe(push, c.u.ana);
    expect(m).toMatchObject({
      title: 'Nueva convocatoria · Ana Pérez',
      categoryId: 'convocatoria',
      data: { jugador_uid: 'p-ana', ref_tipo: 'convocatoria', ref_uid: 'partido_p1' },
    });

    // Todos recibieron algún push: nadie queda como «no se pudo notificar».
    const conv = await db.doc(`clubs/${c.club}/convocatorias/partido_p1`).get();
    expect(conv.get('notificacion_fallida_uids')).toEqual([]);
  });

  it('marca como no notificados a los jugadores sin ningún dispositivo', async () => {
    const c = await montarClub(db);
    await db.doc(`users/${c.u.madre}/dispositivos/d1`).delete();
    const despues = convocatoria();
    await db.doc(`clubs/${c.club}/convocatorias/partido_p1`).set(despues);
    await alEscribirConvocatoria(contexto(db, pushFalso()), {
      clubUid: c.club,
      convUid: 'partido_p1',
      antes: undefined,
      despues,
      eventoId: 'ev1',
    });
    const conv = await db.doc(`clubs/${c.club}/convocatorias/partido_p1`).get();
    expect(conv.get('notificacion_fallida_uids')).toEqual(['p-ben']);
  });

  it('cancelar la convocatoria de un evento cancelado no repite el aviso', async () => {
    const c = await montarClub(db);
    await partido(c, { estado: 'cancelado' });
    const push = pushFalso();
    await alEscribirConvocatoria(contexto(db, push), {
      clubUid: c.club,
      convUid: 'partido_p1',
      antes: convocatoria(),
      despues: convocatoria({ estado: 'cancelada' }),
      eventoId: 'ev2',
    });
    expect(push.enviados).toEqual([]);

    await partido(c);
    await alEscribirConvocatoria(contexto(db, push), {
      clubUid: c.club,
      convUid: 'partido_p1',
      antes: convocatoria(),
      despues: convocatoria({ estado: 'cancelada' }),
      eventoId: 'ev3',
    });
    expect((await bandeja(db, c.u.ana)).map((n) => n.tipo)).toEqual(['convocatoria_cancelada']);
  });

  it('cada respuesta del jugador o su familia avisa a los entrenadores', async () => {
    const c = await montarClub(db);
    await db.doc(`clubs/${c.club}/convocatorias/partido_p1`).set(convocatoria());
    const push = pushFalso();
    await alEscribirRespuesta(contexto(db, push), {
      clubUid: c.club,
      convUid: 'partido_p1',
      jugadorUid: 'p-ben',
      antes: { estado: 'pendiente' },
      despues: { estado: 'rechazada', respondido_por: 'p-madre', actualizado_por: c.u.madre },
      eventoId: 'ev4',
    });
    const [n] = await bandeja(db, c.u.ent);
    expect(n).toMatchObject({
      tipo: 'respuesta_convocatoria',
      cuerpo_key: 'push.respuesta_convocatoria.rechazada',
    });
    expect(pushesDe(push, c.u.ent)[0]?.title).toBe('Respuesta de Ben Ruiz');
    expect(await bandeja(db, c.u.ayu)).toEqual([]);
    expect(await bandeja(db, c.u.madre)).toEqual([]);
  });
});

describe.skipIf(!hayEmulador)('triggers de eventos (emulador)', () => {
  it('cambio de última hora: alta prioridad a staff, jugadores y familias', async () => {
    const c = await montarClub(db);
    const antes = await partido(c);
    const despues = {
      ...antes,
      lugar: 'Campo 3',
      cambio_importante_en: ts('2026-12-03T09:00:00Z'),
      actualizado_por: c.u.ent,
    };
    const push = pushFalso();
    await alActualizarEvento(contexto(db, push), {
      clubUid: c.club,
      tipo: 'partido',
      eventoUid: 'p1',
      antes,
      despues,
      eventoId: 'ev5',
    });
    for (const uid of [c.u.ana, c.u.madre, c.u.ayu]) {
      expect((await bandeja(db, uid)).map((n) => n.tipo)).toEqual(['cambio_evento']);
    }
    expect(await bandeja(db, c.u.ent)).toEqual([]);
    expect(pushesDe(push, c.u.ana)[0]).toMatchObject({ channelId: 'urgente', priority: 'high' });
    expect(pushesDe(push, c.u.ana)[0]?.body).toMatch(/^vs CD Rival: ahora el .* en Campo 3\.$/);
  });

  it('cancelar un entrenamiento avisa a los convocados de su convocatoria', async () => {
    const c = await montarClub(db);
    await db
      .doc(`clubs/${c.club}/convocatorias/entrenamiento_e1`)
      .set(
        convocatoria({ evento_tipo: 'entrenamiento', evento_uid: 'e1', jugadores_uids: ['p-ana'] }),
      );
    const antes = { equipo_uid: 'eq-1', titulo: 'Técnica', estado: 'programado' };
    const push = pushFalso();
    await alActualizarEvento(contexto(db, push), {
      clubUid: c.club,
      tipo: 'entrenamiento',
      eventoUid: 'e1',
      antes,
      despues: { ...antes, estado: 'cancelado' },
      eventoId: 'ev6',
    });
    expect((await bandeja(db, c.u.ana)).map((n) => n.tipo)).toEqual(['evento_cancelado']);
    // La madre tutela a Ana: también se entera (una sola vez).
    expect(await bandeja(db, c.u.madre)).toHaveLength(1);
    expect(pushesDe(push, c.u.madre)).toHaveLength(1);
  });

  it('una serie cancelada de una vez: un solo aviso por destinatario (BL-11)', async () => {
    const c = await montarClub(db);
    const push = pushFalso();
    const marca = { desde_uid: 'e1', desde: ts('2026-12-08T17:00:00Z'), total: 3 };
    for (const [uid, dia] of [
      ['e1', '08'],
      ['e1-002', '15'],
      ['e1-003', '22'],
    ] as const) {
      const antes = {
        equipo_uid: 'eq-1',
        titulo: 'Técnica',
        estado: 'programado',
        fecha_inicio: ts(`2026-12-${dia}T17:00:00Z`),
        lugar: 'Campo 1',
      };
      await alActualizarEvento(contexto(db, push), {
        clubUid: c.club,
        tipo: 'entrenamiento',
        eventoUid: uid,
        antes,
        despues: {
          ...antes,
          estado: 'cancelado',
          cancelacion_serie: marca,
          actualizado_por: c.u.ent,
        },
        eventoId: `ev-${uid}`,
      });
    }
    for (const uid of [c.u.ana, c.u.madre, c.u.ayu]) {
      const avisos = await bandeja(db, uid);
      expect(avisos).toHaveLength(1);
      expect(avisos[0]).toMatchObject({
        tipo: 'evento_cancelado',
        titulo_key: 'push.evento_cancelado.tituloSerie',
        cuerpo_key: 'push.evento_cancelado.serie',
        params: { evento_tipo: 'entrenamiento', titulo: 'Técnica', total: 3 },
        ref: { tipo: 'entrenamiento', uid: 'e1' },
        prioridad: 'alta',
      });
      expect(pushesDe(push, uid)).toHaveLength(1);
    }
    expect(pushesDe(push, c.u.ana)[0]).toMatchObject({
      title: 'Entrenamientos cancelados',
      priority: 'high',
    });
    expect(pushesDe(push, c.u.ana)[0]?.body).toMatch(/^Técnica: 3 sesiones canceladas desde el /);
    // Quien canceló no se avisa a sí mismo.
    expect(await bandeja(db, c.u.ent)).toEqual([]);
  });

  it('inicio, gol y acta cerrada llegan a los seguidores con la preferencia partidos', async () => {
    const c = await montarClub(db);
    await db.doc(`users/${c.u.madre}`).update({ preferencias_notificacion: { partidos: false } });
    const antes = await partido(c);
    const push = pushFalso();
    const ctx = contexto(db, push);
    await alActualizarEvento(ctx, {
      clubUid: c.club,
      tipo: 'partido',
      eventoUid: 'p1',
      antes,
      despues: { ...antes, estado: 'en_curso' },
      eventoId: 'ev7',
    });
    await db.doc(`clubs/${c.club}/partidos/p1`).update({ marcador: { propio: 1, rival: 0 } });
    await alCrearIncidencia(ctx, {
      clubUid: c.club,
      partidoUid: 'p1',
      incidenciaUid: 'i1',
      incidencia: { tipo: 'gol', equipo: 'propio', minuto: 23 },
    });
    await alCrearIncidencia(ctx, {
      clubUid: c.club,
      partidoUid: 'p1',
      incidenciaUid: 'i2',
      incidencia: { tipo: 'tarjeta_amarilla', equipo: 'propio', minuto: 30 },
    });
    await alActualizarEvento(ctx, {
      clubUid: c.club,
      tipo: 'partido',
      eventoUid: 'p1',
      antes: { ...antes, estado: 'finalizado' },
      despues: {
        ...antes,
        estado: 'finalizado',
        acta_cerrada: true,
        marcador: { propio: 1, rival: 0 },
      },
      eventoId: 'ev8',
    });
    expect((await bandeja(db, c.u.ana)).map((n) => n.tipo).sort()).toEqual([
      'acta_cerrada',
      'gol',
      'inicio_partido',
    ]);
    expect(pushesDe(push, c.u.ana).map((m) => m.title)).toContain('¡Gol! 1-0');
    expect(await bandeja(db, c.u.madre)).toEqual([]);
    expect(await bandeja(db, c.u.ent)).toEqual([]);
  });
});

describe.skipIf(!hayEmulador)('triggers del club (emulador)', () => {
  it('altas y bajas en un equipo de la temporada activa', async () => {
    const c = await montarClub(db);
    const antes = { nombre: 'Alevín A', temporada_uid: '2026-2027', jugadores_uids: ['p-ana'] };
    const push = pushFalso();
    await alActualizarEquipo(contexto(db, push), {
      clubUid: c.club,
      equipoUid: 'eq-1',
      antes,
      despues: { ...antes, jugadores_uids: ['p-ben'], actualizado_por: c.u.coord },
      eventoId: 'ev9',
    });
    expect((await bandeja(db, c.u.ana)).map((n) => n.tipo)).toEqual(['baja_equipo']);
    expect((await bandeja(db, c.u.madre)).map((n) => n.tipo).sort()).toEqual([
      'asignacion_equipo',
      'baja_equipo',
    ]);
    expect(await bandeja(db, c.u.ent)).toHaveLength(2);
    expect(await bandeja(db, c.u.ayu)).toEqual([]);

    // Otra temporada: nada.
    const otra = { ...antes, temporada_uid: '2025-2026' };
    const push2 = pushFalso();
    await alActualizarEquipo(contexto(db, push2), {
      clubUid: c.club,
      equipoUid: 'eq-1',
      antes: otra,
      despues: { ...otra, jugadores_uids: [] },
      eventoId: 'ev10',
    });
    expect(push2.enviados).toEqual([]);
  });

  it('un registro de salud avisa a entrenadores y coordinadores, no a su autor', async () => {
    const c = await montarClub(db);
    const push = pushFalso();
    await alCrearSalud(contexto(db, push), {
      clubUid: c.club,
      saludUid: 's1',
      salud: { jugador_uid: 'p-ana', equipo_uid: 'eq-1', tipo: 'lesion', creado_por: c.u.ayu },
    });
    expect((await bandeja(db, c.u.ent)).map((n) => n.tipo)).toEqual(['lesion']);
    expect(await bandeja(db, c.u.coord)).toHaveLength(1);
    expect(await bandeja(db, c.u.ayu)).toEqual([]);
    expect(await bandeja(db, c.u.ana)).toEqual([]);
    expect(pushesDe(push, c.u.ent)[0]).toMatchObject({
      title: 'Salud · Ana Pérez',
      body: 'Nueva lesión por revisar.',
    });
  });

  it('una solicitud pendiente avisa a los coordinadores (y reenviada, otra vez)', async () => {
    const c = await montarClub(db);
    const push = pushFalso();
    const ctx = contexto(db, push);
    const solicitud = { estado: 'pendiente', nombre: 'Leo Gil', email: 'leo@test.com' };
    await alEscribirSolicitud(ctx, {
      clubUid: c.club,
      solicitudUid: 'leo',
      antes: undefined,
      despues: solicitud,
      eventoId: 'ev11',
    });
    await alEscribirSolicitud(ctx, {
      clubUid: c.club,
      solicitudUid: 'leo',
      antes: solicitud,
      despues: { ...solicitud, mensaje: 'hola' },
      eventoId: 'ev12',
    });
    await alEscribirSolicitud(ctx, {
      clubUid: c.club,
      solicitudUid: 'leo',
      antes: { ...solicitud, estado: 'rechazada' },
      despues: solicitud,
      eventoId: 'ev13',
    });
    expect(await bandeja(db, c.u.coord)).toHaveLength(2);
    expect(pushesDe(push, c.u.coord)[0]?.body).toContain('Leo Gil');
    expect(await bandeja(db, c.u.ent)).toEqual([]);
  });
});

describe.skipIf(!hayEmulador)('disponibilidad de los jugadores (BL-14, emulador)', () => {
  it('se recalcula con todas las incidencias del jugador al escribir una', async () => {
    const c = await montarClub(db);
    const salud = (id: string) => db.doc(`clubs/${c.club}/salud/${id}`);
    const disponibilidad = async () =>
      (await db.doc(`clubs/${c.club}/disponibilidad/p-ana`).get()).data();
    const lesion = {
      jugador_uid: 'p-ana',
      equipo_uid: 'eq-1',
      tipo: 'lesion',
      zona: 'tobillo_der',
      gravedad: 'moderada',
      estado: 'activa',
      eliminado_en: null,
    };
    const escribir = async (
      id: string,
      antes: Record<string, unknown> | undefined,
      despues: Record<string, unknown>,
    ) => {
      await salud(id).set(despues);
      await alEscribirSalud({ db }, { clubUid: c.club, antes, despues });
    };

    // Una molestia no cuenta; una lesión, sí (solo el sí o el no: nada de la zona).
    await escribir('s0', undefined, { ...lesion, tipo: 'molestia' });
    expect(await disponibilidad()).toMatchObject({ jugador_uid: 'p-ana', lesion_activa: false });
    await escribir('s1', undefined, lesion);
    const d = await disponibilidad();
    expect(d).toMatchObject({ lesion_activa: true });
    expect(Object.keys(d ?? {}).sort()).toEqual(['actualizado_en', 'jugador_uid', 'lesion_activa']);

    // Otra lesión: con el alta de la primera sigue lesionada; con las dos, ya no.
    await escribir('s2', undefined, { ...lesion, estado: 'en_recuperacion' });
    await escribir('s1', lesion, { ...lesion, estado: 'alta' });
    expect(await disponibilidad()).toMatchObject({ lesion_activa: true });
    await escribir('s2', lesion, { ...lesion, eliminado_en: ts('2026-12-05T10:00:00Z') });
    expect(await disponibilidad()).toMatchObject({ lesion_activa: false });
    // La de otro jugador no la toca.
    expect((await db.doc(`clubs/${c.club}/disponibilidad/p-ben`).get()).exists).toBe(false);
  });
});
