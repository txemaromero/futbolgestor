import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';

import { AppError } from '../domain/errors';
import { claveAgenda } from '../domain/eventos/evento';
import { intervaloPartido } from '../domain/intervalos';
import {
  actasDelPartido,
  ajustarSanciones,
  cambiosEstadisticas,
  jugadoresAfectados,
  jugoSegunFila,
  ordenCierre,
  type ActaJugador,
  type AjusteSancion,
} from '../domain/partido/correccionActa';
import { estadisticasPartido, jugaron } from '../domain/partido/estadisticas';
import { marcador, type IncidenciaPartido } from '../domain/partido/incidencias';
import {
  formatoMinuto,
  minutoInicioParte,
  minutoPartido,
  segundosPausadosAlReanudar,
} from '../domain/partido/reloj';
import {
  amarillasComputables,
  descuentosSanciones,
  idSancion,
  sancionesDelPartido,
  type ConfigSanciones,
} from '../domain/partido/sanciones';
import { transicion, type AccionPartido } from '../domain/partido/stateMachine';
import { getDb } from '../firebase';
import type {
  ConfiguracionPartido,
  EntradaAlineacion,
  EstadisticasJugador,
  Incidencia,
  Partido,
  RelojPartido,
  Sancion,
  TipoIncidencia,
} from '../models';
import { writeAudit } from './auditoria.service';
import { withFirebaseErrors } from './errors';
import {
  auditOnRestore,
  auditOnSoftDelete,
  docRef,
  getEntity,
  listEntities,
  subscribeEntities,
  updateFields,
  writeCreate,
  writeUpdate,
} from './firestore-base.service';
import { fromFirestore } from './firestore-mappers';
import { paths } from './paths';

/**
 * Partido en vivo (§8.7): preparación (configuración y alineación), cambios de estado con su
 * incidencia automática, incidencias del staff y cierre del acta con estadísticas y sanciones.
 */
export interface ActorPartido {
  /** UID de Auth (auditoría). */
  actorUid: string;
  /** persona_uid (`registrado_por`, `acta_cerrada_por`). */
  personaUid: string;
}

export function subscribeIncidencias(
  clubId: string,
  partidoUid: string,
  onData: (incidencias: Incidencia[]) => void,
  onError: (e: AppError) => void,
): Unsubscribe {
  return subscribeEntities<Incidencia>(paths.incidencias(clubId, partidoUid), [], onData, onError);
}

/** Sistema y alineación: solo con el partido programado (lo imponen las reglas). */
export interface PreparacionPartido {
  sistema_juego_uid?: string | null;
  alineacion?: EntradaAlineacion[];
}

export async function guardarPreparacion(
  clubId: string,
  actorUid: string,
  partidoUid: string,
  datos: PreparacionPartido,
): Promise<void> {
  await updateFields(paths.partido(clubId, partidoUid), datos, actorUid);
}

/**
 * Partes y minutos por parte (solo `programado`). La duración del partido cambia, así que su
 * `agenda` (detección de conflictos, ADR-0034) se actualiza en la misma transacción.
 */
export async function guardarConfiguracion(
  clubId: string,
  actorUid: string,
  partidoUid: string,
  configuracion: ConfiguracionPartido,
): Promise<void> {
  const ref = docRef(paths.partido(clubId, partidoUid));
  const agendaRef = docRef(`${paths.agenda(clubId)}/${claveAgenda('partido', partidoUid)}`);
  await withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const [snap, agenda] = await Promise.all([tx.get(ref), tx.get(agendaRef)]);
      const data = snap.data();
      if (!snap.exists() || !data) throw new AppError('not-found', 'errors.notFound');
      const p = fromFirestore<Partido>(snap.id, data);
      if (p.estado !== 'programado') throw new AppError('conflict', 'errors.conflict');
      writeUpdate(tx, ref, { configuracion }, actorUid);
      if (agenda.exists()) {
        const { fin } = intervaloPartido({ fecha_inicio: p.fecha_inicio, configuracion });
        writeUpdate(tx, agendaRef, { fecha_fin: fin }, actorUid);
      }
    }),
  );
}

/** El reloj tras una acción: las marcas de inicio y pausa son la hora del servidor. */
function relojTras(accion: AccionPartido, reloj: RelojPartido, ahora: Date): object {
  switch (accion) {
    case 'iniciar':
    case 'iniciar_parte':
      return { parte_iniciada_en: serverTimestamp(), pausado_desde: null, segundos_pausados: 0 };
    case 'pausar':
      return { ...reloj, pausado_desde: serverTimestamp() };
    case 'reanudar':
      return {
        ...reloj,
        pausado_desde: null,
        segundos_pausados: segundosPausadosAlReanudar(reloj, ahora),
      };
    case 'fin_parte':
      return reloj.pausado_desde ? reloj : { ...reloj, pausado_desde: serverTimestamp() };
  }
}

interface IncidenciaAutomatica {
  /** ID determinista para inicio y fin de parte: dos dispositivos no las duplican. */
  id: string | null;
  tipo: TipoIncidencia;
  parte: number;
  minuto: number;
  minuto_anadido: number;
}

function incidenciaAutomatica(
  accion: AccionPartido,
  p: Partido,
  parteNueva: number,
  ahora: Date,
): IncidenciaAutomatica | null {
  const porParte = p.configuracion.minutos_por_parte;
  if (accion === 'iniciar' || accion === 'iniciar_parte') {
    return {
      id: `inicio-parte-${parteNueva}`,
      tipo: 'inicio_parte',
      parte: parteNueva,
      minuto: minutoInicioParte(parteNueva, porParte),
      minuto_anadido: 0,
    };
  }
  if (accion === 'reanudar') return null;
  const m = minutoPartido(p, ahora) ?? { minuto: porParte * p.parte_actual, anadido: 0 };
  return {
    id: accion === 'fin_parte' ? `fin-parte-${p.parte_actual}` : null,
    tipo: accion === 'fin_parte' ? 'fin_parte' : 'pausa_hidratacion',
    parte: p.parte_actual,
    minuto: m.minuto,
    minuto_anadido: m.anadido,
  };
}

/**
 * Iniciar, pausar (hidratación), reanudar, terminar una parte o empezar la siguiente. En una
 * transacción: se comprueba la transición sobre el estado actual del servidor, se actualizan
 * estado, parte y reloj y se registra la incidencia automática.
 */
export async function aplicarAccion(
  clubId: string,
  actor: ActorPartido,
  partidoUid: string,
  accion: AccionPartido,
  ahora: Date,
): Promise<void> {
  const ref = docRef(paths.partido(clubId, partidoUid));
  await withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.data();
      if (!snap.exists() || !data) throw new AppError('not-found', 'errors.notFound');
      const p = fromFirestore<Partido>(snap.id, data);
      const sig = p.acta_cerrada ? null : transicion(p, accion);
      if (!sig) throw new AppError('conflict', 'errors.conflict');

      writeUpdate(
        tx,
        ref,
        {
          estado: sig.estado,
          parte_actual: sig.parte_actual,
          reloj: relojTras(accion, p.reloj, ahora),
        },
        actor.actorUid,
      );
      const auto = incidenciaAutomatica(accion, p, sig.parte_actual, ahora);
      if (auto) {
        const base = paths.incidencias(clubId, partidoUid);
        const incRef = auto.id ? docRef(`${base}/${auto.id}`) : doc(collection(getDb(), base));
        writeCreate(
          tx,
          incRef,
          {
            equipo_uid: p.equipo_uid,
            tipo: auto.tipo,
            equipo: 'propio',
            parte: auto.parte,
            minuto: auto.minuto,
            minuto_anadido: auto.minuto_anadido,
            anulada: false,
            registrado_por: actor.personaUid,
            registrado_en: serverTimestamp(),
          },
          actor.actorUid,
        );
      }
    }),
  );
}

/** Lo que el staff registra (ya validado con `prepararIncidencia`). */
export type DatosIncidencia = Pick<
  Incidencia,
  | 'tipo'
  | 'equipo'
  | 'parte'
  | 'minuto'
  | 'minuto_anadido'
  | 'jugador_uid'
  | 'sale_uid'
  | 'entra_uid'
  | 'asistencia_uid'
  | 'dorsal_rival'
>;

type PartidoRef = Pick<Partido, 'uid' | 'equipo_uid'>;

/**
 * Incidencia del staff y, en el mismo batch, el marcador del partido derivado de todas las
 * incidencias no anuladas (§8.7: nunca se suma a mano).
 */
export async function registrarIncidencia(
  clubId: string,
  actor: ActorPartido,
  partido: PartidoRef,
  datos: DatosIncidencia,
  incidencias: readonly IncidenciaPartido[],
): Promise<string> {
  const ref = doc(collection(getDb(), paths.incidencias(clubId, partido.uid)));
  const nueva: IncidenciaPartido = { ...datos, uid: ref.id, anulada: false, registrado_en: null };
  const batch = writeBatch(getDb());
  writeCreate(
    batch,
    ref,
    {
      ...datos,
      equipo_uid: partido.equipo_uid,
      anulada: false,
      registrado_por: actor.personaUid,
      registrado_en: serverTimestamp(),
    },
    actor.actorUid,
  );
  writeUpdate(
    batch,
    docRef(paths.partido(clubId, partido.uid)),
    { marcador: marcador([...incidencias, nueva]) },
    actor.actorUid,
  );
  await withFirebaseErrors(() => batch.commit());
  return ref.id;
}

/** Deshacer: anula la incidencia y recalcula el marcador. */
export async function anularIncidencia(
  clubId: string,
  actorUid: string,
  partido: PartidoRef,
  incidenciaUid: string,
  incidencias: readonly IncidenciaPartido[],
): Promise<void> {
  const batch = writeBatch(getDb());
  writeUpdate(
    batch,
    docRef(`${paths.incidencias(clubId, partido.uid)}/${incidenciaUid}`),
    { anulada: true },
    actorUid,
  );
  writeUpdate(
    batch,
    docRef(paths.partido(clubId, partido.uid)),
    { marcador: marcador(incidencias.filter((i) => i.uid !== incidenciaUid)) },
    actorUid,
  );
  await withFirebaseErrors(() => batch.commit());
}

/**
 * Corrige el minuto de una incidencia con el acta abierta (BL-17, ADR-0077). La parte no
 * cambia y el marcador tampoco, así que basta con la incidencia.
 */
export async function corregirMinutoIncidencia(
  clubId: string,
  actorUid: string,
  partidoUid: string,
  incidenciaUid: string,
  minuto: Pick<Incidencia, 'minuto' | 'minuto_anadido'>,
): Promise<void> {
  await updateFields(
    `${paths.incidencias(clubId, partidoUid)}/${incidenciaUid}`,
    { minuto: minuto.minuto, minuto_anadido: minuto.minuto_anadido },
    actorUid,
  );
}

/**
 * Amarillas computables de la temporada en el equipo antes de este partido (actas cerradas),
 * solo de los jugadores que han visto alguna hoy.
 */
async function amarillasPrevias(
  clubId: string,
  partido: Pick<Partido, 'uid' | 'equipo_uid' | 'temporada_uid'>,
  jugadores: readonly string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (jugadores.length === 0) return out;
  const cerrados = await listEntities<Partido>(paths.partidos(clubId), [
    where('equipo_uid', '==', partido.equipo_uid),
    where('temporada_uid', '==', partido.temporada_uid),
    where('acta_cerrada', '==', true),
  ]);
  const lecturas = cerrados
    .filter((p) => p.uid !== partido.uid)
    .flatMap((p) =>
      jugadores.map((j) =>
        getEntity<EstadisticasJugador>(`${paths.estadisticasJugador(clubId, p.uid)}/${j}`),
      ),
    );
  for (const s of await Promise.all(lecturas)) {
    if (s) out.set(s.jugador_uid, (out.get(s.jugador_uid) ?? 0) + amarillasComputables(s));
  }
  return out;
}

export interface CierreActa {
  partido: Partido;
  incidencias: readonly IncidenciaPartido[];
  /** Convocados (propios y externos). */
  convocados: readonly string[];
  config: ConfigSanciones;
}

export interface ResultadoCierre {
  sanciones: number;
  descuentos: number;
}

/**
 * Cierre del acta (irreversible, §8.7). En un único batch: resultado, `acta_cerrada`,
 * `estado = finalizado`, las `estadisticas_jugador` (§9.3), las sanciones nuevas, el
 * descuento de las vigentes de quien no jugó y la auditoría.
 */
export async function cerrarActa(
  clubId: string,
  actor: ActorPartido,
  cierre: CierreActa,
): Promise<ResultadoCierre> {
  const { partido, incidencias } = cierre;
  const stats = estadisticasPartido({
    alineacion: partido.alineacion,
    incidencias,
    convocados: cierre.convocados,
    configuracion: partido.configuracion,
  });
  const conAmarillas = stats.filter((s) => amarillasComputables(s) > 0).map((s) => s.jugador_uid);
  const [vigentes, previas] = await Promise.all([
    listEntities<Sancion>(paths.sanciones(clubId), [where('equipo_uid', '==', partido.equipo_uid)]),
    amarillasPrevias(clubId, partido, conAmarillas),
  ]);
  const nuevas = sancionesDelPartido(stats, previas, cierre.config);
  const descuentos = descuentosSanciones(
    vigentes,
    jugaron(partido.alineacion, incidencias),
    partido.uid,
  );
  const resultado = marcador(incidencias);

  const batch = writeBatch(getDb());
  writeUpdate(
    batch,
    docRef(paths.partido(clubId, partido.uid)),
    {
      estado: 'finalizado',
      marcador: resultado,
      acta_cerrada: true,
      acta_cerrada_en: serverTimestamp(),
      acta_cerrada_por: actor.personaUid,
    },
    actor.actorUid,
  );
  for (const s of stats) {
    writeCreate(
      batch,
      docRef(`${paths.estadisticasJugador(clubId, partido.uid)}/${s.jugador_uid}`),
      { ...s, equipo_uid: partido.equipo_uid },
      actor.actorUid,
    );
  }
  for (const s of nuevas) {
    writeCreate(
      batch,
      docRef(`${paths.sanciones(clubId)}/${idSancion(partido.uid, s.jugador_uid, s.motivo)}`),
      { ...s, equipo_uid: partido.equipo_uid, origen_partido_uid: partido.uid },
      actor.actorUid,
    );
  }
  for (const d of descuentos) {
    writeUpdate(
      batch,
      docRef(`${paths.sanciones(clubId)}/${d.uid}`),
      { partidos_restantes: d.partidos_restantes },
      actor.actorUid,
    );
  }
  writeAudit(batch, clubId, actor.actorUid, {
    accion: 'cierre_acta',
    entidad: 'partido',
    entidad_uid: partido.uid,
    resumen: `${partido.rival}: ${resultado.propio}-${resultado.rival}`,
  });
  await withFirebaseErrors(() => batch.commit());
  return { sanciones: nuevas.length, descuentos: descuentos.length };
}

// ---------------------------------------------------------------------------------------
// Anular con el acta cerrada (coordinador, BL-16, ADR-0079)
// ---------------------------------------------------------------------------------------

export interface AnulacionActa {
  partido: Partido;
  incidenciaUid: string;
  incidencias: readonly IncidenciaPartido[];
  config: ConfigSanciones;
}

export interface ResultadoAnulacionActa {
  /** Filas de `estadisticas_jugador` que cambian. */
  estadisticas: number;
  /** Sanciones creadas, ajustadas, anuladas o restauradas. */
  sanciones: number;
}

/** Su acta en otro partido cerrado: tarjetas y si jugó (un suplente sin minutos, por los cambios). */
async function actaEnOtroPartido(
  clubId: string,
  partidoUid: string,
  jugadorUid: string,
): Promise<ActaJugador> {
  const fila = await getEntity<EstadisticasJugador>(
    `${paths.estadisticasJugador(clubId, partidoUid)}/${jugadorUid}`,
  );
  let jugo = jugoSegunFila(fila);
  if (jugo === null) {
    const entradas = await listEntities<Incidencia>(paths.incidencias(clubId, partidoUid), [
      where('entra_uid', '==', jugadorUid),
    ]);
    jugo = entradas.some((i) => !i.anulada && i.tipo === 'sustitucion' && i.equipo === 'propio');
  }
  return {
    partido_uid: partidoUid,
    amarillas: fila?.amarillas ?? 0,
    rojas: fila?.rojas ?? 0,
    jugo,
  };
}

/**
 * Las sanciones de los afectados: sus actas en los partidos cerrados del equipo en la
 * temporada (en el orden del cierre), con la del partido corregido como estaba y como queda.
 */
async function ajustesDeSanciones(
  clubId: string,
  partido: Partido,
  afectados: readonly string[],
  antes: ReadonlyMap<string, ActaJugador>,
  despues: ReadonlyMap<string, ActaJugador>,
  config: ConfigSanciones,
): Promise<{ jugador: string; lista: AjusteSancion[] }[]> {
  if (afectados.length === 0) return [];
  const cerrados = await listEntities<Partido>(paths.partidos(clubId), [
    where('equipo_uid', '==', partido.equipo_uid),
    where('temporada_uid', '==', partido.temporada_uid),
    where('acta_cerrada', '==', true),
  ]);
  const otros = cerrados.filter((p) => p.uid !== partido.uid);
  const orden = ordenCierre([...otros, partido]);
  return Promise.all(
    afectados.map(async (j) => {
      const [actasOtras, guardadas] = await Promise.all([
        Promise.all(otros.map((q) => actaEnOtroPartido(clubId, q.uid, j))),
        listEntities<Sancion>(
          paths.sanciones(clubId),
          [where('equipo_uid', '==', partido.equipo_uid), where('jugador_uid', '==', j)],
          { includeDeleted: true },
        ),
      ]);
      const deOtros = new Map(actasOtras.map((a) => [a.partido_uid, a]));
      const sinActa = (q: string) => ({ partido_uid: q, amarillas: 0, rojas: 0, jugo: false });
      const actas = (enEste: ActaJugador | undefined) =>
        orden.map((q) =>
          q.uid === partido.uid
            ? (enEste ?? sinActa(q.uid))
            : (deOtros.get(q.uid) ?? sinActa(q.uid)),
        );
      const lista = ajustarSanciones({
        jugadorUid: j,
        antes: actas(antes.get(j)),
        despues: actas(despues.get(j)),
        guardadas,
        config,
        partido,
      });
      return { jugador: j, lista };
    }),
  );
}

function escribirAjuste(
  batch: ReturnType<typeof writeBatch>,
  clubId: string,
  actorUid: string,
  equipoUid: string,
  jugadorUid: string,
  a: AjusteSancion,
): void {
  const ref = (uid: string) => docRef(`${paths.sanciones(clubId)}/${uid}`);
  switch (a.tipo) {
    case 'crear': {
      const { uid, ...sancion } = a.sancion;
      writeCreate(
        batch,
        ref(uid),
        { ...sancion, jugador_uid: jugadorUid, equipo_uid: equipoUid },
        actorUid,
      );
      return;
    }
    case 'actualizar':
      writeUpdate(batch, ref(a.uid), { partidos_restantes: a.partidos_restantes }, actorUid);
      return;
    case 'restaurar':
      batch.update(ref(a.uid), {
        partidos_restantes: a.partidos_restantes,
        ...auditOnRestore(actorUid),
      });
      return;
    case 'anular':
      batch.update(ref(a.uid), auditOnSoftDelete(actorUid));
  }
}

/**
 * El coordinador anula una incidencia con el acta cerrada (§7.3). En un único batch: la
 * incidencia, el marcador del partido, las `estadisticas_jugador` que cambian, las sanciones
 * de los jugadores afectados (en todas las actas del equipo en la temporada) y la auditoría.
 */
export async function anularConActaCerrada(
  clubId: string,
  actorUid: string,
  anulacion: AnulacionActa,
): Promise<ResultadoAnulacionActa> {
  const { partido, incidencias } = anulacion;
  const inc = incidencias.find((i) => i.uid === anulacion.incidenciaUid);
  if (!partido.acta_cerrada || !inc || inc.anulada) {
    throw new AppError('conflict', 'errors.conflict');
  }
  const anuladas = incidencias.map((i) => (i.uid === inc.uid ? { ...i, anulada: true } : i));
  const filas = await listEntities<EstadisticasJugador>(
    paths.estadisticasJugador(clubId, partido.uid),
  );
  const recalculadas = estadisticasPartido({
    alineacion: partido.alineacion,
    incidencias: anuladas,
    convocados: filas.filter((f) => f.convocado).map((f) => f.jugador_uid),
    configuracion: partido.configuracion,
  });
  const cambios = cambiosEstadisticas(filas, recalculadas);
  const antes = actasDelPartido(partido.uid, filas, jugaron(partido.alineacion, incidencias));
  const despues = actasDelPartido(partido.uid, recalculadas, jugaron(partido.alineacion, anuladas));
  const ajustes = await ajustesDeSanciones(
    clubId,
    partido,
    jugadoresAfectados(antes, despues),
    antes,
    despues,
    anulacion.config,
  );
  const resultado = marcador(anuladas);

  const batch = writeBatch(getDb());
  writeUpdate(
    batch,
    docRef(`${paths.incidencias(clubId, partido.uid)}/${inc.uid}`),
    { anulada: true },
    actorUid,
  );
  if (resultado.propio !== partido.marcador.propio || resultado.rival !== partido.marcador.rival) {
    writeUpdate(
      batch,
      docRef(paths.partido(clubId, partido.uid)),
      { marcador: resultado },
      actorUid,
    );
  }
  for (const c of cambios) {
    writeUpdate(
      batch,
      docRef(`${paths.estadisticasJugador(clubId, partido.uid)}/${c.jugador_uid}`),
      c.cambios,
      actorUid,
    );
  }
  for (const { jugador, lista } of ajustes) {
    for (const a of lista) escribirAjuste(batch, clubId, actorUid, partido.equipo_uid, jugador, a);
  }
  const minuto = formatoMinuto({ minuto: inc.minuto, anadido: inc.minuto_anadido });
  const { propio, rival } = partido.marcador;
  writeAudit(batch, clubId, actorUid, {
    accion: 'correccion_acta',
    entidad: 'partido',
    entidad_uid: partido.uid,
    resumen: `${partido.rival} · ${minuto} · ${propio}-${rival} → ${resultado.propio}-${resultado.rival}`,
  });
  await withFirebaseErrors(() => batch.commit());
  return {
    estadisticas: cambios.length,
    sanciones: ajustes.reduce((n, a) => n + a.lista.length, 0),
  };
}
