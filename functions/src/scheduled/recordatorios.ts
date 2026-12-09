import type { DocumentSnapshot, Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore';

import { RECORDATORIOS } from '../lib/config';
import { ms } from '../lib/detectores';
import { jugadoresYFamilias, nombresPersonas } from '../lib/destinatarios';
import { idSeguro, notificar, type Destino } from '../notifications/notificar';
import { jugadoresDelEvento, type TipoEvento } from '../triggers/eventos';
import type { Contexto } from '../triggers/convocatorias';

/**
 * Recordatorios programados (§12):
 * - convocatoria, 24 h antes, a los jugadores que aún no han respondido (y sus familias);
 * - bienestar previo, 2 h antes, y posterior, 1 h después del final, a quien aún no lo ha
 *   rellenado (jugador y familia).
 * Cada recordatorio tiene un ID determinista: como mucho uno por jugador y evento.
 */

const MIN = 60_000;

export interface Ventana {
  desde: Date;
  hasta: Date;
}

/** Ventana `(desde, hasta]` que revisa la ejecución de `ahora` para un desfase dado. */
export function ventana(ahora: Date, desfaseMin: number): Ventana {
  const hasta = new Date(ahora.getTime() + desfaseMin * MIN);
  return { desde: new Date(hasta.getTime() - RECORDATORIOS.ventanaMin * MIN), hasta };
}

const dentro = (t: number | null, v: Ventana) =>
  t !== null && t > v.desde.getTime() && t <= v.hasta.getTime();

const clubDe = (s: QueryDocumentSnapshot) => s.ref.parent.parent?.id ?? '';

/** Fin del evento: el del entrenamiento o el inicio del partido más su duración (§9.3). */
export function finEvento(tipo: TipoEvento, d: Record<string, unknown>): number | null {
  if (tipo === 'entrenamiento') return ms(d.fecha_fin);
  const inicio = ms(d.fecha_inicio);
  const conf = (d.configuracion ?? {}) as { partes?: unknown; minutos_por_parte?: unknown };
  if (inicio === null) return null;
  return inicio + (Number(conf.partes ?? 2) * Number(conf.minutos_por_parte ?? 45) + 30) * MIN;
}

async function porJugador(
  db: Firestore,
  clubUid: string,
  jugadores: readonly string[],
  envio: (jugador: string, nombre: string) => Destino['envio'],
): Promise<Destino[]> {
  if (jugadores.length === 0) return [];
  const [receptores, nombres] = await Promise.all([
    jugadoresYFamilias(db, clubUid, jugadores),
    nombresPersonas(db, clubUid, jugadores),
  ]);
  return jugadores.map((j) => ({
    destinatarios: receptores.get(j) ?? [],
    envio: envio(j, nombres.get(j) ?? ''),
  }));
}

// ---------------------------------------------------------------------------------------
// Convocatoria: 24 h antes, a los pendientes
// ---------------------------------------------------------------------------------------

async function recordatoriosConvocatoria(db: Firestore, ahora: Date): Promise<Destino[]> {
  const v = ventana(ahora, RECORDATORIOS.convocatoriaHorasAntes * 60);
  const snap = await db
    .collectionGroup('convocatorias')
    .where('fecha_evento', '>', v.desde)
    .where('fecha_evento', '<=', v.hasta)
    .get();
  const destinos = await Promise.all(
    snap.docs.map(async (c) => {
      const d = c.data();
      const cierre = ms(d.cierre_respuestas_en);
      if (d.estado !== 'publicada' || d.eliminado_en || (cierre !== null && cierre <= +ahora)) {
        return [];
      }
      const pendientes = await c.ref
        .collection('respuestas')
        .where('estado', '==', 'pendiente')
        .get();
      const clubUid = clubDe(c);
      return porJugador(
        db,
        clubUid,
        pendientes.docs.map((r) => r.id),
        (jugador, nombre) => ({
          id: idSeguro('recordatorio_convocatoria', c.id, jugador),
          clubUid,
          tipo: 'recordatorio_convocatoria',
          tituloKey: 'push.recordatorio_convocatoria.titulo',
          cuerpoKey: 'push.recordatorio_convocatoria.cuerpo',
          params: {
            jugador: nombre,
            evento_tipo: String(d.evento_tipo ?? 'entrenamiento'),
            titulo: String(d.titulo ?? ''),
            fecha_ms: ms(d.fecha_evento) ?? 0,
          },
          ref: { tipo: 'convocatoria', uid: c.id },
          jugadorUid: jugador,
        }),
      );
    }),
  );
  return destinos.flat();
}

// ---------------------------------------------------------------------------------------
// Bienestar: 2 h antes (pre) y 1 h después del final (post)
// ---------------------------------------------------------------------------------------

type Fase = 'pre' | 'post';

/** Jugadores que deberían rellenar el formulario y aún no lo han hecho. */
async function sinFormulario(
  db: Firestore,
  clubUid: string,
  tipo: TipoEvento,
  evento: DocumentSnapshot,
  fase: Fase,
): Promise<string[]> {
  const d = evento.data() ?? {};
  const resumen = d.asistencia_resumen as Record<string, string> | undefined;
  let esperados: string[];
  if (fase === 'post' && resumen) {
    esperados = Object.keys(resumen).filter((j) => resumen[j] === 'presente');
  } else {
    const { jugadores, convocatoria } = await jugadoresDelEvento(
      db,
      clubUid,
      tipo,
      evento.id,
      String(d.equipo_uid ?? ''),
    );
    esperados = jugadores;
    if (convocatoria) {
      const rechazadas = await db
        .collection(`clubs/${clubUid}/convocatorias/${tipo}_${evento.id}/respuestas`)
        .where('estado', '==', 'rechazada')
        .get();
      const fuera = new Set(rechazadas.docs.map((r) => r.id));
      esperados = esperados.filter((j) => !fuera.has(j));
    }
  }
  if (esperados.length === 0) return [];
  const formularios = await db.getAll(
    ...esperados.map((j) => db.doc(`clubs/${clubUid}/bienestar/${evento.id}_${j}_${fase}`)),
  );
  const hechos = new Set(formularios.filter((f) => f.exists).map((f) => f.id));
  return esperados.filter((j) => !hechos.has(`${evento.id}_${j}_${fase}`));
}

async function eventosEnVentana(
  db: Firestore,
  tipo: TipoEvento,
  fase: Fase,
  ahora: Date,
): Promise<QueryDocumentSnapshot[]> {
  const col = db.collectionGroup(tipo === 'partido' ? 'partidos' : 'entrenamientos');
  if (fase === 'pre') {
    const v = ventana(ahora, RECORDATORIOS.bienestarPreHorasAntes * 60);
    return (
      await col.where('fecha_inicio', '>', v.desde).where('fecha_inicio', '<=', v.hasta).get()
    ).docs;
  }
  const v = ventana(ahora, -RECORDATORIOS.bienestarPostHorasDespues * 60);
  if (tipo === 'entrenamiento') {
    return (await col.where('fecha_fin', '>', v.desde).where('fecha_fin', '<=', v.hasta).get())
      .docs;
  }
  // Partidos: el final depende de su configuración; se buscan por inicio y se filtran.
  const desde = new Date(v.desde.getTime() - RECORDATORIOS.partidoMaxMin * MIN);
  const snap = await col
    .where('fecha_inicio', '>', desde)
    .where('fecha_inicio', '<=', v.hasta)
    .get();
  return snap.docs.filter((s) => dentro(finEvento('partido', s.data()), v));
}

async function recordatoriosBienestar(db: Firestore, ahora: Date): Promise<Destino[]> {
  const combinaciones: [TipoEvento, Fase][] = [
    ['entrenamiento', 'pre'],
    ['partido', 'pre'],
    ['entrenamiento', 'post'],
    ['partido', 'post'],
  ];
  const destinos = await Promise.all(
    combinaciones.map(async ([tipo, fase]) => {
      const eventos = await eventosEnVentana(db, tipo, fase, ahora);
      const porEvento = await Promise.all(
        eventos.map(async (e) => {
          const d = e.data();
          if (d.estado === 'cancelado' || d.eliminado_en) return [];
          const clubUid = clubDe(e);
          const jugadores = await sinFormulario(db, clubUid, tipo, e, fase);
          return porJugador(db, clubUid, jugadores, (jugador, nombre) => ({
            id: idSeguro('recordatorio_bienestar', fase, e.id, jugador),
            clubUid,
            tipo: 'recordatorio_bienestar',
            tituloKey: `push.recordatorio_bienestar.${fase}`,
            cuerpoKey: 'push.recordatorio_bienestar.cuerpo',
            params: {
              jugador: nombre,
              evento_tipo: tipo,
              titulo: String((tipo === 'partido' ? d.rival : d.titulo) ?? ''),
            },
            ref: { tipo, uid: e.id },
            jugadorUid: jugador,
          }));
        }),
      );
      return porEvento.flat();
    }),
  );
  return destinos.flat();
}

/** Ejecución programada: todos los recordatorios del momento, en un único envío. */
export async function enviarRecordatorios(
  { db, push }: Contexto,
  ahora: Date = new Date(),
): Promise<{ destinos: number }> {
  const destinos = [
    ...(await recordatoriosConvocatoria(db, ahora)),
    ...(await recordatoriosBienestar(db, ahora)),
  ];
  if (destinos.length > 0) await notificar(db, push, destinos);
  return { destinos: destinos.length };
}
