import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';

import { getStorageInstance } from '../firebase';
import { withFirebaseErrors } from './errors';
import { storagePaths } from './paths';

/** Ficheros en Cloud Storage (§6). Las URLs se generan bajo demanda. */

async function readLocalFile(uri: string): Promise<Blob> {
  const response = await fetch(uri);
  return response.blob();
}

/** Sube una imagen local a `path` y devuelve su URL de descarga. */
async function uploadImage(
  path: string,
  localUri: string,
  contentType: 'image/jpeg' | 'image/png',
): Promise<string> {
  return withFirebaseErrors(async () => {
    const target = ref(getStorageInstance(), path);
    await uploadBytes(target, await readLocalFile(localUri), { contentType });
    return getDownloadURL(target);
  });
}

/** Sube el avatar de la cuenta (`users/{uid}/avatar.jpg`) y devuelve su URL de descarga. */
export async function uploadUserAvatar(uid: string, localUri: string): Promise<string> {
  return uploadImage(storagePaths.userAvatar(uid), localUri, 'image/jpeg');
}

/** Foto de una persona del club (`clubs/{c}/personas/{p}/avatar.jpg`). */
export async function uploadPersonaAvatar(
  clubId: string,
  personaUid: string,
  localUri: string,
): Promise<string> {
  return uploadImage(storagePaths.personaAvatar(clubId, personaUid), localUri, 'image/jpeg');
}

/** Escudo del club (`clubs/{c}/logo.png`). */
export async function uploadClubLogo(clubId: string, localUri: string): Promise<string> {
  return uploadImage(storagePaths.clubLogo(clubId), localUri, 'image/png');
}

/** Borra el avatar de la cuenta; si no existe, no hace nada. */
export async function deleteUserAvatar(uid: string): Promise<void> {
  try {
    await deleteObject(ref(getStorageInstance(), storagePaths.userAvatar(uid)));
  } catch (error) {
    if ((error as { code?: unknown })?.code === 'storage/object-not-found') return;
    await withFirebaseErrors(() => Promise.reject(error));
  }
}
