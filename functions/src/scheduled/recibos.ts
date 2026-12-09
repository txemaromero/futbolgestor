import type { Firestore } from 'firebase-admin/firestore';

import { RECIBOS } from '../lib/config';
import { ms } from '../lib/detectores';
import { tokenInvalido, type ServicioPush } from '../notifications/push';

/**
 * Recibos de Expo (§12, ADR-0060): pasados 15 minutos del envío se consulta el recibo de cada
 * ticket. `DeviceNotRegistered` borra el dispositivo; el resto de recibos (y los que ya no
 * existen tras 24 horas) se descartan.
 */
export async function procesarRecibos(
  db: Firestore,
  push: ServicioPush,
  ahora: Date = new Date(),
): Promise<{ revisados: number; tokensBorrados: number }> {
  const limite = new Date(ahora.getTime() - RECIBOS.esperaMin * 60_000);
  const caducado = ahora.getTime() - RECIBOS.caducanHoras * 3_600_000;
  const snap = await db
    .collection('push_recibos')
    .where('creado_en', '<=', limite)
    .orderBy('creado_en')
    .limit(RECIBOS.lote)
    .get();
  if (snap.empty) return { revisados: 0, tokensBorrados: 0 };
  const recibos = await push.recibos(snap.docs.map((d) => String(d.get('ticket_id'))));
  const batch = db.batch();
  let tokensBorrados = 0;
  for (const d of snap.docs) {
    const recibo = recibos[String(d.get('ticket_id'))];
    if (recibo && tokenInvalido(recibo)) {
      batch.delete(db.doc(String(d.get('dispositivo'))));
      tokensBorrados++;
    }
    if (recibo || (ms(d.get('creado_en')) ?? 0) < caducado) batch.delete(d.ref);
  }
  await batch.commit();
  return { revisados: snap.size, tokensBorrados };
}
