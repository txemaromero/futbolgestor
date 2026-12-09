import { FieldValue, type Firestore } from 'firebase-admin/firestore';

import {
  CANAL,
  CATALOGO,
  CATEGORIA_CONVOCATORIA,
  SONIDO_URGENTE,
  preferenciaActiva,
  urlNotificacion,
  type RefTipo,
  type TipoNotificacion,
} from '../lib/catalogo';
import { zonaDelClub } from '../lib/config';
import { idiomaDelPush, renderizar, type Params } from '../lib/render';
import { tokenInvalido, type MensajePush, type ServicioPush } from './push';

/**
 * Bandeja + push (§12, ADR-0060). Por cada destinatario:
 * 1. si tiene la preferencia del tipo desactivada, nada;
 * 2. crea `users/{uid}/notificaciones/{id}` con un ID determinista: si ya existe (reintento
 *    del trigger o recordatorio repetido), no vuelve a enviar;
 * 3. un push por dispositivo, en su idioma (el del perfil o, si sigue al del móvil, el que guardó
 *    la app con el token, BL-27) y con las fechas en la zona horaria del club (BL-20),
 *    agrupando todos los mensajes en un único envío.
 * Los tickets con `DeviceNotRegistered` borran el dispositivo; los correctos quedan en
 * `push_recibos` para comprobar el recibo más tarde.
 */

export interface Envio {
  /** ID del documento en la bandeja de cada destinatario (determinista). */
  id: string;
  clubUid: string;
  tipo: TipoNotificacion;
  tituloKey: string;
  cuerpoKey: string;
  params: Params;
  ref: { tipo: RefTipo; uid: string };
  /** Jugador al que se refiere (acciones rápidas de la convocatoria). */
  jugadorUid?: string;
}

export interface Destino {
  destinatarios: readonly string[];
  envio: Envio;
}

export interface Resultado {
  /** Destinatarios a los que se creó la notificación en la bandeja. */
  bandeja: string[];
  /** Destinatarios con al menos un push aceptado por Expo. */
  push: string[];
  /** Destinatarios que ya la tenían en la bandeja (reintento): no se reenvía. */
  repetidos: string[];
}

/** Caracteres válidos en un ID de documento (los de los eventos de Cloud Functions lo son). */
export function idSeguro(...partes: string[]): string {
  return partes
    .join('_')
    .replace(/[^A-Za-z0-9_-]/g, '-')
    .slice(0, 400);
}

function yaExiste(error: unknown): boolean {
  const code = (error as { code?: unknown }).code;
  return code === 6 || code === 'already-exists' || code === 'ALREADY_EXISTS';
}

export async function notificar(
  db: Firestore,
  push: ServicioPush,
  destinos: readonly Destino[],
  opciones: { actorUid?: string | null } = {},
): Promise<Resultado[]> {
  const uids = [
    ...new Set(destinos.flatMap((d) => d.destinatarios).filter((u) => u !== opciones.actorUid)),
  ];
  if (uids.length === 0) return destinos.map(() => ({ bandeja: [], push: [], repetidos: [] }));
  const usuarios = new Map(
    (await db.getAll(...uids.map((u) => db.doc(`users/${u}`)))).map((s) => [s.id, s]),
  );

  // 1–2. Bandeja (una creación por destinatario y destino).
  interface Pendiente {
    destino: number;
    uid: string;
    /** `users.idioma` tal cual: `null` = el del dispositivo. */
    idiomaPerfil: unknown;
  }
  const pendientes: Pendiente[] = [];
  const repetidos: { destino: number; uid: string }[] = [];
  await Promise.all(
    destinos.flatMap(({ destinatarios, envio }, i) => {
      const def = CATALOGO[envio.tipo];
      return [...new Set(destinatarios)]
        .filter((uid) => uid !== opciones.actorUid)
        .map(async (uid) => {
          const usuario = usuarios.get(uid);
          if (!usuario?.exists) return;
          if (!preferenciaActiva(usuario.get('preferencias_notificacion'), def.preferencia)) return;
          try {
            await db.doc(`users/${uid}/notificaciones/${envio.id}`).create({
              club_uid: envio.clubUid,
              tipo: envio.tipo,
              titulo_key: envio.tituloKey,
              cuerpo_key: envio.cuerpoKey,
              params: envio.params,
              ref: envio.ref,
              prioridad: def.prioridad,
              leida: false,
              creado_en: FieldValue.serverTimestamp(),
            });
            pendientes.push({ destino: i, uid, idiomaPerfil: usuario.get('idioma') });
          } catch (error) {
            if (!yaExiste(error)) throw error;
            repetidos.push({ destino: i, uid });
          }
        });
    }),
  );

  // 3. Push: un mensaje por dispositivo, con las fechas en la zona de su club.
  const zonas = new Map<string, string>();
  const clubes = [...new Set(pendientes.map((p) => destinos[p.destino]?.envio.clubUid ?? ''))];
  await Promise.all(
    clubes
      .filter(Boolean)
      .map(async (c) => zonas.set(c, zonaDelClub((await db.doc(`clubs/${c}`).get()).data()))),
  );
  const dispositivos = new Map<string, { ruta: string; token: string; idioma: unknown }[]>();
  await Promise.all(
    [...new Set(pendientes.map((p) => p.uid))].map(async (uid) => {
      const snap = await db.collection(`users/${uid}/dispositivos`).get();
      dispositivos.set(
        uid,
        snap.docs
          .map((d) => ({
            ruta: d.ref.path,
            token: String(d.get('expo_push_token') ?? ''),
            idioma: d.get('idioma'),
          }))
          .filter((d) => push.esToken(d.token)),
      );
    }),
  );
  const mensajes: MensajePush[] = [];
  const origen: { pendiente: Pendiente; ruta: string }[] = [];
  for (const p of pendientes) {
    const destino = destinos[p.destino];
    if (!destino) continue;
    const { envio } = destino;
    const def = CATALOGO[envio.tipo];
    const data: Record<string, string> = {
      url: urlNotificacion(envio.clubUid, envio.ref),
      club_uid: envio.clubUid,
      tipo: envio.tipo,
      ref_tipo: envio.ref.tipo,
      ref_uid: envio.ref.uid,
      notificacion_uid: envio.id,
      ...(envio.jugadorUid ? { jugador_uid: envio.jugadorUid } : {}),
    };
    const zona = zonas.get(envio.clubUid);
    for (const d of dispositivos.get(p.uid) ?? []) {
      const idioma = idiomaDelPush(p.idiomaPerfil, d.idioma);
      mensajes.push({
        to: d.token,
        title: renderizar(idioma, envio.tituloKey, envio.params, zona),
        body: renderizar(idioma, envio.cuerpoKey, envio.params, zona),
        data,
        sound: def.prioridad === 'alta' ? SONIDO_URGENTE : 'default',
        priority: def.prioridad === 'alta' ? 'high' : 'default',
        channelId: CANAL[def.prioridad],
        ...(def.acciones ? { categoryId: CATEGORIA_CONVOCATORIA } : {}),
      });
      origen.push({ pendiente: p, ruta: d.ruta });
    }
  }

  const enviados = new Set<string>();
  if (mensajes.length > 0) {
    const tickets = await push.enviar(mensajes);
    const batch = db.batch();
    tickets.forEach((ticket, i) => {
      const o = origen[i];
      if (!o) return;
      if (ticket.status === 'ok') {
        enviados.add(`${o.pendiente.destino}|${o.pendiente.uid}`);
        batch.set(db.doc(`push_recibos/${idSeguro(ticket.id)}`), {
          ticket_id: ticket.id,
          dispositivo: o.ruta,
          creado_en: FieldValue.serverTimestamp(),
        });
      } else if (tokenInvalido(ticket)) {
        batch.delete(db.doc(o.ruta));
      }
    });
    await batch.commit();
  }

  return destinos.map((_, i) => ({
    bandeja: pendientes.filter((p) => p.destino === i).map((p) => p.uid),
    push: pendientes
      .filter((p) => p.destino === i && enviados.has(`${i}|${p.uid}`))
      .map((p) => p.uid),
    repetidos: repetidos.filter((r) => r.destino === i).map((r) => r.uid),
  }));
}
