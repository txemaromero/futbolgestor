import type { Firestore } from 'firebase-admin/firestore';

import {
  cambioEvento,
  cambiosPartido,
  cancelacionSerie,
  convocados,
  golDe,
  lista,
  ms,
} from '../lib/detectores';
import { jugadoresYFamilias, staffDeEquipo } from '../lib/destinatarios';
import type { TipoNotificacion } from '../lib/catalogo';
import { idSeguro, notificar } from '../notifications/notificar';
import type { Contexto } from './convocatorias';

/**
 * Eventos (§12):
 * - cambio de fecha, hora o lugar (`cambio_importante_en`) y cancelación → staff, convocados y
 *   familias, con prioridad alta. Los entrenamientos de una serie cancelados juntos comparten el
 *   ID de la notificación: cada destinatario recibe un solo aviso (ADR-0080);
 * - partido: inicio, goles y acta cerrada → seguidores (jugadores y familias) con la
 *   preferencia `partidos` (ADR-0061).
 */

type Doc = Record<string, unknown> | undefined;
export type TipoEvento = 'entrenamiento' | 'partido';

const actor = (d: Doc) => (typeof d?.actualizado_por === 'string' ? d.actualizado_por : null);

/**
 * Jugadores del evento: los de su convocatoria publicada (o cerrada) o, si no la tiene, la
 * plantilla del equipo.
 */
export async function jugadoresDelEvento(
  db: Firestore,
  clubUid: string,
  tipo: TipoEvento,
  eventoUid: string,
  equipoUid: string,
): Promise<{ jugadores: string[]; convocatoria: Record<string, unknown> | null }> {
  const conv = (await db.doc(`clubs/${clubUid}/convocatorias/${tipo}_${eventoUid}`).get()).data();
  if (conv && (conv.estado === 'publicada' || conv.estado === 'cerrada')) {
    return { jugadores: convocados(conv), convocatoria: conv };
  }
  const equipo = await db.doc(`clubs/${clubUid}/equipos/${equipoUid}`).get();
  return { jugadores: lista(equipo.get('jugadores_uids')), convocatoria: null };
}

/** UIDs de los jugadores del evento y de sus familias. */
async function seguidores(
  db: Firestore,
  clubUid: string,
  tipo: TipoEvento,
  eventoUid: string,
  equipoUid: string,
): Promise<string[]> {
  const { jugadores } = await jugadoresDelEvento(db, clubUid, tipo, eventoUid, equipoUid);
  const receptores = await jugadoresYFamilias(db, clubUid, jugadores);
  return [...new Set([...receptores.values()].flat())];
}

async function nombreEquipo(db: Firestore, clubUid: string, equipoUid: string): Promise<string> {
  const equipo = await db.doc(`clubs/${clubUid}/equipos/${equipoUid}`).get();
  return String(equipo.get('nombre') ?? '');
}

const marcador = (d: Doc) => {
  const m = (d?.marcador ?? {}) as { propio?: unknown; rival?: unknown };
  return `${Number(m.propio ?? 0)}-${Number(m.rival ?? 0)}`;
};

export async function alActualizarEvento(
  { db, push }: Contexto,
  p: {
    clubUid: string;
    tipo: TipoEvento;
    eventoUid: string;
    antes: Doc;
    despues: Doc;
    eventoId: string;
  },
): Promise<void> {
  const { despues } = p;
  if (!despues) return;
  const equipoUid = String(despues.equipo_uid ?? '');
  const titulo = String((p.tipo === 'partido' ? despues.rival : despues.titulo) ?? '');
  const cambio = cambioEvento(p.antes, despues);
  if (cambio) {
    const tipo: TipoNotificacion = cambio === 'cancelado' ? 'evento_cancelado' : 'cambio_evento';
    const serie = cambio === 'cancelado' ? cancelacionSerie(despues) : null;
    const [staff, jugadores] = await Promise.all([
      staffDeEquipo(db, p.clubUid, equipoUid, { ayudantes: true }),
      seguidores(db, p.clubUid, p.tipo, p.eventoUid, equipoUid),
    ]);
    await notificar(
      db,
      push,
      [
        {
          destinatarios: [...staff, ...jugadores],
          envio: serie
            ? {
                id: idSeguro(tipo, 'serie', p.tipo, serie.desde_uid),
                clubUid: p.clubUid,
                tipo,
                tituloKey: `push.${tipo}.tituloSerie`,
                cuerpoKey: `push.${tipo}.serie`,
                params: {
                  evento_tipo: p.tipo,
                  titulo,
                  fecha_ms: serie.desde_ms,
                  total: serie.total,
                },
                ref: { tipo: p.tipo, uid: serie.desde_uid },
              }
            : {
                id: idSeguro(tipo, p.tipo, p.eventoUid, p.eventoId),
                clubUid: p.clubUid,
                tipo,
                tituloKey: `push.${tipo}.titulo`,
                cuerpoKey: `push.${tipo}.cuerpo`,
                params: {
                  evento_tipo: p.tipo,
                  titulo,
                  fecha_ms: ms(despues.fecha_inicio) ?? 0,
                  lugar: String(despues.lugar ?? ''),
                },
                ref: { tipo: p.tipo, uid: p.eventoUid },
              },
        },
      ],
      { actorUid: actor(despues) },
    );
  }

  if (p.tipo !== 'partido') return;
  const partido = cambiosPartido(p.antes, despues);
  const tipos: TipoNotificacion[] = [
    ...(partido.inicio ? (['inicio_partido'] as const) : []),
    ...(partido.acta ? (['acta_cerrada'] as const) : []),
  ];
  if (tipos.length === 0) return;
  const [receptores, equipo] = await Promise.all([
    seguidores(db, p.clubUid, 'partido', p.eventoUid, equipoUid),
    nombreEquipo(db, p.clubUid, equipoUid),
  ]);
  await notificar(
    db,
    push,
    tipos.map((tipo) => ({
      destinatarios: receptores,
      envio: {
        id: idSeguro(tipo, p.eventoUid),
        clubUid: p.clubUid,
        tipo,
        tituloKey: `push.${tipo}.titulo`,
        cuerpoKey: `push.${tipo}.cuerpo`,
        params: { evento_tipo: 'partido', titulo, equipo, marcador: marcador(despues) },
        ref: { tipo: 'partido' as const, uid: p.eventoUid },
      },
    })),
  );
}

export async function alCrearIncidencia(
  { db, push }: Contexto,
  p: { clubUid: string; partidoUid: string; incidenciaUid: string; incidencia: Doc },
): Promise<void> {
  const lado = golDe(p.incidencia);
  if (!lado) return;
  const partido = (await db.doc(`clubs/${p.clubUid}/partidos/${p.partidoUid}`).get()).data();
  if (!partido) return;
  const equipoUid = String(partido.equipo_uid ?? '');
  const [receptores, equipo] = await Promise.all([
    seguidores(db, p.clubUid, 'partido', p.partidoUid, equipoUid),
    nombreEquipo(db, p.clubUid, equipoUid),
  ]);
  await notificar(db, push, [
    {
      destinatarios: receptores,
      envio: {
        id: idSeguro('gol', p.partidoUid, p.incidenciaUid),
        clubUid: p.clubUid,
        tipo: 'gol',
        tituloKey: `push.gol.${lado}`,
        cuerpoKey: 'push.gol.cuerpo',
        params: {
          evento_tipo: 'partido',
          titulo: String(partido.rival ?? ''),
          equipo,
          marcador: marcador(partido),
          minuto: Number(p.incidencia?.minuto ?? 0),
        },
        ref: { tipo: 'partido', uid: p.partidoUid },
      },
    },
  ]);
}
