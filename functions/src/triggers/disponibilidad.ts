import { FieldValue, type Firestore } from 'firebase-admin/firestore';

import { hayLesionActiva, jugadoresAfectados } from '../lib/disponibilidad';

type Doc = Record<string, unknown> | undefined;

/**
 * Al escribir una incidencia de salud, se recalcula `clubs/{c}/disponibilidad/{jugador}` con
 * todas las incidencias del jugador (BL-14, ADR-0083). En una transacción: dos cambios seguidos
 * del mismo jugador no dejan el resumen con el estado de antes.
 */
export async function alEscribirSalud(
  { db }: { db: Firestore },
  p: { clubUid: string; antes: Doc; despues: Doc },
): Promise<void> {
  await Promise.all(
    jugadoresAfectados(p.antes, p.despues).map((jugador) =>
      db.runTransaction(async (tx) => {
        const incidencias = await tx.get(
          db.collection(`clubs/${p.clubUid}/salud`).where('jugador_uid', '==', jugador),
        );
        tx.set(db.doc(`clubs/${p.clubUid}/disponibilidad/${jugador}`), {
          jugador_uid: jugador,
          lesion_activa: hayLesionActiva(incidencias.docs.map((d) => d.data())),
          actualizado_en: FieldValue.serverTimestamp(),
        });
      }),
    ),
  );
}
