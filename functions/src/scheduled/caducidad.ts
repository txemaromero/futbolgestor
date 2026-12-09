import type { Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore';

import { CADUCIDAD } from '../lib/config';
import { ms } from '../lib/detectores';
import { coordinadores, familiasDe, nombresPersonas } from '../lib/destinatarios';
import { idSeguro, notificar, type Destino } from '../notifications/notificar';
import type { Contexto } from '../triggers/convocatorias';

/**
 * Aviso de documentos médicos que caducan (§8.10, §12, ADR-0063). Una vez al día busca, en
 * todos los clubes, los documentos que caducan en los próximos 30 días y avisa a la familia del
 * jugador y a los coordinadores del club. El ID determinista (documento + fecha de caducidad)
 * evita repetir el aviso: si se pierde una ejecución, lo envía la siguiente, y si se cambia la
 * caducidad se avisa de nuevo.
 */

const DIA = 86_400_000;

const clubDe = (s: QueryDocumentSnapshot) => s.ref.parent.parent?.id ?? '';

/** Documentos no eliminados con la caducidad en `(ahora, ahora + diasAviso]`. */
async function documentosQueCaducan(db: Firestore, ahora: Date): Promise<QueryDocumentSnapshot[]> {
  const hasta = new Date(ahora.getTime() + CADUCIDAD.diasAviso * DIA);
  const snap = await db
    .collectionGroup('documentos_medicos')
    .where('caduca_en', '>', ahora)
    .where('caduca_en', '<=', hasta)
    .get();
  return snap.docs.filter(
    (d) => !d.get('eliminado_en') && typeof d.get('jugador_uid') === 'string',
  );
}

async function destinosDelClub(
  db: Firestore,
  clubUid: string,
  documentos: readonly QueryDocumentSnapshot[],
): Promise<Destino[]> {
  const jugadores = documentos.map((d) => String(d.get('jugador_uid')));
  const [familias, coordinacion, nombres] = await Promise.all([
    familiasDe(db, clubUid, jugadores),
    coordinadores(db, clubUid),
    nombresPersonas(db, clubUid, jugadores),
  ]);
  return documentos.map((d) => {
    const jugador = String(d.get('jugador_uid'));
    const caduca = ms(d.get('caduca_en')) ?? 0;
    return {
      destinatarios: [...new Set([...(familias.get(jugador) ?? []), ...coordinacion])],
      envio: {
        id: idSeguro('documento_caduca', d.id, String(caduca)),
        clubUid,
        tipo: 'documento_caduca',
        tituloKey: 'push.documento_caduca.titulo',
        cuerpoKey: 'push.documento_caduca.cuerpo',
        params: {
          jugador: nombres.get(jugador) ?? '',
          documento: String(d.get('nombre') ?? ''),
          dia_ms: caduca,
        },
        ref: { tipo: 'documento_medico', uid: d.id },
        jugadorUid: jugador,
      },
    };
  });
}

/** Ejecución diaria: un aviso por documento y fecha de caducidad, en un único envío. */
export async function avisarCaducidades(
  { db, push }: Contexto,
  ahora: Date = new Date(),
): Promise<{ destinos: number }> {
  const porClub = new Map<string, QueryDocumentSnapshot[]>();
  for (const d of await documentosQueCaducan(db, ahora)) {
    const club = clubDe(d);
    porClub.set(club, [...(porClub.get(club) ?? []), d]);
  }
  const destinos = (
    await Promise.all([...porClub].map(([club, docs]) => destinosDelClub(db, club, docs)))
  ).flat();
  if (destinos.length > 0) await notificar(db, push, destinos);
  return { destinos: destinos.length };
}
