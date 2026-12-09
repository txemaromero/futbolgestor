import { useMemo, useState, type RefObject } from 'react';
import type { HostInstance } from 'react-native';

import { useClub } from '../../contexts/ClubContext';
import { useConnectivity } from '../../contexts/ConnectivityContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useRole } from '../../contexts/RoleContext';
import { useCategorias, useEquipos, useTemporadas } from '../../coordinator/useClubData';
import { esPost, esPre, formulariosPendientes } from '../../domain/bienestar/resumen';
import { thresholds } from '../../domain/config/thresholds';
import { isAppError } from '../../domain/errors';
import { equiposDePersona, temporadasHistorial } from '../../domain/eventos/calendario';
import { eventosCalendario } from '../../domain/eventos/evento';
import { sumarDias } from '../../domain/intervalos';
import {
  asistenciaMensual,
  conteoAsistencia,
  eventosConAsistencia,
  eventosEntre,
  mediaAsistencia,
  posicionRanking,
  rankingAsistencia,
  tendencia,
  ultimosEventosJugador,
  type FilaRanking,
} from '../../domain/stats/asistencia';
import {
  competitivasEquipo,
  competitivasJugador,
  partidosCerrados,
  serieMinutos,
} from '../../domain/stats/competitivas';
import {
  asistenciaEquipo,
  lesionadosEn,
  tablaClub,
  totalClub,
  type FilaClub,
} from '../../domain/stats/equipo';
import { analisisJugador, estadoForma, evolucionRpe, formaGrupo } from '../../domain/stats/forma';
import { informeHtml, type Informe, type SeccionInforme } from '../../domain/stats/informe';
import {
  fechaReferencia,
  inicioCarga,
  inicioRango,
  type RangoEstadisticas,
} from '../../domain/stats/rango';
import { useEquipoActivo } from '../../entrenador/EquipoActivo';
import {
  formatDate,
  formatDecimal,
  formatPercent,
  useI18n,
  type TranslateFn,
  type TranslationKey,
} from '../../i18n';
import type {
  Bienestar,
  BienestarPost,
  BienestarPre,
  Equipo,
  EstadisticasJugador,
  Rol,
  Salud,
  Temporada,
} from '../../models';
import { cargarConCache } from '../../services/cache.service';
import { compartirImagen, compartirPdf } from '../../services/share.service';
import {
  cargarBienestarEquipos,
  cargarBienestarJugador,
  cargarEstadisticasJugador,
  cargarEstadisticasPartidos,
  cargarEventosEstadisticas,
  cargarSaludEquipos,
  cargarSaludJugador,
  contarBienestarEquipos,
  type EventosRango,
} from '../../services/stats.service';
import { usePersonasPorUid } from '../convocatorias/useConvocatoriaDatos';
import { useAsyncData } from '../hooks/useAsyncData';
import { useSubmit } from '../hooks/useSubmit';
import { useEstadisticasNavigation } from './navigation';

/**
 * Estadísticas (§8.8, RF-006): jugador, equipo y club. Los datos se cargan una vez por
 * pantalla y temporada (la temporada entera para jugador y equipo; el periodo elegido para el
 * club) y el filtro de rango recalcula en memoria con `domain/stats`. Compartir como imagen o
 * PDF. La temporada se elige entre la activa y las 2 anteriores (BL-19, ADR-0078).
 */

const clave = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/**
 * La fecha de referencia: hoy (fijado al abrir la pantalla) o el final del último día de la
 * temporada si ya terminó (ADR-0057), también la de una temporada anterior. `generado` es
 * siempre la fecha real.
 */
function useHoy(hoy: Date | undefined, temporada: { fecha_fin: Date } | null | undefined) {
  const [fija] = useState(() => hoy ?? new Date());
  return { ...fechaReferencia(fija, temporada ?? null), generado: fija };
}

/**
 * Temporada de las estadísticas (BL-19, ADR-0078): la activa o una de las 2 anteriores, las
 * mismas que el historial (ADR-0036). Se elige si `elegible`; si no (un equipo o un jugador
 * abiertos desde otra pantalla), es la del parámetro o la activa. `temporada` es `undefined`
 * mientras se cargan las temporadas.
 */
function useTemporadaEstadisticas(param: string | undefined, elegible: boolean) {
  const { temporada: activa } = useClub();
  const temporadas = useTemporadas();
  const consultables = useMemo(() => temporadasHistorial(temporadas ?? []), [temporadas]);
  const [elegida, setElegida] = useState<string | null>(null);
  const uid = param ?? (elegible ? elegida : null) ?? activa?.uid ?? null;
  // Mientras llega la temporada activa, cargando (`undefined`).
  let temporada: Temporada | null | undefined =
    uid === null && activa === undefined ? undefined : null;
  if (uid !== null) {
    if (activa && activa.uid === uid) temporada = activa;
    else if (temporadas === undefined) temporada = undefined;
    else temporada = (temporadas ?? []).find((t) => t.uid === uid) ?? null;
  }
  return {
    temporada,
    /** Es otra temporada, no la activa. */
    anterior: Boolean(temporada) && temporada?.uid !== activa?.uid,
    opciones:
      elegible && consultables.length > 1
        ? consultables.map((t) => ({ value: t.uid, label: t.nombre }))
        : [],
    elegir: (t: string | null) => t && setElegida(t),
  };
}

/** Equipos de una temporada en los que figura la persona con un rol (ADR-0036). */
function equiposCon(equipos: readonly Equipo[] | null | undefined, rol: Rol, personaUid: string) {
  const uids = new Set(equiposDePersona(equipos ?? [], rol, personaUid));
  return (equipos ?? []).filter((e) => uids.has(e.uid));
}

/**
 * Equipo de otra temporada cuando hubo varios (el staff que llevaba dos, un jugador en dos):
 * el primero, salvo que se elija otro.
 */
function useEquipoElegido(candidatos: readonly Equipo[]) {
  const [elegido, setElegido] = useState<string | null>(null);
  const uid = candidatos.some((e) => e.uid === elegido) ? elegido : (candidatos[0]?.uid ?? null);
  return {
    uid,
    opciones:
      candidatos.length > 1 ? candidatos.map((e) => ({ value: e.uid, label: e.nombre })) : [],
    elegir: (e: string | null) => e && setElegido(e),
  };
}

/**
 * El staff solo ve el bienestar y la salud de sus equipos de la temporada activa (las reglas lo
 * imponen): de un equipo de otra temporada ve la asistencia y los partidos (ADR-0078).
 */
function veSaludDe(visibleTeams: readonly string[] | 'all', equipoUid: string | null): boolean {
  return visibleTeams === 'all' || (equipoUid !== null && visibleTeams.includes(equipoUid));
}

/** Solo lo que ya había pasado en la fecha de referencia. */
const hasta = <T extends { fecha: Date }>(lista: readonly T[], fecha: Date): T[] =>
  lista.filter((x) => x.fecha.getTime() <= fecha.getTime());

type Referencia = ReturnType<typeof useHoy>;

function useRango() {
  const [rango, setRango] = useState<RangoEstadisticas>('temporada');
  return { rango, setRango: (r: RangoEstadisticas | null) => r && setRango(r) };
}

/**
 * Compartir la vista capturada como imagen o el informe como PDF, con su aviso de error: el del
 * servicio (p. ej., «no disponible») o uno genérico. Una doble pulsación no avisa de nada.
 */
function useCompartir(titulo: string, informe: () => Informe | null) {
  const submit = useSubmit();
  const { showProfileNotification } = useNotifications();
  const ejecutar = async (accion: () => Promise<void>) => {
    const r = await submit.run(async (): Promise<TranslationKey | null> => {
      try {
        await accion();
        return null;
      } catch (e) {
        return isAppError(e) ? e.messageKey : 'estadisticas.compartir.error';
      }
    });
    if (r.ok && r.value) showProfileNotification({ kind: 'error', messageKey: r.value });
  };
  return {
    compartiendo: submit.submitting,
    compartirImagen: (vista: RefObject<HostInstance | null>) =>
      ejecutar(() => compartirImagen(vista, titulo)),
    compartirPdf: () =>
      ejecutar(async () => {
        const datos = informe();
        if (datos) await compartirPdf(informeHtml(datos), titulo);
      }),
  };
}

const pct = (language: Parameters<typeof formatPercent>[0], v: number | null) =>
  v === null ? '—' : formatPercent(language, v);

type Idioma = Parameters<typeof formatDate>[0];

function pie(t: TranslateFn, language: Idioma, referencia: Referencia): string {
  return t('estadisticas.compartir.pie', { fecha: formatDate(language, referencia.generado) });
}

/**
 * Periodo del informe: la temporada, el rango (si no es la temporada entera) y, si la temporada
 * ya terminó, hasta qué día llegan los datos.
 */
function periodo(
  t: TranslateFn,
  language: Idioma,
  rango: RangoEstadisticas,
  referencia: Referencia,
  temporada: { nombre: string } | null,
): string {
  return [
    temporada ? t('estadisticas.temporadaDe', { temporada: temporada.nombre }) : null,
    temporada && rango === 'temporada' ? null : t(`estadisticas.rango.${rango}`),
    referencia.finTemporada
      ? t('estadisticas.finTemporada', { fecha: formatDate(language, referencia.fecha) })
      : null,
  ]
    .filter((x): x is string => x !== null)
    .join(' · ');
}

// ---------------------------------------------------------------------------------------
// Jugador
// ---------------------------------------------------------------------------------------

interface DatosJugador {
  eventos: EventosRango;
  stats: Map<string, EstadisticasJugador>;
  bienestar: Bienestar[];
  salud: Salud[];
}

async function cargarDatosJugador(
  clubId: string,
  equipoUid: string,
  jugadorUid: string,
  desde: Date,
  hoy: Date,
  conSalud: boolean,
): Promise<DatosJugador> {
  const [eventos, bienestar, salud] = await Promise.all([
    cargarEventosEstadisticas(clubId, [equipoUid], desde, sumarDias(hoy, 1)),
    conSalud ? cargarBienestarJugador(clubId, equipoUid, jugadorUid, desde) : [],
    conSalud ? cargarSaludJugador(clubId, equipoUid, jugadorUid) : [],
  ]);
  const cerrados = partidosCerrados(eventos.partidos).map((p) => p.uid);
  const stats = await cargarEstadisticasJugador(clubId, cerrados, jugadorUid);
  return { eventos, stats, bienestar, salud };
}

/**
 * Las estadísticas propias se guardan para verlas sin conexión (§13): el `Map` de estadísticas
 * por partido se guarda como lista de pares.
 */
async function cargarDatosJugadorConCache(
  online: boolean,
  ...args: Parameters<typeof cargarDatosJugador>
): Promise<DatosJugador> {
  const [clubId, equipoUid, jugadorUid, desde] = args;
  const { valor } = await cargarConCache(
    `estadisticas-jugador:${clubId}:${equipoUid}:${jugadorUid}:${desde.getTime()}`,
    online,
    async () => {
      const d = await cargarDatosJugador(...args);
      return { ...d, stats: [...d.stats.entries()] };
    },
  );
  return { ...valor, stats: new Map(valor.stats) };
}

/** Jugador del que se muestran las estadísticas según el rol activo. */
function useJugadorObjetivo(params: { jugadorUid?: string; equipoUid?: string } | undefined) {
  const { activeRole } = useRole();
  const { miembro } = useClub();
  const personas = usePersonasPorUid();
  const tutelados = useMemo(
    () => (activeRole === 'familiar' && miembro ? [...miembro.jugadores_tutelados] : []),
    [activeRole, miembro],
  );
  const [elegido, setElegido] = useState<string | null>(null);
  let jugadorUid: string | null = null;
  if (activeRole === 'jugador') jugadorUid = miembro?.persona_uid ?? null;
  else if (activeRole === 'familiar') {
    // Lo que elige en el selector manda sobre el parámetro de entrada.
    const pedido = elegido ?? params?.jugadorUid ?? null;
    jugadorUid = pedido && tutelados.includes(pedido) ? pedido : (tutelados[0] ?? null);
  } else jugadorUid = params?.jugadorUid ?? null;
  const persona = jugadorUid ? personas.persona(jugadorUid) : null;
  const equipoUid =
    params?.equipoUid ??
    persona?.equipo_uid ??
    (activeRole === 'jugador' ? (miembro?.equipos_jugador[0] ?? null) : null);
  return {
    jugadorUid,
    equipoUid,
    personas,
    tutelados: tutelados.map((uid) => ({ value: uid, label: personas.nombre(uid) })),
    elegirTutelado: (uid: string | null) => uid && setElegido(uid),
  };
}

export function useEstadisticasJugadorViewModel(
  params: { jugadorUid?: string; equipoUid?: string; temporadaUid?: string } | undefined,
  hoyFijo?: Date,
) {
  const { t, language } = useI18n();
  const { clubId } = useClub();
  const { online } = useConnectivity();
  const { activeRole, visibleTeams } = useRole();
  // Solo se guardan las propias (jugador y familia), no las de otros en el móvil del staff.
  const propias = activeRole === 'jugador' || activeRole === 'familiar';
  // El staff y el coordinador llegan con el equipo (y su temporada) por parámetro.
  const sel = useTemporadaEstadisticas(params?.temporadaUid, !params?.equipoUid);
  const temporada = sel.temporada ?? null;
  const referencia = useHoy(hoyFijo, temporada);
  const hoy = referencia.fecha;
  const { rango, setRango } = useRango();
  const objetivo = useJugadorObjetivo(params);
  const { jugadorUid, personas } = objetivo;
  const equipos = useEquipos(sel.temporada?.uid ?? null);
  // En otra temporada, el equipo en el que jugaba (o, si fueron varios, el que elija).
  const candidatos = useMemo(
    () =>
      sel.anterior && !params?.equipoUid && jugadorUid
        ? equiposCon(equipos, 'jugador', jugadorUid)
        : [],
    [sel.anterior, params?.equipoUid, jugadorUid, equipos],
  );
  const elegido = useEquipoElegido(candidatos);
  const equipoUid = params?.equipoUid ?? (sel.anterior ? elegido.uid : objetivo.equipoUid);
  const equipo = equipos?.find((e) => e.uid === equipoUid) ?? null;
  const veSalud = propias || veSaludDe(visibleTeams, equipoUid);
  const resolviendo = sel.temporada === undefined || (sel.anterior && equipos === undefined);
  const desde = inicioCarga('temporada', hoy, temporada);

  const datos = useAsyncData(
    clubId && equipoUid && jugadorUid && !resolviendo
      ? `${clubId}|est-jug|${equipoUid}|${jugadorUid}|${clave(desde)}|${clave(hoy)}|${veSalud ? 'salud' : '-'}`
      : null,
    () =>
      propias
        ? cargarDatosJugadorConCache(
            online,
            clubId ?? '',
            equipoUid ?? '',
            jugadorUid ?? '',
            desde,
            hoy,
            true,
          )
        : cargarDatosJugador(clubId ?? '', equipoUid ?? '', jugadorUid ?? '', desde, hoy, veSalud),
  );

  const hoyMs = hoy.getTime();
  const calculo = useMemo(() => {
    const d = datos.data;
    if (!d || !jugadorUid) return null;
    const inicio = inicioRango(rango, hoy, temporada);
    const todos = eventosConAsistencia(d.eventos.entrenamientos, d.eventos.partidos);
    const enRango = eventosEntre(todos, inicio, hoy);
    const asistencia = conteoAsistencia(enRango, jugadorUid);
    const plantilla = [...(equipo?.jugadores_uids ?? []), jugadorUid];
    const ranking = rankingAsistencia(enRango, plantilla);
    const media = mediaAsistencia(ranking);
    const cerradosEnRango = partidosCerrados(d.eventos.partidos).filter(
      (p) => p.fecha_inicio.getTime() >= inicio.getTime(),
    );
    const competitivas = competitivasJugador(
      cerradosEnRango
        .map((p) => d.stats.get(p.uid))
        .filter((s): s is EstadisticasJugador => s !== undefined),
    );
    const bienestar = hasta(d.bienestar, hoy);
    const pres = bienestar.filter(esPre) as BienestarPre[];
    const posts = bienestar.filter(esPost) as BienestarPost[];
    const asistencia30d = conteoAsistencia(
      eventosEntre(todos, sumarDias(hoy, -thresholds.asistencia.ventanaDias), hoy),
      jugadorUid,
    ).tasa;
    const pendientes = formulariosPendientes(
      eventosCalendario(d.eventos.entrenamientos, d.eventos.partidos),
      bienestar,
      jugadorUid,
      hoy,
    );
    return {
      vacio: asistencia.convocado === 0 && competitivas.convocado === 0 && bienestar.length === 0,
      asistencia,
      mediaEquipo: media,
      comparativa: tendencia(asistencia.tasa, media),
      posicion: posicionRanking(ranking, jugadorUid),
      totalRanking: ranking.length,
      competitivas,
      analisis: analisisJugador({
        pres,
        posts,
        lesionActiva: lesionadosEn(d.salud, hoy).has(jugadorUid),
        asistencia30d,
        formulariosPendientes: pendientes,
        ahora: hoy,
      }),
      forma: estadoForma(pres, posts),
      rpe: evolucionRpe(posts),
      mensual: asistenciaMensual(todos, jugadorUid, hoy),
      minutos: serieMinutos(d.eventos.partidos, d.stats),
      donut: {
        asistidos: asistencia.presente,
        faltas: asistencia.ausente + asistencia.justificado,
        tasa: asistencia.tasa,
      },
      ultimos: ultimosEventosJugador(todos, jugadorUid),
    };
    // `hoy` cambia solo con la temporada (`hoyMs`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos.data, rango, jugadorUid, equipo, temporada, hoyMs]);

  const nombre = jugadorUid ? personas.nombre(jugadorUid) : '';
  const titulo = `${t('estadisticas.titulo')} · ${nombre}`;
  const compartir = useCompartir(titulo, () => {
    if (!calculo) return null;
    const c = calculo;
    const secciones: SeccionInforme[] = [
      {
        titulo: t('estadisticas.asistencia.titulo'),
        filas: [
          [t('estadisticas.asistencia.convocado'), String(c.asistencia.convocado)],
          [t('estadisticas.asistencia.presente'), String(c.asistencia.presente)],
          [t('estadisticas.asistencia.ausente'), String(c.asistencia.ausente)],
          [t('estadisticas.asistencia.justificado'), String(c.asistencia.justificado)],
          [t('estadisticas.asistencia.tasa'), pct(language, c.asistencia.tasa)],
          [
            t('estadisticas.asistencia.mediaEquipo', { valor: pct(language, c.mediaEquipo) }),
            c.posicion === null
              ? '—'
              : t('estadisticas.asistencia.ranking', {
                  posicion: c.posicion,
                  total: c.totalRanking,
                }),
          ],
        ],
      },
      {
        titulo: t('estadisticas.competitivas.titulo'),
        filas: (['convocado', 'titular', 'minutos', 'goles', 'amarillas', 'rojas'] as const).map(
          (k) => [t(`estadisticas.competitivas.${k}`), String(c.competitivas[k])],
        ),
      },
      ...(veSalud ? seccionesSalud(t, language, c.analisis) : []),
    ];
    return {
      titulo,
      subtitulo: `${periodo(t, language, rango, referencia, temporada)} · ${equipo?.nombre ?? ''}`,
      secciones,
      pie: pie(t, language, referencia),
    };
  });

  return {
    state: {
      cargando:
        resolviendo ||
        (Boolean(jugadorUid && equipoUid) && (datos.loading || equipos === undefined)),
      error: datos.error as TranslationKey | null,
      sinEquipo: !resolviendo && (!jugadorUid || !equipoUid),
      jugador: jugadorUid ? { uid: jugadorUid, nombre } : null,
      equipo: equipo?.nombre ?? null,
      tutelados: objetivo.tutelados.length > 1 ? objetivo.tutelados : [],
      tuteladoUid: jugadorUid,
      temporadas: sel.opciones,
      temporadaUid: temporada?.uid ?? null,
      temporada: temporada?.nombre ?? null,
      equipos: elegido.opciones,
      equipoUid,
      sinSalud: !veSalud,
      rango,
      calculo,
      compartiendo: compartir.compartiendo,
      finTemporada: referencia.finTemporada ? referencia.fecha : null,
    },
    actions: {
      setRango,
      elegirTutelado: objetivo.elegirTutelado,
      elegirTemporada: sel.elegir,
      elegirEquipo: elegido.elegir,
      reintentar: datos.reload,
      compartirImagen: compartir.compartirImagen,
      compartirPdf: compartir.compartirPdf,
    },
  };
}

type Analisis = ReturnType<typeof analisisJugador>;

/** Análisis deportivo y alertas del informe (solo con el bienestar y la salud a la vista). */
function seccionesSalud(t: TranslateFn, language: Idioma, a: Analisis): SeccionInforme[] {
  const sinDatos = t('estadisticas.analisis.sinDatos');
  return [
    {
      titulo: t('estadisticas.analisis.titulo'),
      filas: [
        [t('estadisticas.analisis.hooper'), a.hooper === null ? sinDatos : String(a.hooper)],
        [
          t('estadisticas.analisis.acwr'),
          a.acwr.ratio === null ? sinDatos : formatDecimal(language, a.acwr.ratio, 2),
        ],
        [
          t('estadisticas.analisis.cargaMuscular'),
          a.cargaMuscular === null ? sinDatos : formatDecimal(language, a.cargaMuscular),
        ],
        [t('estadisticas.analisis.riesgo'), t(`bienestar.resumen.riesgo.${a.riesgo}`)],
      ],
    },
    {
      titulo: t('estadisticas.alertas.titulo'),
      filas: (a.alertas.length > 0 ? a.alertas : [null]).map((x) => [
        x ? t(`bienestar.resumen.alertas.${x}`) : t('estadisticas.alertas.ninguna'),
        '',
      ]),
    },
  ];
}

// ---------------------------------------------------------------------------------------
// Equipo
// ---------------------------------------------------------------------------------------

interface DatosEquipo {
  eventos: EventosRango;
  stats: Map<string, EstadisticasJugador[]>;
  bienestar: Bienestar[];
  salud: Salud[];
}

async function cargarDatosEquipo(
  clubId: string,
  equipoUid: string,
  desde: Date,
  hoy: Date,
  conSalud: boolean,
): Promise<DatosEquipo> {
  const [eventos, bienestar, salud] = await Promise.all([
    cargarEventosEstadisticas(clubId, [equipoUid], desde, sumarDias(hoy, 1)),
    // Estado de forma (últimos registros) y ACWR (28 días) del grupo.
    conSalud
      ? cargarBienestarEquipos(clubId, [equipoUid], sumarDias(hoy, -thresholds.carga.diasCronica))
      : [],
    conSalud ? cargarSaludEquipos(clubId, [equipoUid]) : [],
  ]);
  const cerrados = partidosCerrados(eventos.partidos).map((p) => p.uid);
  const stats = await cargarEstadisticasPartidos(clubId, cerrados);
  return { eventos, stats, bienestar, salud };
}

export interface FilaRankingNombre extends FilaRanking {
  nombre: string;
  posicion: number;
}

export function useEstadisticasEquipoViewModel(
  params: { equipoUid?: string; temporadaUid?: string } | undefined,
  hoyFijo?: Date,
) {
  const { t, language } = useI18n();
  const { clubId, miembro } = useClub();
  const { activeRole, visibleTeams } = useRole();
  const activo = useEquipoActivo();
  const navigation = useEstadisticasNavigation();
  const personas = usePersonasPorUid();
  // Desde la tabla del club llega el equipo con su temporada.
  const sel = useTemporadaEstadisticas(params?.temporadaUid, !params?.equipoUid);
  const temporada = sel.temporada ?? null;
  const referencia = useHoy(hoyFijo, temporada);
  const hoy = referencia.fecha;
  const { rango, setRango } = useRango();
  const equipos = useEquipos(sel.temporada?.uid ?? null);
  // En otra temporada, el equipo que llevaba (o, si fueron varios, el que elija).
  const candidatos = useMemo(
    () =>
      sel.anterior &&
      !params?.equipoUid &&
      miembro &&
      (activeRole === 'entrenador' || activeRole === 'ayudante')
        ? equiposCon(equipos, activeRole, miembro.persona_uid)
        : [],
    [sel.anterior, params?.equipoUid, miembro, activeRole, equipos],
  );
  const elegido = useEquipoElegido(candidatos);
  const equipoUid =
    params?.equipoUid ??
    (sel.anterior
      ? elegido.uid
      : activeRole === 'entrenador'
        ? activo.equipoUid
        : visibleTeams !== 'all'
          ? (visibleTeams[0] ?? null)
          : null);
  const equipo = equipos?.find((e) => e.uid === equipoUid) ?? null;
  const veSalud = veSaludDe(visibleTeams, equipoUid);
  const resolviendo = sel.temporada === undefined || (sel.anterior && equipos === undefined);
  const desde = inicioCarga('temporada', hoy, temporada);

  const datos = useAsyncData(
    clubId && equipoUid && !resolviendo
      ? `${clubId}|est-eq|${equipoUid}|${clave(desde)}|${clave(hoy)}|${veSalud ? 'salud' : '-'}`
      : null,
    () => cargarDatosEquipo(clubId ?? '', equipoUid ?? '', desde, hoy, veSalud),
  );

  const hoyMs = hoy.getTime();
  const calculo = useMemo(() => {
    const d = datos.data;
    if (!d) return null;
    const inicio = inicioRango(rango, hoy, temporada);
    const enRango = eventosEntre(
      eventosConAsistencia(d.eventos.entrenamientos, d.eventos.partidos),
      inicio,
      hoy,
    );
    const jugadores = equipo?.jugadores_uids ?? [];
    const asistencia = asistenciaEquipo(enRango, jugadores);
    const conNombre = (f: FilaRanking): FilaRankingNombre => ({
      ...f,
      nombre: personas.nombre(f.jugador_uid),
      posicion: posicionRanking(asistencia.ranking, f.jugador_uid) ?? 0,
    });
    const cerrados = partidosCerrados(d.eventos.partidos).filter(
      (p) => p.fecha_inicio.getTime() >= inicio.getTime(),
    );
    const stats = cerrados.flatMap((p) => d.stats.get(p.uid) ?? []);
    const bienestar = hasta(d.bienestar, hoy);
    return {
      vacio: enRango.length === 0 && cerrados.length === 0 && bienestar.length === 0,
      jugadores: jugadores.length,
      entrenamientos: asistencia.entrenamientos,
      media: asistencia.media,
      valoracion: asistencia.valoracion,
      ranking: asistencia.ranking.map(conNombre),
      mejores: asistencia.mejores.map(conNombre),
      peores: asistencia.peores.map(conNombre),
      forma: formaGrupo({
        jugadores,
        pres: bienestar.filter(esPre) as BienestarPre[],
        posts: bienestar.filter(esPost) as BienestarPost[],
        lesionados: lesionadosEn(d.salud, hoy),
        ahora: hoy,
      }),
      competitivas: competitivasEquipo(cerrados, stats),
    };
    // `hoy` cambia solo con la temporada (`hoyMs`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos.data, rango, equipo, temporada, personas, hoyMs]);

  const titulo = `${t('estadisticas.titulo')} · ${equipo?.nombre ?? ''}`;
  const compartir = useCompartir(titulo, () => {
    if (!calculo) return null;
    const c = calculo;
    return {
      titulo,
      subtitulo: periodo(t, language, rango, referencia, temporada),
      secciones: [
        {
          titulo: t('estadisticas.asistencia.titulo'),
          filas: [
            [t('estadisticas.equipo.jugadores'), String(c.jugadores)],
            [t('estadisticas.equipo.entrenamientos'), String(c.entrenamientos)],
            [t('estadisticas.equipo.asistenciaMedia'), pct(language, c.media)],
            ...(c.valoracion
              ? [[t(`estadisticas.equipo.valoracion.${c.valoracion}`), ''] as const]
              : []),
          ],
        },
        {
          titulo: t('estadisticas.equipo.plantilla'),
          filas: c.ranking.map(
            (f) =>
              [
                t('estadisticas.equipo.fila', { posicion: f.posicion, nombre: f.nombre }),
                pct(language, f.tasa),
              ] as const,
          ),
        },
        {
          titulo: t('estadisticas.competitivas.titulo'),
          filas: (['pj', 'g', 'e', 'p', 'gf', 'gc', 'ta', 'tr'] as const).map(
            (k) => [t(`estadisticas.competitivas.${k}`), String(c.competitivas[k])] as const,
          ),
        },
      ],
      pie: pie(t, language, referencia),
    };
  });

  return {
    state: {
      cargando: resolviendo || (Boolean(equipoUid) && (datos.loading || equipos === undefined)),
      error: datos.error as TranslationKey | null,
      sinEquipo: !resolviendo && !equipoUid,
      equipo: equipo?.nombre ?? null,
      temporadas: sel.opciones,
      temporadaUid: temporada?.uid ?? null,
      temporada: temporada?.nombre ?? null,
      equipos: elegido.opciones,
      equipoUid,
      sinSalud: !veSalud,
      rango,
      calculo,
      compartiendo: compartir.compartiendo,
      finTemporada: referencia.finTemporada ? referencia.fecha : null,
    },
    actions: {
      setRango,
      elegirTemporada: sel.elegir,
      elegirEquipo: elegido.elegir,
      reintentar: datos.reload,
      abrirJugador: (jugadorUid: string) =>
        navigation.navigate('EstadisticasJugador', {
          jugadorUid,
          equipoUid: equipoUid ?? undefined,
          temporadaUid: temporada?.uid,
        }),
      compartirImagen: compartir.compartirImagen,
      compartirPdf: compartir.compartirPdf,
    },
  };
}

// ---------------------------------------------------------------------------------------
// Club
// ---------------------------------------------------------------------------------------

export function useEstadisticasClubViewModel(hoyFijo?: Date) {
  const { t, language } = useI18n();
  const { clubId } = useClub();
  const navigation = useEstadisticasNavigation();
  const sel = useTemporadaEstadisticas(undefined, true);
  const temporada = sel.temporada ?? null;
  const referencia = useHoy(hoyFijo, temporada);
  const hoy = referencia.fecha;
  const { rango, setRango } = useRango();
  const equipos = useEquipos(sel.temporada?.uid ?? null);
  const categorias = useCategorias();
  const desde = inicioRango(rango, hoy, temporada);
  const activos = useMemo(() => (equipos ?? []).filter((e) => e.es_activo), [equipos]);
  const claveEquipos = activos.map((e) => e.uid).join(',');

  const datos = useAsyncData(
    clubId && equipos
      ? `${clubId}|est-club|${temporada?.uid ?? '-'}|${claveEquipos}|${clave(desde)}|${clave(hoy)}`
      : null,
    async () => {
      const uids = activos.map((e) => e.uid);
      const [eventos, salud, enviados] = await Promise.all([
        cargarEventosEstadisticas(clubId ?? '', 'all', desde, sumarDias(hoy, 1)),
        cargarSaludEquipos(clubId ?? '', 'all'),
        contarBienestarEquipos(clubId ?? '', uids, desde, hoy),
      ]);
      return { eventos, salud, enviados };
    },
  );

  const tabla = useMemo(() => {
    const d = datos.data;
    if (!d) return null;
    const filas = tablaClub({
      equipos: activos,
      categorias: categorias ?? [],
      eventos: eventosEntre(
        eventosConAsistencia(d.eventos.entrenamientos, d.eventos.partidos),
        desde,
        hoy,
      ),
      partidos: d.eventos.partidos.filter((p) => p.fecha_inicio.getTime() <= hoy.getTime()),
      salud: d.salud,
      bienestarEnviados: d.enviados,
      fecha: hoy,
    });
    const grupos: { categoria: string; filas: FilaClub[] }[] = [];
    for (const fila of filas) {
      const ultimo = grupos[grupos.length - 1];
      if (ultimo && ultimo.categoria === fila.categoria) ultimo.filas.push(fila);
      else grupos.push({ categoria: fila.categoria, filas: [fila] });
    }
    return { filas, grupos, total: totalClub(filas) };
    // `desde` y `hoy` dependen del rango y de la temporada, como `datos.data`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos.data, activos, categorias]);

  const titulo = t('gestion.sections.estadisticasClub');
  const compartir = useCompartir(titulo, () => {
    if (!tabla) return null;
    const fila = (f: Omit<FilaClub, 'equipo_uid' | 'nombre' | 'categoria_uid' | 'categoria'>) =>
      [
        `${t('estadisticas.club.asistencia')} ${pct(language, f.asistencia)}`,
        `${t('estadisticas.competitivas.pj')} ${f.pj} · ${t('estadisticas.competitivas.g')} ${f.g} · ${t('estadisticas.competitivas.e')} ${f.e} · ${t('estadisticas.competitivas.p')} ${f.p}`,
        `${t('estadisticas.club.lesiones')} ${f.lesionesActivas}`,
        `${t('estadisticas.club.bienestar')} ${pct(language, f.bienestar)}`,
      ].join(' · ');
    return {
      titulo,
      subtitulo: periodo(t, language, rango, referencia, temporada),
      secciones: [
        ...tabla.grupos.map((g) => ({
          titulo: g.categoria,
          filas: g.filas.map((f) => [f.nombre, fila(f)] as const),
        })),
        { titulo: t('estadisticas.club.total'), filas: [['', fila(tabla.total)] as const] },
      ],
      pie: pie(t, language, referencia),
    };
  });

  return {
    state: {
      cargando: sel.temporada === undefined || equipos === undefined || datos.loading,
      error: datos.error as TranslationKey | null,
      temporadas: sel.opciones,
      temporadaUid: temporada?.uid ?? null,
      temporada: temporada?.nombre ?? null,
      rango,
      tabla,
      vacio: activos.length === 0,
      compartiendo: compartir.compartiendo,
      finTemporada: referencia.finTemporada ? referencia.fecha : null,
    },
    actions: {
      setRango,
      elegirTemporada: sel.elegir,
      reintentar: datos.reload,
      abrirEquipo: (equipoUid: string) =>
        navigation.navigate('EstadisticasEquipo', { equipoUid, temporadaUid: temporada?.uid }),
      compartirImagen: compartir.compartirImagen,
      compartirPdf: compartir.compartirPdf,
    },
  };
}
