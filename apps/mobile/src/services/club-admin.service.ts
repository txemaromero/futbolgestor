import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';

import type { clubDesdeInput } from '../domain/coordinador/club';
import { getDb } from '../firebase';
import type { Club } from '../models';
import { writeAudit } from './auditoria.service';
import { freeInvitationCode } from './club.service';
import { withFirebaseErrors } from './errors';
import { conNulos, docRef, updateDoc, writeUpdate } from './firestore-base.service';
import { compressAvatar } from './media.service';
import { paths } from './paths';
import { uploadClubLogo } from './storage.service';

/**
 * Administración del club (§8.2): datos, configuración, equipaciones, escudo y código de
 * invitación.
 */
export type CambiosClub = ReturnType<typeof clubDesdeInput>;

const OPCIONALES_CLUB = ['nif', 'email', 'telefono', 'direccion'] as const;

/**
 * Guarda los datos del club. Si cambia el nombre, actualiza también el índice público del
 * código de invitación (`codigos_invitacion/{codigo}.club_nombre`, ADR-0030).
 */
export async function actualizarClub(params: {
  club: Pick<Club, 'uid' | 'nombre' | 'codigo_invitacion'>;
  cambios: CambiosClub;
  actorUid: string;
}): Promise<void> {
  const { club, cambios, actorUid } = params;
  await withFirebaseErrors(async () => {
    const db = getDb();
    const batch = writeBatch(db);
    writeUpdate(batch, docRef(paths.club(club.uid)), conNulos(cambios, OPCIONALES_CLUB), actorUid);
    if (cambios.nombre !== club.nombre) {
      batch.update(doc(db, paths.codigoInvitacion(club.codigo_invitacion)), {
        club_nombre: cambios.nombre,
      });
    }
    await batch.commit();
  });
}

/** Escudo: PNG comprimido (≤ 512 px) en `clubs/{c}/logo.png` y su URL en el club. */
export async function actualizarEscudo(params: {
  clubId: string;
  localUri: string;
  actorUid: string;
}): Promise<string> {
  const comprimida = await compressAvatar(params.localUri, undefined, 'png');
  const url = await uploadClubLogo(params.clubId, comprimida);
  await updateDoc<Club>(paths.club(params.clubId), { logo_url: url }, params.actorUid);
  return url;
}

/**
 * Regenera el código de invitación (§8.2): en un batch crea el índice del nuevo código, lo
 * guarda en el club y borra el anterior (deja de servir para unirse).
 */
export async function regenerarCodigo(params: {
  club: Pick<Club, 'uid' | 'nombre' | 'codigo_invitacion'>;
  actorUid: string;
  random?: () => number;
}): Promise<string> {
  const { club, actorUid } = params;
  return withFirebaseErrors(async () => {
    const db = getDb();
    const codigo = await freeInvitationCode(params.random ?? Math.random);
    const batch = writeBatch(db);
    batch.set(doc(db, paths.codigoInvitacion(codigo)), {
      club_uid: club.uid,
      club_nombre: club.nombre,
      creado_por: actorUid,
      creado_en: serverTimestamp(),
    });
    writeUpdate(batch, docRef(paths.club(club.uid)), { codigo_invitacion: codigo }, actorUid);
    batch.delete(doc(db, paths.codigoInvitacion(club.codigo_invitacion)));
    writeAudit(batch, club.uid, actorUid, {
      accion: 'otro',
      entidad: 'club',
      entidad_uid: club.uid,
      resumen: `Código de invitación: ${club.codigo_invitacion} → ${codigo}`,
    });
    await batch.commit();
    return codigo;
  });
}
