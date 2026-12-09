import type { Firestore } from 'firebase-admin/firestore';

import { lista, ms } from '../lib/detectores';
import { jugadoresYFamilias, nombresPersonas } from '../lib/destinatarios';
import { ErrorAccion } from './acciones';
import { idSeguro, notificar } from './notificar';
import type { ServicioPush } from './push';

/**
 * «Recordar a pendientes» del panel de la convocatoria (§8.4, ADR-0044 → ADR-0062): push y
 * bandeja a los convocados sin respuesta y a sus familias. Lo pide el staff del equipo o un
 * coordinador. Como mucho un recordatorio manual por jugador y hora (ID determinista): pulsar
 * dos veces no avisa dos veces.
 */

export interface DatosRecordatorio {
  clubUid: string;
  convocatoriaUid: string;
}

const idValido = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 128 && !v.includes('/');

export function validarRecordatorio(data: unknown): DatosRecordatorio {
  const d = (data ?? {}) as Record<string, unknown>;
  if (!idValido(d.clubUid) || !idValido(d.convocatoriaUid)) {
    throw new ErrorAccion('invalid-argument', 'Datos del recordatorio no válidos');
  }
  return { clubUid: d.clubUid, convocatoriaUid: d.convocatoriaUid };
}

export interface ResultadoRecordatorio {
  /** Jugadores sin respuesta. */
  pendientes: number;
  /** Pendientes a los que llegó (o ya había llegado en esta hora) el recordatorio. */
  notificados: number;
}

export async function recordarPendientes(
  db: Firestore,
  push: ServicioPush,
  authUid: string,
  datos: DatosRecordatorio,
  ahora: Date = new Date(),
): Promise<ResultadoRecordatorio> {
  const club = `clubs/${datos.clubUid}`;
  const convRef = db.doc(`${club}/convocatorias/${datos.convocatoriaUid}`);
  const [miembro, conv] = await Promise.all([
    db.doc(`${club}/miembros/${authUid}`).get(),
    convRef.get(),
  ]);
  const c = conv.data();
  const equipo = String(c?.equipo_uid ?? '');
  const roles = lista(miembro.get('roles'));
  const staff =
    roles.includes('coordinador') ||
    lista(miembro.get('equipos_entrenador')).includes(equipo) ||
    lista(miembro.get('equipos_ayudante')).includes(equipo);
  if (!miembro.exists || miembro.get('estado') !== 'activo' || !c || !staff) {
    throw new ErrorAccion('permission-denied', 'No puedes recordar esta convocatoria');
  }
  const cierre = ms(c.cierre_respuestas_en);
  if (c.estado !== 'publicada' || (cierre !== null && cierre <= ahora.getTime())) {
    throw new ErrorAccion('failed-precondition', 'La convocatoria ya no admite respuestas');
  }

  const snap = await convRef.collection('respuestas').where('estado', '==', 'pendiente').get();
  const pendientes = snap.docs.map((d) => d.id);
  if (pendientes.length === 0) return { pendientes: 0, notificados: 0 };
  const [receptores, nombres] = await Promise.all([
    jugadoresYFamilias(db, datos.clubUid, pendientes),
    nombresPersonas(db, datos.clubUid, pendientes),
  ]);
  const hora = String(Math.floor(ahora.getTime() / 3_600_000));
  const resultados = await notificar(
    db,
    push,
    pendientes.map((jugador) => ({
      destinatarios: receptores.get(jugador) ?? [],
      envio: {
        id: idSeguro('recordatorio_manual', datos.convocatoriaUid, jugador, hora),
        clubUid: datos.clubUid,
        tipo: 'recordatorio_convocatoria' as const,
        tituloKey: 'push.recordatorio_convocatoria.titulo',
        cuerpoKey: 'push.recordatorio_convocatoria.cuerpo',
        params: {
          jugador: nombres.get(jugador) ?? '',
          evento_tipo: String(c.evento_tipo ?? 'entrenamiento'),
          titulo: String(c.titulo ?? ''),
          fecha_ms: ms(c.fecha_evento) ?? 0,
        },
        ref: { tipo: 'convocatoria' as const, uid: datos.convocatoriaUid },
        jugadorUid: jugador,
      },
    })),
    { actorUid: authUid },
  );
  const notificados = resultados.filter((r) => r.bandeja.length + r.repetidos.length > 0).length;
  return { pendientes: pendientes.length, notificados };
}
