import { deleteDoc, doc, writeBatch } from 'firebase/firestore';

import { canDeleteAccount, type ClubCoordination } from '../domain/auth/account';
import { AppError } from '../domain/errors';
import { getDb } from '../firebase';
import type { Miembro, Solicitud } from '../models';
import { deleteCurrentAuthUser, reauthenticate } from './auth.service';
import { countActiveCoordinators, getClubName } from './club.service';
import { withFirebaseErrors } from './errors';
import { auditOnSoftDelete, getEntity } from './firestore-base.service';
import { paths } from './paths';
import { deleteUserAvatar } from './storage.service';

/**
 * Eliminar cuenta (§8.1, §14 RGPD).
 */

/** Estado de coordinación del usuario en cada club, para bloquear si es el único coordinador. */
export async function getClubCoordination(
  uid: string,
  clubIds: readonly string[],
): Promise<ClubCoordination[]> {
  const result: ClubCoordination[] = [];
  for (const clubId of clubIds) {
    const miembro = await getEntity<Miembro>(paths.miembro(clubId, uid)).catch(() => null);
    const esCoordinador = miembro?.estado === 'activo' && miembro.roles.includes('coordinador');
    result.push({
      clubId,
      clubNombre: (await getClubName(clubId)) ?? clubId,
      esCoordinador,
      coordinadoresActivos: esCoordinador ? await countActiveCoordinators(clubId) : 0,
    });
  }
  return result;
}

export interface DeleteAccountParams {
  uid: string;
  password: string;
  clubIds: readonly string[];
}

/**
 * Elimina la cuenta:
 * 1. reautentica (Firebase exige un login reciente);
 * 2. comprueba que no es el único coordinador de ningún club;
 * 3. en cada club, borrado lógico de la persona y desvinculación de `user_uid` + borrado del
 *    miembro (mismo batch), o borrado de la solicitud pendiente;
 * 4. borra el avatar, `users/{uid}` y, por último, la cuenta de Auth.
 */
export async function deleteAccount(params: DeleteAccountParams): Promise<void> {
  const { uid, password, clubIds } = params;
  await reauthenticate(password);

  const coordination = await getClubCoordination(uid, clubIds);
  if (!canDeleteAccount(coordination)) {
    throw new AppError('conflict', 'profile.deleteBlocked');
  }

  await withFirebaseErrors(async () => {
    const db = getDb();
    for (const clubId of clubIds) {
      const miembro = await getEntity<Miembro>(paths.miembro(clubId, uid)).catch(() => null);
      if (miembro) {
        const batch = writeBatch(db);
        batch.update(doc(db, paths.persona(clubId, miembro.persona_uid)), {
          user_uid: null,
          ...auditOnSoftDelete(uid),
        });
        batch.delete(doc(db, paths.miembro(clubId, uid)));
        await batch.commit();
        continue;
      }
      const solicitud = await getEntity<Solicitud>(paths.solicitud(clubId, uid)).catch(() => null);
      if (solicitud?.estado === 'pendiente') {
        await deleteDoc(doc(db, paths.solicitud(clubId, uid)));
      }
    }
  });

  await deleteUserAvatar(uid).catch(() => undefined);
  await withFirebaseErrors(() => deleteDoc(doc(getDb(), paths.user(uid))));
  await deleteCurrentAuthUser();
}
