import { Timestamp } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';

import { avisarCaducidades } from '../src/scheduled/caducidad';
import { procesarRecibos } from '../src/scheduled/recibos';
import { enviarRecordatorios } from '../src/scheduled/recordatorios';
import {
  baseDatos,
  bandeja,
  contexto,
  hayEmulador,
  montarClub,
  pushesDe,
  pushFalso,
} from './emulador';

const db = hayEmulador ? baseDatos() : (null as never);
const MIN = 60_000;
const en = (base: Date, minutos: number) => Timestamp.fromMillis(base.getTime() + minutos * MIN);

/**
 * Las consultas de los recordatorios son de grupo de colecciones (todos los clubes): cada test
 * usa un instante propio, lejos de las fechas de los demás ficheros.
 */
describe.skipIf(!hayEmulador)('recordatorios (emulador)', () => {
  it('convocatoria: 24 h antes, a los pendientes y sus familias, una sola vez', async () => {
    const ahora = new Date('2031-03-10T08:00:00Z');
    const c = await montarClub(db);
    const conv = db.doc(`clubs/${c.club}/convocatorias/partido_p1`);
    await conv.set({
      equipo_uid: 'eq-1',
      evento_tipo: 'partido',
      evento_uid: 'p1',
      titulo: 'CD Rival',
      estado: 'publicada',
      fecha_evento: en(ahora, 24 * 60 - 10),
      cierre_respuestas_en: null,
      jugadores_uids: ['p-ana', 'p-ben'],
    });
    await conv.collection('respuestas').doc('p-ana').set({ estado: 'pendiente' });
    await conv.collection('respuestas').doc('p-ben').set({ estado: 'confirmada' });
    // Otra convocatoria con las respuestas ya cerradas: sin recordatorio.
    const cerrada = db.doc(`clubs/${c.club}/convocatorias/partido_p2`);
    await cerrada.set({
      estado: 'publicada',
      fecha_evento: en(ahora, 24 * 60 - 20),
      cierre_respuestas_en: en(ahora, -5),
      jugadores_uids: ['p-ana'],
    });
    await cerrada.collection('respuestas').doc('p-ana').set({ estado: 'pendiente' });

    const push = pushFalso();
    await enviarRecordatorios(contexto(db, push), ahora);
    await enviarRecordatorios(contexto(db, push), new Date(ahora.getTime() + 15 * MIN));

    const ana = await bandeja(db, c.u.ana);
    expect(ana.map((n) => n.id)).toEqual(['recordatorio_convocatoria_partido_p1_p-ana']);
    expect(await bandeja(db, c.u.madre)).toHaveLength(1);
    expect(push.enviados.filter((m) => m.data.club_uid === c.club)).toHaveLength(2);
    expect(push.enviados.find((m) => m.data.club_uid === c.club)?.categoryId).toBe('convocatoria');
  });

  it('bienestar: previo 2 h antes y posterior 1 h tras el final, a quien no lo ha rellenado', async () => {
    const ahora = new Date('2031-05-20T16:00:00Z');
    const c = await montarClub(db);
    // Entrenamiento sin convocatoria (toda la plantilla); Ben ya rellenó el previo.
    await db.doc(`clubs/${c.club}/entrenamientos/e1`).set({
      equipo_uid: 'eq-1',
      titulo: 'Técnica',
      estado: 'programado',
      fecha_inicio: en(ahora, 2 * 60 - 5),
      fecha_fin: en(ahora, 3 * 60),
    });
    await db.doc(`clubs/${c.club}/bienestar/e1_p-ben_pre`).set({ jugador_uid: 'p-ben' });
    // Partido de 2×30 que acabó hace 65 minutos: solo los presentes.
    await db.doc(`clubs/${c.club}/partidos/p2`).set({
      equipo_uid: 'eq-1',
      rival: 'CD Rival',
      estado: 'finalizado',
      fecha_inicio: en(ahora, -65 - 90),
      configuracion: { partes: 2, minutos_por_parte: 30 },
      asistencia_resumen: { 'p-ana': 'ausente', 'p-ben': 'presente' },
    });
    // Cancelado: nada.
    await db.doc(`clubs/${c.club}/entrenamientos/e2`).set({
      equipo_uid: 'eq-1',
      titulo: 'Físico',
      estado: 'cancelado',
      fecha_inicio: en(ahora, 2 * 60 - 10),
      fecha_fin: en(ahora, 3 * 60),
    });

    await enviarRecordatorios(contexto(db, pushFalso()), ahora);

    expect((await bandeja(db, c.u.ana)).map((n) => n.id)).toEqual([
      'recordatorio_bienestar_pre_e1_p-ana',
    ]);
    expect((await bandeja(db, c.u.madre)).map((n) => n.id).sort()).toEqual([
      'recordatorio_bienestar_post_p2_p-ben',
      'recordatorio_bienestar_pre_e1_p-ana',
    ]);
    const post = (await bandeja(db, c.u.madre)).find((n) => String(n.id).includes('post'));
    expect(post).toMatchObject({
      titulo_key: 'push.recordatorio_bienestar.post',
      ref: { tipo: 'partido', uid: 'p2' },
    });
  });
});

describe.skipIf(!hayEmulador)('recibos de push (emulador)', () => {
  it('borra el dispositivo con DeviceNotRegistered y descarta los recibos revisados', async () => {
    const ahora = new Date('2032-01-01T12:00:00Z');
    const c = await montarClub(db);
    const id = (n: string) => `${c.s}-${n}`;
    const recibo = (n: string, minutos: number, dispositivo: string) =>
      db.doc(`push_recibos/${id(n)}`).set({
        ticket_id: id(n),
        dispositivo,
        creado_en: en(ahora, -minutos),
      });
    await recibo('malo', 20, `users/${c.u.ana}/dispositivos/d1`);
    await recibo('bueno', 20, `users/${c.u.madre}/dispositivos/d1`);
    await recibo('pronto', 5, `users/${c.u.ent}/dispositivos/d1`);
    await recibo('viejo', 25 * 60, `users/${c.u.coord}/dispositivos/d1`);
    const push = pushFalso();
    push.recibosListos = {
      [id('malo')]: { status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } },
      [id('bueno')]: { status: 'ok' },
    };

    const r = await procesarRecibos(db, push, ahora);
    expect(r.tokensBorrados).toBeGreaterThanOrEqual(1);

    const existe = async (ruta: string) => (await db.doc(ruta).get()).exists;
    expect(await existe(`users/${c.u.ana}/dispositivos/d1`)).toBe(false);
    expect(await existe(`users/${c.u.madre}/dispositivos/d1`)).toBe(true);
    expect(await existe(`push_recibos/${id('malo')}`)).toBe(false);
    expect(await existe(`push_recibos/${id('bueno')}`)).toBe(false);
    // Aún no toca revisarlo.
    expect(await existe(`push_recibos/${id('pronto')}`)).toBe(true);
    // Sin recibo tras 24 h: se descarta sin tocar el dispositivo.
    expect(await existe(`push_recibos/${id('viejo')}`)).toBe(false);
    expect(await existe(`users/${c.u.coord}/dispositivos/d1`)).toBe(true);
  });
});

describe.skipIf(!hayEmulador)('caducidad de documentos médicos (emulador)', () => {
  it('avisa una vez a la familia y a la coordinación de lo que caduca en 30 días', async () => {
    const ahora = new Date('2032-02-10T08:00:00Z');
    const dia = 24 * 60;
    const c = await montarClub(db);
    const docs = `clubs/${c.club}/documentos_medicos`;
    const documento = (id: string, jugador: string, caducaMin: number | null, extra = {}) =>
      db.doc(`${docs}/${id}`).set({
        jugador_uid: jugador,
        nombre: `Doc ${id}`,
        tipo: 'reconocimiento',
        caduca_en: caducaMin === null ? null : en(ahora, caducaMin),
        eliminado_en: null,
        ...extra,
      });
    await documento('d1', 'p-ana', 20 * dia); // dentro: avisa
    await documento('d2', 'p-ben', 30 * dia); // justo en el límite: avisa
    await documento('d3', 'p-ana', 30 * dia + 60); // fuera todavía
    await documento('d4', 'p-ana', -60); // ya caducado: no
    await documento('d5', 'p-ana', 10 * dia, { eliminado_en: en(ahora, -dia) }); // eliminado
    await documento('d6', 'p-ana', null); // sin caducidad

    const push = pushFalso();
    const r = await avisarCaducidades(contexto(db, push), ahora);
    expect(r.destinos).toBe(2);

    const id = (doc: string, caducaMin: number) =>
      `documento_caduca_${doc}_${ahora.getTime() + caducaMin * 60_000}`;
    const madre = await bandeja(db, c.u.madre);
    expect(madre.map((n) => n.id).sort()).toEqual([id('d1', 20 * dia), id('d2', 30 * dia)].sort());
    const aviso = madre.find((n) => n.id === id('d1', 20 * dia));
    expect(aviso).toMatchObject({
      club_uid: c.club,
      tipo: 'documento_caduca',
      titulo_key: 'push.documento_caduca.titulo',
      cuerpo_key: 'push.documento_caduca.cuerpo',
      params: {
        jugador: 'Ana Pérez',
        documento: 'Doc d1',
        dia_ms: ahora.getTime() + 20 * dia * 60_000,
      },
      ref: { tipo: 'documento_medico', uid: 'd1' },
    });
    expect((await bandeja(db, c.u.coord)).map((n) => n.id).sort()).toEqual(
      [id('d1', 20 * dia), id('d2', 30 * dia)].sort(),
    );
    // Ni el propio jugador, ni el staff, ni un familiar bloqueado.
    for (const uid of [c.u.ana, c.u.ent, c.u.ayu, c.u.bloq]) {
      expect(await bandeja(db, uid)).toEqual([]);
    }
    // Push en el idioma de cada uno.
    const madrePush = pushesDe(push, c.u.madre);
    expect(madrePush).toHaveLength(2);
    expect(madrePush.find((m) => m.data.ref_uid === 'd1')).toMatchObject({
      title: 'Document expiring soon · Ana Pérez',
      body: '"Doc d1" expires on 1 Mar 2032.',
      data: { ref_tipo: 'documento_medico', jugador_uid: 'p-ana' },
      channelId: 'default',
    });
    expect(pushesDe(push, c.u.coord).find((m) => m.data.ref_uid === 'd2')?.body).toBe(
      '«Doc d2» caduca el 11 mar 2032.',
    );

    // Al día siguiente entra d3; d1 y d2 no se repiten.
    await avisarCaducidades(contexto(db, push), new Date(ahora.getTime() + dia * 60_000));
    expect((await bandeja(db, c.u.madre)).map((n) => n.id).sort()).toEqual(
      [id('d1', 20 * dia), id('d2', 30 * dia), id('d3', 30 * dia + 60)].sort(),
    );
    expect(pushesDe(push, c.u.madre).filter((m) => m.data.ref_uid === 'd1')).toHaveLength(1);
  });

  it('si cambia la caducidad, vuelve a avisar', async () => {
    const ahora = new Date('2032-06-15T08:00:00Z');
    const c = await montarClub(db);
    const ref = db.doc(`clubs/${c.club}/documentos_medicos/d1`);
    await ref.set({ jugador_uid: 'p-ana', nombre: 'Seguro', caduca_en: en(ahora, 5 * 24 * 60) });
    const push = pushFalso();
    await avisarCaducidades(contexto(db, push), ahora);
    await ref.update({ caduca_en: en(ahora, 25 * 24 * 60) });
    await avisarCaducidades(contexto(db, push), ahora);
    expect(await bandeja(db, c.u.madre)).toHaveLength(2);
  });

  it('respeta la preferencia de recordatorios', async () => {
    const ahora = new Date('2032-09-20T08:00:00Z');
    const c = await montarClub(db);
    await db
      .doc(`users/${c.u.madre}`)
      .update({ preferencias_notificacion: { recordatorios: false } });
    await db
      .doc(`clubs/${c.club}/documentos_medicos/d1`)
      .set({ jugador_uid: 'p-ana', nombre: 'Seguro', caduca_en: en(ahora, 24 * 60) });
    const push = pushFalso();
    await avisarCaducidades(contexto(db, push), ahora);
    expect(await bandeja(db, c.u.madre)).toEqual([]);
    expect(await bandeja(db, c.u.coord)).toHaveLength(1);
  });
});
