import { FieldValue, type Firestore } from 'firebase-admin/firestore';

import { convocados, lista, ms } from '../lib/detectores';

/**
 * Acción rápida «Confirmar» / «No puedo» de la notificación de convocatoria (§12, ADR-0062),
 * cuando la app no puede escribir con las credenciales del usuario (cerrada o en segundo
 * plano). Aplica las mismas condiciones que las reglas de `respuestas`: el jugador o su familia,
 * la convocatoria publicada y abierta, y el jugador convocado. «No puedo» se guarda sin motivo;
 * «No puedo (motivo)» guarda lo escrito como comentario, con el motivo `otro` (BL-21, ADR-0086).
 */

export type EstadoRespuesta = 'confirmada' | 'rechazada';

export interface DatosRespuesta {
  clubUid: string;
  convocatoriaUid: string;
  jugadorUid: string;
  estado: EstadoRespuesta;
  /** Lo escrito en «No puedo (motivo)», ya recortado (como mucho 500 caracteres). */
  comentario?: string;
}

/** El mismo límite que las reglas de `respuestas` (`optStr(comentario, 500)`). */
export const MAX_COMENTARIO = 500;

export type CodigoError = 'invalid-argument' | 'permission-denied' | 'failed-precondition';

export class ErrorAccion extends Error {
  constructor(
    readonly codigo: CodigoError,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorAccion';
  }
}

const idValido = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 128 && !v.includes('/');

export function validarDatos(data: unknown): DatosRespuesta {
  const d = (data ?? {}) as Record<string, unknown>;
  if (
    !idValido(d.clubUid) ||
    !idValido(d.convocatoriaUid) ||
    !idValido(d.jugadorUid) ||
    (d.estado !== 'confirmada' && d.estado !== 'rechazada') ||
    (d.comentario !== undefined && d.comentario !== null && typeof d.comentario !== 'string')
  ) {
    throw new ErrorAccion('invalid-argument', 'Datos de la respuesta no válidos');
  }
  // Solo «No puedo» lleva comentario; vacío, como si no lo hubiera.
  const comentario =
    d.estado === 'rechazada' && typeof d.comentario === 'string'
      ? d.comentario.trim().slice(0, MAX_COMENTARIO)
      : '';
  return {
    clubUid: d.clubUid,
    convocatoriaUid: d.convocatoriaUid,
    jugadorUid: d.jugadorUid,
    estado: d.estado,
    ...(comentario ? { comentario } : {}),
  };
}

export async function responderDesdeNotificacion(
  db: Firestore,
  authUid: string,
  datos: DatosRespuesta,
  ahora: Date = new Date(),
): Promise<{ estado: EstadoRespuesta; cambiada: boolean }> {
  const club = `clubs/${datos.clubUid}`;
  const convRef = db.doc(`${club}/convocatorias/${datos.convocatoriaUid}`);
  const respRef = convRef.collection('respuestas').doc(datos.jugadorUid);
  return db.runTransaction(async (tx) => {
    const [miembro, conv, anterior] = await Promise.all([
      tx.get(db.doc(`${club}/miembros/${authUid}`)),
      tx.get(convRef),
      tx.get(respRef),
    ]);
    const roles = lista(miembro.get('roles'));
    const propio = roles.includes('jugador') && miembro.get('persona_uid') === datos.jugadorUid;
    const tutelado =
      roles.includes('familiar') &&
      lista(miembro.get('jugadores_tutelados')).includes(datos.jugadorUid);
    if (!miembro.exists || miembro.get('estado') !== 'activo' || !(propio || tutelado)) {
      throw new ErrorAccion('permission-denied', 'No puedes responder por este jugador');
    }
    const c = conv.data();
    const cierre = ms(c?.cierre_respuestas_en);
    if (
      !c ||
      c.estado !== 'publicada' ||
      (cierre !== null && cierre <= ahora.getTime()) ||
      !convocados(c).includes(datos.jugadorUid)
    ) {
      throw new ErrorAccion('failed-precondition', 'La convocatoria ya no admite respuestas');
    }
    // La misma respuesta no cambia nada, salvo que traiga un motivo nuevo.
    const motivo = datos.comentario ? { motivo: 'otro', comentario: datos.comentario } : null;
    if (
      anterior.get('estado') === datos.estado &&
      (!motivo || anterior.get('comentario') === motivo.comentario)
    ) {
      return { estado: datos.estado, cambiada: false };
    }

    const respuesta = {
      equipo_uid: c.equipo_uid,
      jugador_uid: datos.jugadorUid,
      estado: datos.estado,
      respondido_por: miembro.get('persona_uid'),
      respondido_en: FieldValue.serverTimestamp(),
      actualizado_en: FieldValue.serverTimestamp(),
      actualizado_por: authUid,
    };
    if (anterior.exists) {
      tx.update(respRef, { ...respuesta, motivo: null, comentario: null, ...motivo });
    } else {
      tx.create(respRef, {
        ...respuesta,
        ...motivo,
        creado_en: FieldValue.serverTimestamp(),
        creado_por: authUid,
        eliminado_en: null,
      });
    }
    return { estado: datos.estado, cambiada: true };
  });
}
