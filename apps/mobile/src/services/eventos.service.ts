import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
  type QueryConstraint,
  type Transaction,
  type Unsubscribe,
} from 'firebase/firestore';

import { resumenTexto } from '../domain/coordinador/auditoria';
import { AppError } from '../domain/errors';
import { claveAgenda, esGestionable } from '../domain/eventos/evento';
import { cargarPorTramos } from '../domain/eventos/historial';
import {
  aplicarCambios,
  resumenCancelacionSerie,
  type CambiosSerie,
} from '../domain/eventos/serie';
import {
  esCambioImportante,
  fechaAuditoria,
  resumenCambio,
  type DatosClaveEvento,
} from '../domain/eventos/validacion';
import { intervaloPartido, type Intervalo } from '../domain/intervalos';
import { claveLista, rangoEnVentanaCalendario } from '../domain/offline/cache';
import { getDb } from '../firebase';
import type {
  AgendaEvento,
  CancelacionSerie,
  Convocatoria,
  Entrenamiento,
  EventoTipo,
  NewEntity,
  Partido,
} from '../models';
import { suscribirConCache } from './cache.service';
import { writeAudit } from './auditoria.service';
import { withFirebaseErrors } from './errors';
import {
  conNulos,
  docRef,
  listEntities,
  subscribeEntities,
  subscribeEntity,
  writeCreate,
  writeUpdate,
  type MetaSnapshot,
} from './firestore-base.service';
import { fromFirestore } from './firestore-mappers';
import { paths } from './paths';

/**
 * Entrenamientos y partidos (§8.3, RF-002, RF-013): lecturas por rango de fechas para el
 * calendario y el historial, alta (con repetición semanal), edición con detección del cambio de
 * última hora y cancelación. Cada escritura de un evento actualiza en el mismo batch o
 * transacción su documento de `agenda` (ocupación para detectar conflictos, ADR-0034).
 */

export interface EventosRango {
  entrenamientos: Entrenamiento[];
  partidos: Partido[];
}

/** Todos los equipos (coordinador) o una lista de equipos (el resto de roles, ADR-0036). */
export type AlcanceEventos = readonly string[] | 'all';

const TIPOS: readonly EventoTipo[] = ['entrenamiento', 'partido'];

const rango = (desde: Date, hasta: Date): QueryConstraint[] => [
  where('fecha_inicio', '>=', desde),
  where('fecha_inicio', '<', hasta),
];

interface Consulta {
  tipo: EventoTipo;
  constraints: QueryConstraint[];
}

/**
 * Una consulta por colección (coordinador) o por colección y equipo: las reglas autorizan la
 * lectura equipo a equipo, así que cada consulta filtra por igualdad en `equipo_uid`. Con
 * `tipos` se consulta solo esa colección.
 */
function consultas(
  alcance: AlcanceEventos,
  desde: Date,
  hasta: Date,
  tipos: readonly EventoTipo[] = TIPOS,
): Consulta[] {
  if (alcance === 'all') return tipos.map((tipo) => ({ tipo, constraints: rango(desde, hasta) }));
  return [...new Set(alcance)].flatMap((equipo) =>
    tipos.map((tipo) => ({
      tipo,
      constraints: [where('equipo_uid', '==', equipo), ...rango(desde, hasta)],
    })),
  );
}

function coleccion(clubId: string, tipo: EventoTipo): string {
  return tipo === 'partido' ? paths.partidos(clubId) : paths.entrenamientos(clubId);
}

function unir(resultados: readonly { tipo: EventoTipo; lista: unknown[] }[]): EventosRango {
  const entrenamientos = new Map<string, Entrenamiento>();
  const partidos = new Map<string, Partido>();
  for (const { tipo, lista } of resultados) {
    for (const item of lista) {
      if (tipo === 'partido') partidos.set((item as Partido).uid, item as Partido);
      else entrenamientos.set((item as Entrenamiento).uid, item as Entrenamiento);
    }
  }
  return { entrenamientos: [...entrenamientos.values()], partidos: [...partidos.values()] };
}

/** Eventos con inicio en `[desde, hasta)`, en tiempo real. */
export function subscribeEventos(
  clubId: string,
  alcance: AlcanceEventos,
  desde: Date,
  hasta: Date,
  onData: (eventos: EventosRango) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  const lista = consultas(alcance, desde, hasta);
  if (lista.length === 0) {
    // Sin equipos: lista vacía, entregada fuera de la llamada (como haría Firestore).
    const timer = setTimeout(() => onData({ entrenamientos: [], partidos: [] }), 0);
    return () => clearTimeout(timer);
  }
  const suscribir = (
    entregar: (eventos: EventosRango, meta?: MetaSnapshot) => void,
    fallar: (error: AppError) => void,
  ): Unsubscribe => {
    const ultimos = new Map<number, unknown[]>();
    const enCache = new Map<number, boolean>();
    const unsubs = lista.map((consulta, i) =>
      subscribeEntities<Entrenamiento | Partido>(
        coleccion(clubId, consulta.tipo),
        consulta.constraints,
        (items, meta) => {
          ultimos.set(i, items);
          enCache.set(i, meta?.fromCache === true);
          if (ultimos.size === lista.length) {
            entregar(unir(lista.map((c, j) => ({ tipo: c.tipo, lista: ultimos.get(j) ?? [] }))), {
              fromCache: [...enCache.values()].some(Boolean),
            });
          }
        },
        fallar,
      ),
    );
    return () => unsubs.forEach((u) => u());
  };
  // Sin conexión se ve el calendario de los ±30 días de hoy (§13).
  if (!rangoEnVentanaCalendario(desde, hasta, new Date())) return suscribir(onData, onError);
  return suscribirConCache<EventosRango>(
    `eventos:${clubId}:${claveLista(alcance)}:${desde.getTime()}:${hasta.getTime()}`,
    suscribir,
    onData,
    onError,
  );
}

/** Lectura puntual (historial, Inicio): misma forma que `subscribeEventos`. */
export async function cargarEventos(
  clubId: string,
  alcance: AlcanceEventos,
  desde: Date,
  hasta: Date,
  /** Solo estos tipos (una colección menos que leer); por defecto, los dos. */
  tipos: readonly EventoTipo[] = TIPOS,
): Promise<EventosRango> {
  const lista = consultas(alcance, desde, hasta, tipos);
  const resultados = await Promise.all(
    lista.map(async (c) => ({
      tipo: c.tipo,
      lista: await listEntities<Entrenamiento | Partido>(coleccion(clubId, c.tipo), c.constraints),
    })),
  );
  return unir(resultados);
}

export interface TramoHistorial extends EventosRango {
  /** Hasta dónde seguir en la próxima carga (hacia atrás); `null` si se llegó a `desde`. */
  siguiente: Date | null;
}

/**
 * Un tramo del historial (BL-10, ADR-0081): los eventos de `[desde, hasta)` más recientes, leídos
 * hacia atrás desde `hasta` hasta reunir unos 30 o llegar a `desde` (`cargarPorTramos`).
 */
export async function cargarTramoHistorial(
  clubId: string,
  alcance: AlcanceEventos,
  tipos: readonly EventoTipo[],
  desde: Date,
  hasta: Date,
): Promise<TramoHistorial> {
  const { lotes, siguiente } = await cargarPorTramos(
    (tramo) => cargarEventos(clubId, alcance, tramo.inicio, tramo.fin, tipos),
    (lote) => lote.entrenamientos.length + lote.partidos.length,
    desde,
    hasta,
  );
  return {
    entrenamientos: lotes.flatMap((l) => l.entrenamientos),
    partidos: lotes.flatMap((l) => l.partidos),
    siguiente,
  };
}

export function subscribeEvento(
  clubId: string,
  tipo: EventoTipo,
  uid: string,
  onData: (evento: Entrenamiento | Partido | null) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  const ruta = tipo === 'partido' ? paths.partido(clubId, uid) : paths.entrenamiento(clubId, uid);
  return suscribirConCache<Entrenamiento | Partido | null>(
    `evento:${clubId}:${tipo}:${uid}`,
    (entregar, fallar) => subscribeEntity<Entrenamiento | Partido>(ruta, entregar, fallar),
    onData,
    onError,
  );
}

/** Ocupación de la temporada en `[desde, hasta)` para detectar conflictos (ADR-0034). */
export async function cargarAgenda(
  clubId: string,
  temporadaUid: string,
  desde: Date,
  hasta: Date,
): Promise<AgendaEvento[]> {
  return listEntities<AgendaEvento>(paths.agenda(clubId), [
    where('temporada_uid', '==', temporadaUid),
    ...rango(desde, hasta),
  ]);
}

/** Los entrenamientos de una serie (BL-11): las reglas autorizan la lectura por equipo. */
export async function cargarSerie(
  clubId: string,
  equipoUid: string,
  serieUid: string,
): Promise<Entrenamiento[]> {
  return listEntities<Entrenamiento>(paths.entrenamientos(clubId), [
    where('equipo_uid', '==', equipoUid),
    where('serie_uid', '==', serieUid),
  ]);
}

/**
 * ID nuevo para un evento, generado en el cliente al abrir el formulario: reintentar el mismo
 * guardado (p. ej. tras un error de red) escribe los mismos documentos (§5 idempotencia).
 */
export function nuevoIdEvento(clubId: string): string {
  return doc(collection(getDb(), paths.entrenamientos(clubId))).id;
}

/** IDs de una serie: el primero es el del formulario y el resto `{id}-002`, `{id}-003`… */
export function idsSerie(base: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) =>
    i === 0 ? base : `${base}-${String(i + 1).padStart(3, '0')}`,
  );
}

// ---------------------------------------------------------------------------------------
// Agenda
// ---------------------------------------------------------------------------------------

function agendaDe(
  tipo: EventoTipo,
  uid: string,
  evento: { equipo_uid: string; temporada_uid: string; recurso_uids: string[]; estado: string },
  intervalo: Intervalo,
): NewEntity<AgendaEvento> {
  return {
    evento_tipo: tipo,
    evento_uid: uid,
    equipo_uid: evento.equipo_uid,
    temporada_uid: evento.temporada_uid,
    fecha_inicio: intervalo.inicio,
    fecha_fin: intervalo.fin,
    recurso_uids: evento.recurso_uids,
    cancelado: evento.estado === 'cancelado',
  };
}

function agendaRef(clubId: string, tipo: EventoTipo, uid: string) {
  return docRef(`${paths.agenda(clubId)}/${claveAgenda(tipo, uid)}`);
}

// ---------------------------------------------------------------------------------------
// Alta
// ---------------------------------------------------------------------------------------

export type DatosEntrenamiento = Pick<
  Entrenamiento,
  'equipo_uid' | 'temporada_uid' | 'lugar' | 'recurso_uids' | 'titulo' | 'descripcion' | 'objetivos'
>;

/**
 * Crea un entrenamiento o una serie (repetición semanal) en un único batch: cada evento con su
 * agenda. `ids` y `intervalos` van en paralelo. Los de una serie llevan `serie_uid` (el primer
 * ID) para editarlos o cancelarlos juntos (BL-11).
 */
export async function crearEntrenamientos(
  clubId: string,
  actorUid: string,
  datos: DatosEntrenamiento,
  intervalos: readonly Intervalo[],
  ids: readonly string[],
): Promise<string[]> {
  if (intervalos.length === 0 || intervalos.length !== ids.length) {
    throw new AppError('invalid-data', 'errors.unknown');
  }
  return withFirebaseErrors(async () => {
    const batch = writeBatch(getDb());
    const serie = ids.length > 1 ? { serie_uid: ids[0] } : {};
    intervalos.forEach((intervalo, i) => {
      const uid = ids[i] ?? '';
      const entrenamiento: NewEntity<Entrenamiento> = {
        ...datos,
        ...serie,
        fecha_inicio: intervalo.inicio,
        fecha_fin: intervalo.fin,
        estado: 'programado',
      };
      writeCreate(batch, docRef(paths.entrenamiento(clubId, uid)), entrenamiento, actorUid);
      writeCreate(
        batch,
        agendaRef(clubId, 'entrenamiento', uid),
        agendaDe('entrenamiento', uid, entrenamiento, intervalo),
        actorUid,
      );
    });
    await batch.commit();
    return [...ids];
  });
}

export type DatosPartido = Pick<
  Partido,
  | 'equipo_uid'
  | 'temporada_uid'
  | 'rival'
  | 'condicion'
  | 'fecha_inicio'
  | 'hora_concentracion'
  | 'lugar'
  | 'recurso_uids'
  | 'competicion'
  | 'jornada'
  | 'configuracion'
  | 'sistema_juego_uid'
>;

export async function crearPartido(
  clubId: string,
  actorUid: string,
  datos: DatosPartido,
  id: string,
): Promise<string> {
  const partido: NewEntity<Partido> = {
    ...datos,
    estado: 'programado',
    parte_actual: 0,
    reloj: { segundos_pausados: 0 },
    marcador: { propio: 0, rival: 0 },
    alineacion: [],
    asistencia_validada: false,
    acta_cerrada: false,
  };
  return withFirebaseErrors(async () => {
    const batch = writeBatch(getDb());
    writeCreate(batch, docRef(paths.partido(clubId, id)), partido, actorUid);
    writeCreate(
      batch,
      agendaRef(clubId, 'partido', id),
      agendaDe('partido', id, partido, intervaloPartido(partido)),
      actorUid,
    );
    await batch.commit();
    return id;
  });
}

// ---------------------------------------------------------------------------------------
// Edición (cambio de última hora) y cancelación
// ---------------------------------------------------------------------------------------

async function leer<T extends { uid: string }>(tx: Transaction, path: string): Promise<T | null> {
  const snap = await tx.get(docRef(path));
  const data = snap.data();
  return snap.exists() && data ? fromFirestore<T>(snap.id, data) : null;
}

function rutaEvento(clubId: string, tipo: EventoTipo, uid: string): string {
  return tipo === 'partido' ? paths.partido(clubId, uid) : paths.entrenamiento(clubId, uid);
}

interface Lectura<T> {
  evento: T;
  convocatoria: Convocatoria | null;
  convocatoriaPublicada: boolean;
  agendaExiste: boolean;
}

/** Lee el evento, su convocatoria y su agenda; `null` si ya no sigue `programado`. */
async function leerSiGestionable<T extends Entrenamiento | Partido>(
  tx: Transaction,
  clubId: string,
  tipo: EventoTipo,
  uid: string,
): Promise<Lectura<T> | null> {
  const [evento, agenda] = await Promise.all([
    leer<T>(tx, rutaEvento(clubId, tipo, uid)),
    tx.get(agendaRef(clubId, tipo, uid)),
  ]);
  if (!evento || evento.eliminado_en || !esGestionable(evento)) return null;
  const convocatoria = evento.convocatoria_uid
    ? await leer<Convocatoria>(tx, paths.convocatoria(clubId, evento.convocatoria_uid))
    : null;
  return {
    evento,
    convocatoria: convocatoria && !convocatoria.eliminado_en ? convocatoria : null,
    convocatoriaPublicada: Boolean(
      convocatoria && !convocatoria.eliminado_en && convocatoria.estado === 'publicada',
    ),
    agendaExiste: agenda.exists(),
  };
}

/** Lee el evento (debe seguir `programado`), su convocatoria y su agenda. */
async function leerParaCambiar<T extends Entrenamiento | Partido>(
  tx: Transaction,
  clubId: string,
  tipo: EventoTipo,
  uid: string,
): Promise<Lectura<T>> {
  const lectura = await leerSiGestionable<T>(tx, clubId, tipo, uid);
  if (!lectura) throw new AppError('conflict', 'errors.conflict');
  return lectura;
}

/**
 * El evento elegido y los siguientes de su serie (BL-11): el primero debe seguir programado; de
 * los demás se quedan los que lo siguen y son de la misma serie.
 */
async function leerSerie(
  tx: Transaction,
  clubId: string,
  uids: readonly string[],
): Promise<{ uid: string; lectura: Lectura<Entrenamiento> }[]> {
  const lecturas = await Promise.all(
    uids.map((uid) => leerSiGestionable<Entrenamiento>(tx, clubId, 'entrenamiento', uid)),
  );
  const primera = lecturas[0];
  if (!primera) throw new AppError('conflict', 'errors.conflict');
  const serie = primera.evento.serie_uid;
  return uids.flatMap((uid, i) => {
    const lectura = lecturas[i];
    return lectura && (i === 0 || (serie && lectura.evento.serie_uid === serie))
      ? [{ uid, lectura }]
      : [];
  });
}

/** La convocatoria guarda una copia de la fecha y el lugar del evento: se mantiene al día. */
function actualizarCopiaConvocatoria(
  tx: Transaction,
  clubId: string,
  actorUid: string,
  convocatoria: Convocatoria | null,
  fecha: Date,
  lugar: string,
): void {
  if (!convocatoria || convocatoria.estado === 'cancelada') return;
  if (convocatoria.fecha_evento.getTime() === fecha.getTime() && convocatoria.lugar === lugar) {
    return;
  }
  writeUpdate(
    tx,
    docRef(paths.convocatoria(clubId, convocatoria.uid)),
    { fecha_evento: fecha, lugar },
    actorUid,
  );
}

function escribirAgenda(
  tx: Transaction,
  clubId: string,
  actorUid: string,
  tipo: EventoTipo,
  uid: string,
  datos: NewEntity<AgendaEvento>,
  existe: boolean,
): void {
  const ref = agendaRef(clubId, tipo, uid);
  if (existe) writeUpdate(tx, ref, datos, actorUid);
  else writeCreate(tx, ref, datos, actorUid);
}

export interface ResultadoEdicion {
  /** Se marcó `cambio_importante_en` (convocatoria publicada y cambio de fecha, hora o lugar). */
  cambioImportante: boolean;
}

const OPCIONALES_ENTRENAMIENTO = ['titulo', 'descripcion', 'objetivos'] as const;

type DatosEdicionEntrenamiento = Omit<DatosEntrenamiento, 'equipo_uid' | 'temporada_uid'>;

/**
 * Escribe la edición de un entrenamiento ya leído en la transacción: el evento (con el cambio de
 * última hora si toca), la copia de su convocatoria, su agenda y la auditoría. Devuelve si fue un
 * cambio de última hora.
 */
function escribirEdicionEntrenamiento(
  tx: Transaction,
  clubId: string,
  actorUid: string,
  uid: string,
  lectura: Lectura<Entrenamiento>,
  datos: DatosEdicionEntrenamiento,
  intervalo: Intervalo,
  etiqueta: string,
): boolean {
  const antes = lectura.evento;
  const claveAntes: DatosClaveEvento = {
    fecha_inicio: antes.fecha_inicio,
    fecha_fin: antes.fecha_fin,
    lugar: antes.lugar,
  };
  const claveDespues: DatosClaveEvento = {
    fecha_inicio: intervalo.inicio,
    fecha_fin: intervalo.fin,
    lugar: datos.lugar,
  };
  const cambioImportante = esCambioImportante(
    claveAntes,
    claveDespues,
    lectura.convocatoriaPublicada,
  );
  const cambios = {
    ...conNulos(datos, OPCIONALES_ENTRENAMIENTO),
    fecha_inicio: intervalo.inicio,
    fecha_fin: intervalo.fin,
    ...(cambioImportante ? { cambio_importante_en: serverTimestamp() } : {}),
  };
  writeUpdate(tx, docRef(paths.entrenamiento(clubId, uid)), cambios, actorUid);
  actualizarCopiaConvocatoria(
    tx,
    clubId,
    actorUid,
    lectura.convocatoria,
    intervalo.inicio,
    datos.lugar,
  );
  escribirAgenda(
    tx,
    clubId,
    actorUid,
    'entrenamiento',
    uid,
    agendaDe('entrenamiento', uid, { ...antes, recurso_uids: datos.recurso_uids }, intervalo),
    lectura.agendaExiste,
  );
  if (cambioImportante) {
    writeAudit(tx, clubId, actorUid, {
      accion: 'cambio_ultima_hora',
      entidad: 'entrenamiento',
      entidad_uid: uid,
      resumen: resumenTexto(resumenCambio(etiqueta, claveAntes, claveDespues)),
    });
  }
  return cambioImportante;
}

export async function actualizarEntrenamiento(
  clubId: string,
  actorUid: string,
  uid: string,
  datos: DatosEdicionEntrenamiento,
  intervalo: Intervalo,
  /** Nombre del equipo para el resumen de la auditoría. */
  etiqueta: string,
): Promise<ResultadoEdicion> {
  return withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const lectura = await leerParaCambiar<Entrenamiento>(tx, clubId, 'entrenamiento', uid);
      const cambioImportante = escribirEdicionEntrenamiento(
        tx,
        clubId,
        actorUid,
        uid,
        lectura,
        datos,
        intervalo,
        etiqueta,
      );
      return { cambioImportante };
    }),
  );
}

export interface ResultadoEdicionSerie {
  /** Entrenamientos editados (los que seguían programados). */
  actualizados: number;
  /** De ellos, con la convocatoria publicada y cambio de fecha, hora o lugar. */
  cambiosImportantes: number;
}

/**
 * Edita un entrenamiento y los siguientes de su serie (BL-11, ADR-0080) en una transacción: a
 * cada uno se le aplican los mismos cambios (`aplicarCambios`), con su agenda, su convocatoria y
 * su cambio de última hora. Se saltan los que ya no siguen programados.
 */
export async function actualizarSerieEntrenamientos(
  clubId: string,
  actorUid: string,
  /** El entrenamiento editado y los siguientes de su serie (el editado, el primero). */
  uids: readonly string[],
  cambios: CambiosSerie,
  /** Nombre del equipo para la auditoría. */
  equipo: string,
): Promise<ResultadoEdicionSerie> {
  return withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const serie = await leerSerie(tx, clubId, uids);
      let cambiosImportantes = 0;
      for (const { uid, lectura } of serie) {
        const { intervalo, datos } = aplicarCambios(lectura.evento, cambios);
        const etiqueta = [equipo, datos.titulo].filter(Boolean).join(' · ');
        if (
          escribirEdicionEntrenamiento(
            tx,
            clubId,
            actorUid,
            uid,
            lectura,
            datos,
            intervalo,
            etiqueta,
          )
        ) {
          cambiosImportantes += 1;
        }
      }
      return { actualizados: serie.length, cambiosImportantes };
    }),
  );
}

const OPCIONALES_PARTIDO = ['hora_concentracion', 'jornada', 'sistema_juego_uid'] as const;

export async function actualizarPartido(
  clubId: string,
  actorUid: string,
  uid: string,
  datos: Omit<DatosPartido, 'equipo_uid' | 'temporada_uid'>,
  etiqueta: string,
): Promise<ResultadoEdicion> {
  return withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const lectura = await leerParaCambiar<Partido>(tx, clubId, 'partido', uid);
      const antes = lectura.evento;
      const claveAntes: DatosClaveEvento = {
        fecha_inicio: antes.fecha_inicio,
        hora_concentracion: antes.hora_concentracion ?? null,
        lugar: antes.lugar,
      };
      const claveDespues: DatosClaveEvento = {
        fecha_inicio: datos.fecha_inicio,
        hora_concentracion: datos.hora_concentracion ?? null,
        lugar: datos.lugar,
      };
      const cambioImportante = esCambioImportante(
        claveAntes,
        claveDespues,
        lectura.convocatoriaPublicada,
      );
      writeUpdate(
        tx,
        docRef(paths.partido(clubId, uid)),
        {
          ...conNulos(datos, OPCIONALES_PARTIDO),
          ...(cambioImportante ? { cambio_importante_en: serverTimestamp() } : {}),
        },
        actorUid,
      );
      actualizarCopiaConvocatoria(
        tx,
        clubId,
        actorUid,
        lectura.convocatoria,
        datos.fecha_inicio,
        datos.lugar,
      );
      escribirAgenda(
        tx,
        clubId,
        actorUid,
        'partido',
        uid,
        agendaDe(
          'partido',
          uid,
          { ...antes, recurso_uids: datos.recurso_uids },
          intervaloPartido(datos),
        ),
        lectura.agendaExiste,
      );
      if (cambioImportante) {
        writeAudit(tx, clubId, actorUid, {
          accion: 'cambio_ultima_hora',
          entidad: 'partido',
          entidad_uid: uid,
          resumen: resumenTexto(resumenCambio(etiqueta, claveAntes, claveDespues)),
        });
      }
      return { cambioImportante };
    }),
  );
}

/**
 * Cancela un evento ya leído en la transacción: estado `cancelado` con el motivo, su convocatoria
 * (borrador o publicada) cancelada y la agenda liberada.
 */
function escribirCancelacion(
  tx: Transaction,
  clubId: string,
  actorUid: string,
  tipo: EventoTipo,
  uid: string,
  lectura: Lectura<Entrenamiento | Partido>,
  motivo: string,
  serie?: CancelacionSerie,
): void {
  const evento = lectura.evento;
  const intervalo =
    tipo === 'partido'
      ? intervaloPartido(evento as Partido)
      : { inicio: evento.fecha_inicio, fin: (evento as Entrenamiento).fecha_fin };
  writeUpdate(
    tx,
    docRef(rutaEvento(clubId, tipo, uid)),
    {
      estado: 'cancelado',
      motivo_cancelacion: motivo.trim(),
      ...(serie ? { cancelacion_serie: serie } : {}),
    },
    actorUid,
  );
  const conv = lectura.convocatoria;
  if (conv && (conv.estado === 'borrador' || conv.estado === 'publicada')) {
    writeUpdate(
      tx,
      docRef(paths.convocatoria(clubId, conv.uid)),
      { estado: 'cancelada' },
      actorUid,
    );
  }
  escribirAgenda(
    tx,
    clubId,
    actorUid,
    tipo,
    uid,
    agendaDe(tipo, uid, { ...evento, estado: 'cancelado' }, intervalo),
    lectura.agendaExiste,
  );
}

/**
 * Cancela un evento `programado` con su motivo (§8.3): estado `cancelado`, la agenda deja de
 * ocupar los recursos, su convocatoria (borrador o publicada) se cancela y queda en la auditoría.
 */
export async function cancelarEvento(
  clubId: string,
  actorUid: string,
  tipo: EventoTipo,
  uid: string,
  motivo: string,
  etiqueta: string,
): Promise<void> {
  await withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const lectura = await leerParaCambiar<Entrenamiento | Partido>(tx, clubId, tipo, uid);
      escribirCancelacion(tx, clubId, actorUid, tipo, uid, lectura, motivo);
      writeAudit(tx, clubId, actorUid, {
        accion: 'cancelacion_evento',
        entidad: tipo,
        entidad_uid: uid,
        resumen: resumenTexto(
          `${etiqueta} · ${fechaAuditoria(lectura.evento.fecha_inicio)} · ${motivo.trim()}`,
        ),
      });
    }),
  );
}

/**
 * Cancela un entrenamiento y los siguientes de su serie (BL-11, ADR-0080) en una transacción,
 * con el mismo motivo. Cada uno lleva `cancelacion_serie` (las notificaciones se agrupan en una)
 * y la auditoría guarda una sola entrada. Se saltan los que ya no siguen programados; devuelve
 * cuántos se cancelaron.
 */
export async function cancelarSerie(
  clubId: string,
  actorUid: string,
  /** El entrenamiento elegido y los siguientes de su serie (el elegido, el primero). */
  uids: readonly string[],
  motivo: string,
  /** Nombre del equipo para la auditoría. */
  equipo: string,
): Promise<number> {
  return withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const serie = await leerSerie(tx, clubId, uids);
      const primera = serie[0];
      if (!primera) throw new AppError('conflict', 'errors.conflict');
      const cancelacion: CancelacionSerie | undefined =
        serie.length > 1
          ? {
              desde_uid: primera.uid,
              desde: primera.lectura.evento.fecha_inicio,
              total: serie.length,
            }
          : undefined;
      for (const { uid, lectura } of serie) {
        escribirCancelacion(
          tx,
          clubId,
          actorUid,
          'entrenamiento',
          uid,
          lectura,
          motivo,
          cancelacion,
        );
      }
      const etiqueta = [equipo, primera.lectura.evento.titulo].filter(Boolean).join(' · ');
      writeAudit(tx, clubId, actorUid, {
        accion: 'cancelacion_evento',
        entidad: 'entrenamiento',
        entidad_uid: primera.uid,
        resumen: resumenTexto(
          resumenCancelacionSerie(
            etiqueta,
            serie.map((e) => e.lectura.evento),
            motivo,
          ),
        ),
      });
      return serie.length;
    }),
  );
}
