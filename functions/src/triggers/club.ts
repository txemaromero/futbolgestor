import { cambiosPlantilla } from '../lib/detectores';
import {
  coordinadores,
  jugadoresYFamilias,
  nombresPersonas,
  staffDeEquipo,
} from '../lib/destinatarios';
import { idSeguro, notificar } from '../notifications/notificar';
import type { Contexto } from './convocatorias';

/**
 * Club (§12):
 * - alta o baja de un jugador en un equipo de la temporada activa → el jugador (y su familia)
 *   y los entrenadores del equipo;
 * - lesión, molestia o enfermedad nueva → entrenadores del equipo y coordinadores;
 * - solicitud de acceso → coordinadores.
 */

type Doc = Record<string, unknown> | undefined;

const autor = (d: Doc, campo: 'actualizado_por' | 'creado_por') =>
  typeof d?.[campo] === 'string' ? (d[campo] as string) : null;

export async function alActualizarEquipo(
  { db, push }: Contexto,
  p: { clubUid: string; equipoUid: string; antes: Doc; despues: Doc; eventoId: string },
): Promise<void> {
  const { altas, bajas } = cambiosPlantilla(p.antes, p.despues);
  if (altas.length + bajas.length === 0 || !p.despues) return;
  const club = await db.doc(`clubs/${p.clubUid}`).get();
  if (club.get('temporada_activa_uid') !== p.despues.temporada_uid) return;
  const jugadores = [...altas, ...bajas];
  const [receptores, nombres, entrenadores] = await Promise.all([
    jugadoresYFamilias(db, p.clubUid, jugadores),
    nombresPersonas(db, p.clubUid, jugadores),
    staffDeEquipo(db, p.clubUid, p.equipoUid, { ayudantes: false }),
  ]);
  const equipo = String(p.despues.nombre ?? '');
  await notificar(
    db,
    push,
    jugadores.map((jugador) => {
      const tipo = altas.includes(jugador) ? 'asignacion_equipo' : 'baja_equipo';
      return {
        destinatarios: [...(receptores.get(jugador) ?? []), ...entrenadores],
        envio: {
          id: idSeguro(tipo, p.equipoUid, jugador, p.eventoId),
          clubUid: p.clubUid,
          tipo,
          tituloKey: `push.${tipo}.titulo`,
          cuerpoKey: `push.${tipo}.cuerpo`,
          params: { jugador: nombres.get(jugador) ?? '', equipo },
          ref: { tipo: 'equipo' as const, uid: p.equipoUid },
          jugadorUid: jugador,
        },
      };
    }),
    { actorUid: autor(p.despues, 'actualizado_por') },
  );
}

export async function alCrearSalud(
  { db, push }: Contexto,
  p: { clubUid: string; saludUid: string; salud: Doc },
): Promise<void> {
  const { salud } = p;
  if (!salud || salud.eliminado_en) return;
  const jugador = String(salud.jugador_uid ?? '');
  const [entrenadores, coords, nombres] = await Promise.all([
    staffDeEquipo(db, p.clubUid, String(salud.equipo_uid ?? ''), { ayudantes: false }),
    coordinadores(db, p.clubUid),
    nombresPersonas(db, p.clubUid, [jugador]),
  ]);
  await notificar(
    db,
    push,
    [
      {
        destinatarios: [...entrenadores, ...coords],
        envio: {
          id: idSeguro('lesion', p.saludUid),
          clubUid: p.clubUid,
          tipo: 'lesion',
          tituloKey: 'push.lesion.titulo',
          cuerpoKey: 'push.lesion.cuerpo',
          params: { jugador: nombres.get(jugador) ?? '', tipo_salud: String(salud.tipo ?? '') },
          ref: { tipo: 'salud', uid: p.saludUid },
          jugadorUid: jugador,
        },
      },
    ],
    { actorUid: autor(salud, 'creado_por') },
  );
}

/** Solicitud nueva o reenviada (pasa a `pendiente`). */
export async function alEscribirSolicitud(
  { db, push }: Contexto,
  p: { clubUid: string; solicitudUid: string; antes: Doc; despues: Doc; eventoId: string },
): Promise<void> {
  if (p.despues?.estado !== 'pendiente' || p.antes?.estado === 'pendiente') return;
  const nombre = String(p.despues.nombre || p.despues.email || '');
  await notificar(db, push, [
    {
      destinatarios: await coordinadores(db, p.clubUid),
      envio: {
        id: idSeguro('solicitud', p.solicitudUid, p.eventoId),
        clubUid: p.clubUid,
        tipo: 'solicitud_acceso',
        tituloKey: 'push.solicitud_acceso.titulo',
        cuerpoKey: 'push.solicitud_acceso.cuerpo',
        params: { nombre },
        ref: { tipo: 'solicitud', uid: p.solicitudUid },
      },
    },
  ]);
}
