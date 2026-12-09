import { getDocFromServer, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore';

import { withFirebaseErrors } from './errors';
import { docRef } from './firestore-base.service';
import { paths } from './paths';

/**
 * Desfase entre el reloj del dispositivo y el del servidor (§9.3, ADR-0050), para que todos
 * los dispositivos vean el mismo minuto. Escribe `serverTimestamp()` en el `actualizado_en`
 * del propio usuario y lo lee del servidor: desfase = hora del servidor − punto medio de la
 * escritura en el dispositivo. Devuelve milisegundos (positivo: el servidor va por delante).
 */
export async function medirDesfaseReloj(uid: string): Promise<number> {
  const ref = docRef(paths.user(uid));
  return withFirebaseErrors(async () => {
    const t0 = Date.now();
    await updateDoc(ref, { actualizado_en: serverTimestamp() });
    const t1 = Date.now();
    const valor = (await getDocFromServer(ref)).data()?.actualizado_en;
    return valor instanceof Timestamp ? valor.toMillis() - (t0 + t1) / 2 : 0;
  });
}
