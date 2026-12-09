import type { Firestore } from 'firebase-admin/firestore';

import { cambiosConvocatoria, lista, ms, respuestaNueva } from '../lib/detectores';
import { jugadoresYFamilias, nombresPersonas, staffDeEquipo } from '../lib/destinatarios';
import type { TipoNotificacion } from '../lib/catalogo';
import { idSeguro, notificar, type Destino } from '../notifications/notificar';
import type { ServicioPush } from '../notifications/push';

/**
 * Convocatorias (§12): publicada, editada o cancelada → convocados y sus familias (una
 * notificación por jugador, con las acciones rápidas), y cada respuesta → entrenadores.
 */

type Doc = Record<string, unknown> | undefined;

export interface Contexto {
  db: Firestore;
  push: ServicioPush;
}

function paramsConvocatoria(conv: Record<string, unknown>) {
  return {
    evento_tipo: String(conv.evento_tipo ?? 'entrenamiento'),
    titulo: String(conv.titulo ?? ''),
    fecha_ms: ms(conv.fecha_evento) ?? 0,
  };
}

/** Evento cancelado: su notificación (prioridad alta) ya avisa a todos. */
async function eventoCancelado(db: Firestore, clubUid: string, conv: Record<string, unknown>) {
  const coleccion = conv.evento_tipo === 'partido' ? 'partidos' : 'entrenamientos';
  const evento = await db.doc(`clubs/${clubUid}/${coleccion}/${String(conv.evento_uid)}`).get();
  return evento.get('estado') === 'cancelado';
}

export async function alEscribirConvocatoria(
  { db, push }: Contexto,
  p: { clubUid: string; convUid: string; antes: Doc; despues: Doc; eventoId: string },
): Promise<void> {
  const { despues } = p;
  if (!despues) return;
  const cambios = cambiosConvocatoria(p.antes, despues);
  if (cambios.cancelada.length > 0 && (await eventoCancelado(db, p.clubUid, despues))) {
    cambios.cancelada = [];
  }
  const grupos: [TipoNotificacion, string[]][] = [
    ['convocatoria_publicada', cambios.publicada],
    ['convocatoria_editada', cambios.editada],
    ['convocatoria_cancelada', cambios.cancelada],
  ];
  const jugadores = grupos.flatMap(([, js]) => js);
  if (jugadores.length === 0) return;

  const [receptores, nombres] = await Promise.all([
    jugadoresYFamilias(db, p.clubUid, jugadores),
    nombresPersonas(db, p.clubUid, jugadores),
  ]);
  const base = paramsConvocatoria(despues);
  const destinos: (Destino & { jugador: string; tipo: TipoNotificacion })[] = grupos.flatMap(
    ([tipo, js]) =>
      js.map((jugador) => ({
        jugador,
        tipo,
        destinatarios: receptores.get(jugador) ?? [],
        envio: {
          id: idSeguro(tipo, p.convUid, jugador, p.eventoId),
          clubUid: p.clubUid,
          tipo,
          tituloKey: `push.${tipo}.titulo`,
          cuerpoKey: `push.${tipo}.cuerpo`,
          params: { ...base, jugador: nombres.get(jugador) ?? '' },
          ref: { tipo: 'convocatoria' as const, uid: p.convUid },
          jugadorUid: jugador,
        },
      })),
  );
  const resultados = await notificar(db, push, destinos, {
    actorUid: typeof despues.actualizado_por === 'string' ? despues.actualizado_por : null,
  });

  // «No se pudo notificar a X jugadores» (§8.4): convocados a los que no llegó ningún push.
  const avisados = new Set<string>();
  const fallidos = new Set<string>();
  destinos.forEach((d, i) => {
    if (d.tipo !== 'convocatoria_publicada') return;
    const r = resultados[i];
    if (!r || r.repetidos.length > 0) return;
    if (r.push.length > 0) avisados.add(d.jugador);
    else fallidos.add(d.jugador);
  });
  if (avisados.size + fallidos.size === 0) return;
  const previos = lista(despues.notificacion_fallida_uids);
  const nuevos = [...new Set([...previos.filter((j) => !avisados.has(j)), ...fallidos])].sort();
  if (nuevos.join(',') !== [...previos].sort().join(',')) {
    await db
      .doc(`clubs/${p.clubUid}/convocatorias/${p.convUid}`)
      .update({ notificacion_fallida_uids: nuevos });
  }
}

export async function alEscribirRespuesta(
  { db, push }: Contexto,
  p: {
    clubUid: string;
    convUid: string;
    jugadorUid: string;
    antes: Doc;
    despues: Doc;
    eventoId: string;
  },
): Promise<void> {
  const estado = respuestaNueva(p.antes, p.despues);
  if (!estado) return;
  const conv = (await db.doc(`clubs/${p.clubUid}/convocatorias/${p.convUid}`).get()).data();
  if (!conv) return;
  const [entrenadores, nombres] = await Promise.all([
    staffDeEquipo(db, p.clubUid, String(conv.equipo_uid ?? ''), { ayudantes: false }),
    nombresPersonas(db, p.clubUid, [p.jugadorUid]),
  ]);
  await notificar(
    db,
    push,
    [
      {
        destinatarios: entrenadores,
        envio: {
          id: idSeguro('respuesta', p.convUid, p.jugadorUid, p.eventoId),
          clubUid: p.clubUid,
          tipo: 'respuesta_convocatoria',
          tituloKey: 'push.respuesta_convocatoria.titulo',
          cuerpoKey: `push.respuesta_convocatoria.${estado}`,
          params: { ...paramsConvocatoria(conv), jugador: nombres.get(p.jugadorUid) ?? '' },
          ref: { tipo: 'convocatoria', uid: p.convUid },
          jugadorUid: p.jugadorUid,
        },
      },
    ],
    { actorUid: typeof p.despues?.actualizado_por === 'string' ? p.despues.actualizado_por : null },
  );
}
