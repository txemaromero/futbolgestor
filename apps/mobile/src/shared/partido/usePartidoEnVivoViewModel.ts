import { useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useRole } from '../../contexts/RoleContext';
import {
  useCategorias,
  useEquipos,
  useSistemas,
  useTemporadas,
} from '../../coordinator/useClubData';
import { convocadosDe } from '../../domain/convocatorias/convocatoria';
import {
  isAssistantOf,
  isCoachOf,
  isCoordinator,
  type MemberContext,
} from '../../domain/permissions';
import type { CandidatoAlineacion } from '../../domain/partido/alineacion';
import {
  candidatos as candidatosPaso,
  comprobarAnulacion,
  corregirMinuto,
  cronologico,
  esCorregible,
  esGol,
  goles,
  limitesMinuto,
  marcador,
  prepararIncidencia,
  situacionJugadores,
  ultimaDeshacible,
  vigentes,
  type ErrorIncidencia,
  type IncidenciaPreparada,
  type TipoRegistrable,
} from '../../domain/partido/incidencias';
import {
  formatoMinuto,
  MAX_ANADIDO,
  minutoInicioParte,
  minutoPartido,
  normalizarMinuto,
} from '../../domain/partido/reloj';
import {
  accionesDisponibles,
  bloqueosInicio,
  enJuego,
  esUltimaParte,
  type AccionPartido,
} from '../../domain/partido/stateMachine';
import { useI18n } from '../../i18n';
import {
  JUGADORES_POR_MODALIDAD,
  type Asistencia,
  type ConfiguracionPartido,
  type Incidencia,
  type Partido,
} from '../../models';
import { subscribeAsistencias } from '../../services/asistencia.service';
import {
  anularConActaCerrada,
  aplicarAccion,
  anularIncidencia,
  cerrarActa,
  corregirMinutoIncidencia,
  guardarConfiguracion,
  registrarIncidencia,
  subscribeIncidencias,
} from '../../services/partido.service';
import { medirDesfaseReloj } from '../../services/reloj.service';
import { useAsyncData } from '../hooks/useAsyncData';
import { useSubmit } from '../hooks/useSubmit';
import { useSubscription } from '../hooks/useSubscription';
import { useEventosNavigation } from '../calendario/navigation';
import { useEvento } from '../calendario/useEventos';
import { useConvocatoria, usePersonasPorUid } from '../convocatorias/useConvocatoriaDatos';

/**
 * Con el rol activo (§7.2, §8.7): el entrenador del equipo prepara el partido (configuración y
 * alineación); entrenador y ayudante lo llevan (estado, incidencias y acta). El resto, incluido
 * el coordinador, lo sigue en solo lectura. Con el acta cerrada, el coordinador puede anular
 * una incidencia (§7.3, BL-16).
 */
export function permisosPartido(
  activeRole: string | null,
  miembro: MemberContext | null | undefined,
  equipoUid: string,
) {
  const entrenador = activeRole === 'entrenador' && isCoachOf(miembro, equipoUid);
  const ayudante = activeRole === 'ayudante' && isAssistantOf(miembro, equipoUid);
  return {
    prepara: entrenador,
    registra: entrenador || ayudante,
    anulaActa: activeRole === 'coordinador' && isCoordinator(miembro),
  };
}

type PasoFlujo = 'jugador' | 'sale' | 'entra' | 'rival' | 'confirmar';

/** Registro de una incidencia: tipo → jugador (o dorsal rival) → confirmación (≤ 3 toques). */
interface Flujo {
  tipo: TipoRegistrable;
  equipo: 'propio' | 'rival';
  paso: PasoFlujo;
  jugador_uid?: string;
  sale_uid?: string;
  entra_uid?: string;
  asistencia_uid?: string;
  dorsal: string;
  /** Minuto + añadido (editable). */
  minutoTotal: number;
  tipoFinal?: IncidenciaPreparada['tipo'];
  error: ErrorIncidencia | null;
}

type Confirmacion = 'fin_parte' | 'deshacer' | 'acta1' | 'acta2' | null;

/** Anulación de una incidencia con el acta cerrada (coordinador, BL-16). */
interface Anulacion {
  uid: string;
  /** La incidencia que dejaría de cuadrar sin ella: hay que anularla antes. */
  incoherente: string | null;
}

/** Corrección del minuto de una incidencia ya registrada (BL-17). */
interface Correccion {
  uid: string;
  /** Minuto + añadido elegido. */
  minutoTotal: number;
  /** La incidencia que dejaría incoherente el nuevo minuto. */
  incoherente: string | null;
}

export interface FilaTimeline {
  uid: string;
  minuto: string;
  texto: string;
  lado: 'local' | 'visitante' | 'neutro';
  icono: 'football' | 'square' | 'swap-horizontal' | 'water' | 'flag' | 'play';
  tono: 'gol' | 'amarilla' | 'roja' | 'neutro';
  /** El staff puede corregir su minuto (BL-17). */
  corregible?: boolean;
  /** El coordinador puede anularla con el acta cerrada (BL-16). */
  anulable?: boolean;
}

/**
 * Partido en vivo (§8.7): cabecera con marcador LOCAL–VISITANTE, estado, parte y reloj
 * (`mm'` o `mm'+aa'`), timeline, preparación con gating, registro de incidencias, pausa de
 * hidratación, fin de parte, deshacer y cierre del acta. Listeners: partido, incidencias,
 * asistencia (staff), convocatoria y equipo.
 */
export function usePartidoEnVivoViewModel(uid: string, ahora: Date = new Date()) {
  const { t } = useI18n();
  const { user, profile } = useAuth();
  const { clubId, club, miembro } = useClub();
  const { activeRole } = useRole();
  const { showProfileNotification } = useNotifications();
  const navigation = useEventosNavigation();
  const submit = useSubmit();

  const { doc } = useEvento('partido', uid);
  const partido = doc === undefined ? undefined : ((doc ?? null) as Partido | null);
  const incidencias = useSubscription<Incidencia[]>(
    clubId ? `${clubId}|${uid}|incidencias` : null,
    (_k, onData, onError) => subscribeIncidencias(clubId ?? '', uid, onData, onError),
  );
  const permisos = permisosPartido(activeRole, miembro, partido?.equipo_uid ?? '');
  const asistencias = useSubscription<Asistencia[]>(
    clubId && permisos.registra ? `${clubId}|partido|${uid}|asistencia` : null,
    (_k, onData, onError) => subscribeAsistencias(clubId ?? '', 'partido', uid, onData, onError),
  );
  const conv = useConvocatoria(partido?.convocatoria_uid);
  const equipos = useEquipos(partido?.temporada_uid ?? null);
  const temporadas = useTemporadas();
  const categorias = useCategorias();
  const sistemas = useSistemas();
  const personas = usePersonasPorUid();

  const [, setTick] = useState(0);
  const [flujo, setFlujo] = useState<Flujo | null>(null);
  const [confirmacion, setConfirmacion] = useState<Confirmacion>(null);
  const [correccion, setCorreccion] = useState<Correccion | null>(null);
  const [anulacion, setAnulacion] = useState<Anulacion | null>(null);
  const [config, setConfig] = useState<ConfiguracionPartido | null>(null);
  const [editor, setEditor] = useState(false);

  const corriendo = partido?.estado === 'en_curso';
  useEffect(() => {
    if (!corriendo) return undefined;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [corriendo]);
  const desfase = useAsyncData(
    user && partido && !partido.acta_cerrada ? `reloj|${user.uid}` : null,
    () => medirDesfaseReloj(user?.uid ?? ''),
  ).data;
  const ahoraServidor = new Date(ahora.getTime() + (desfase ?? 0));

  const equipo = equipos?.find((e) => e.uid === partido?.equipo_uid) ?? null;
  const modalidad = categorias?.find((c) => c.uid === equipo?.categoria_uid)?.modalidad ?? null;
  const requeridos = modalidad ? JUGADORES_POR_MODALIDAD[modalidad] : 11;
  const sistemasModalidad = (sistemas ?? []).filter((s) => !modalidad || s.modalidad === modalidad);
  const sistemaUid = partido?.sistema_juego_uid ?? equipo?.sistema_juego_uid ?? null;
  const sistema = (sistemas ?? []).find((s) => s.uid === sistemaUid) ?? null;
  const incs = useMemo(() => incidencias ?? [], [incidencias]);
  const alineacion = partido?.alineacion ?? [];

  const convocados = useMemo(() => {
    if (conv && conv.estado !== 'borrador' && conv.estado !== 'cancelada')
      return convocadosDe(conv);
    return equipo?.jugadores_uids ?? [];
  }, [conv, equipo]);
  const candidatos: CandidatoAlineacion[] = convocados.map((u) => {
    const per = personas.persona(u);
    return {
      jugador_uid: u,
      nombre: personas.nombre(u),
      dorsal: per?.numero_camiseta ?? null,
      posicion_habitual: per?.posicion_habitual ?? null,
    };
  });
  const ausentes = new Set(
    (asistencias ?? []).filter((a) => a.estado !== 'presente').map((a) => a.uid),
  );

  // Cabecera: el equipo propio como «{Club} {Equipo}» en su lado según la condición.
  const propio = [club?.nombre_corto || club?.nombre, equipo?.nombre].filter(Boolean).join(' ');
  const visitantePropio = partido?.condicion === 'visitante';
  const resultado = incidencias
    ? marcador(incidencias)
    : (partido?.marcador ?? { propio: 0, rival: 0 });
  const local = visitantePropio ? (partido?.rival ?? '') : propio;
  const visitante = visitantePropio ? propio : (partido?.rival ?? '');
  const golesLocal = visitantePropio ? resultado.rival : resultado.propio;
  const golesVisitante = visitantePropio ? resultado.propio : resultado.rival;
  const minuto = partido ? minutoPartido(partido, ahoraServidor) : null;
  const dorsalDe = (u: string) => alineacion.find((a) => a.jugador_uid === u)?.numero_camiseta;
  const etiquetaJugador = (u?: string) => {
    if (!u) return '';
    const d = dorsalDe(u);
    return d === undefined ? personas.nombre(u) : `${d} · ${personas.nombre(u)}`;
  };

  // Avisos al seguidor (inicio, goles y acta) si tiene activada la preferencia (§8.7, §12).
  const avisos = !permisos.registra && profile?.preferencias_notificacion?.partidos !== false;
  // Goles vigentes: se avisa cuando aparece uno nuevo, no si cambia el orden (corregir el
  // minuto) o se deshace el último.
  const golesUids = incidencias
    ? goles(incidencias)
        .map((g) => g.uid)
        .sort()
        .join('|')
    : null;
  const estadoAviso = partido ? (partido.acta_cerrada ? 'acta' : partido.estado) : null;
  const vistos = useRef<{ goles: Set<string> | null; estado: string | null }>({
    goles: null,
    estado: null,
  });
  useEffect(() => {
    if (!avisos || golesUids === null) return;
    const previos = vistos.current.goles;
    const actuales = golesUids ? golesUids.split('|') : [];
    vistos.current.goles = new Set([...(previos ?? []), ...actuales]);
    if (previos !== null && actuales.some((u) => !previos.has(u))) {
      showProfileNotification({
        kind: 'info',
        messageKey: 'partido.avisos.gol',
        params: { local, golesLocal, golesVisitante, visitante },
      });
    }
  }, [avisos, golesUids, local, visitante, golesLocal, golesVisitante, showProfileNotification]);
  useEffect(() => {
    if (!avisos || estadoAviso === null) return;
    const previo = vistos.current.estado;
    vistos.current.estado = estadoAviso;
    if (previo === null || previo === estadoAviso) return;
    if (previo === 'programado' && estadoAviso === 'en_curso') {
      showProfileNotification({
        kind: 'info',
        messageKey: 'partido.avisos.inicio',
        params: { local, visitante },
      });
    } else if (estadoAviso === 'acta') {
      showProfileNotification({
        kind: 'info',
        messageKey: 'partido.avisos.acta',
        params: { local, golesLocal, golesVisitante, visitante },
      });
    }
  }, [avisos, estadoAviso, local, visitante, golesLocal, golesVisitante, showProfileNotification]);

  const ladoDe = (equipoInc: 'propio' | 'rival'): 'local' | 'visitante' =>
    (equipoInc === 'propio') !== visitantePropio ? 'local' : 'visitante';

  const textoIncidencia = (i: Incidencia): FilaTimeline => {
    const quien =
      i.equipo === 'rival'
        ? i.dorsal_rival !== undefined && i.dorsal_rival !== null
          ? t('partido.timeline.dorsalRival', {
              rival: partido?.rival ?? '',
              dorsal: i.dorsal_rival,
            })
          : (partido?.rival ?? '')
        : etiquetaJugador(i.jugador_uid);
    const base = {
      uid: i.uid,
      minuto: formatoMinuto({ minuto: i.minuto, anadido: i.minuto_anadido }),
    };
    switch (i.tipo) {
      case 'inicio_parte':
        return {
          ...base,
          texto: t('partido.timeline.inicio_parte', { n: i.parte }),
          lado: 'neutro',
          icono: 'play',
          tono: 'neutro',
        };
      case 'fin_parte':
        return {
          ...base,
          texto: t('partido.timeline.fin_parte', { n: i.parte }),
          lado: 'neutro',
          icono: 'flag',
          tono: 'neutro',
        };
      case 'pausa_hidratacion':
        return {
          ...base,
          texto: t('partido.timeline.pausa_hidratacion'),
          lado: 'neutro',
          icono: 'water',
          tono: 'neutro',
        };
      case 'sustitucion':
        return {
          ...base,
          texto:
            i.equipo === 'rival'
              ? t('partido.timeline.sustitucionRival', { rival: partido?.rival ?? '' })
              : t('partido.timeline.sustitucion', {
                  entra: etiquetaJugador(i.entra_uid),
                  sale: etiquetaJugador(i.sale_uid),
                }),
          lado: ladoDe(i.equipo),
          icono: 'swap-horizontal',
          tono: 'neutro',
        };
      default: {
        const asistencia =
          i.tipo === 'gol' && i.asistencia_uid ? etiquetaJugador(i.asistencia_uid) : '';
        return {
          ...base,
          texto: [
            t(`partido.timeline.${i.tipo}`, { quien }),
            asistencia ? t('partido.timeline.asistencia', { nombre: asistencia }) : '',
          ]
            .filter(Boolean)
            .join(' · '),
          lado: ladoDe(i.equipo),
          icono: esGol(i.tipo) ? 'football' : 'square',
          tono: esGol(i.tipo) ? 'gol' : i.tipo === 'amarilla' ? 'amarilla' : 'roja',
        };
      }
    }
  };

  const actor = user && miembro ? { actorUid: user.uid, personaUid: miembro.persona_uid } : null;
  const situacion = situacionJugadores(alineacion, incs);
  const parte = Math.max(1, partido?.parte_actual ?? 1);
  const porParte = partido?.configuracion.minutos_por_parte ?? 1;
  const minutoMin = minutoInicioParte(parte, porParte) + 1;
  const minutoMax = porParte * parte + MAX_ANADIDO;

  const registrar = async (f: Flujo) => {
    if (!partido || !clubId || !actor) return;
    const dorsal = f.dorsal.trim() ? Number.parseInt(f.dorsal, 10) : Number.NaN;
    const res = prepararIncidencia(
      {
        tipo: f.tipo,
        equipo: f.equipo,
        jugador_uid: f.jugador_uid,
        sale_uid: f.sale_uid,
        entra_uid: f.entra_uid,
        asistencia_uid: f.asistencia_uid,
        dorsal_rival: Number.isNaN(dorsal) ? undefined : dorsal,
      },
      alineacion,
      incs,
    );
    if (!res.ok) {
      setFlujo({ ...f, error: res.error });
      return;
    }
    const { expulsion, ...datos } = res.incidencia;
    const m = normalizarMinuto(parte, f.minutoTotal, porParte);
    const r = await submit.run(() =>
      registrarIncidencia(
        clubId,
        actor,
        partido,
        { ...datos, parte, minuto: m.minuto, minuto_anadido: m.anadido },
        incs,
      ),
    );
    if (r.ok) {
      setFlujo(null);
      showProfileNotification({
        kind: 'success',
        messageKey: expulsion ? 'partido.registrada.expulsion' : `partido.registrada.${datos.tipo}`,
      });
    }
  };

  const ejecutar = async (accion: AccionPartido) => {
    if (!clubId || !actor) return;
    const r = await submit.run(() => aplicarAccion(clubId, actor, uid, accion, ahoraServidor));
    if (r.ok) showProfileNotification({ kind: 'success', messageKey: `partido.hecho.${accion}` });
  };

  const ultima = ultimaDeshacible(incs);
  const confirmar = async () => {
    if (!partido || !clubId || !actor) return;
    if (confirmacion === 'fin_parte') {
      await ejecutar('fin_parte');
      setConfirmacion(null);
    } else if (confirmacion === 'deshacer' && ultima) {
      const r = await submit.run(() =>
        anularIncidencia(clubId, actor.actorUid, partido, ultima.uid, incs),
      );
      if (r.ok) {
        setConfirmacion(null);
        showProfileNotification({ kind: 'success', messageKey: 'partido.deshacer.hecho' });
      }
    } else if (confirmacion === 'acta1') {
      setConfirmacion('acta2');
    } else if (confirmacion === 'acta2') {
      const r = await submit.run(() =>
        cerrarActa(clubId, actor, {
          partido,
          incidencias: incs,
          convocados,
          config: club?.configuracion ?? { amarillas_para_sancion: 5, partidos_sancion_roja: 1 },
        }),
      );
      if (r.ok) {
        setConfirmacion(null);
        showProfileNotification({
          kind: 'success',
          messageKey: 'partido.acta.cerrada',
          params: { count: r.value.sanciones },
        });
      }
    }
  };

  const estado = partido?.estado ?? 'programado';

  // Corregir el minuto de una incidencia (BL-17): quien registra, con el acta abierta.
  const corrige =
    permisos.registra &&
    Boolean(partido) &&
    !partido?.acta_cerrada &&
    (enJuego(estado) || estado === 'finalizado');
  const incCorreccion = correccion ? (incs.find((i) => i.uid === correccion.uid) ?? null) : null;
  const corrigiendo =
    correccion && incCorreccion && corrige && esCorregible(incCorreccion)
      ? {
          correccion,
          inc: incCorreccion,
          limites: limitesMinuto(incCorreccion.parte, porParte, incs),
        }
      : null;
  const guardarCorreccion = async () => {
    if (!corrigiendo || !partido || !clubId || !actor) return;
    const { correccion: c, inc } = corrigiendo;
    const r = corregirMinuto(inc, c.minutoTotal, { minutosPorParte: porParte, alineacion, incs });
    if (!r.ok) {
      setCorreccion({ ...c, incoherente: r.incidenciaUid });
      return;
    }
    if (r.sinCambios) {
      setCorreccion(null);
      return;
    }
    const nuevo = { minuto: r.minuto, minuto_anadido: r.minuto_anadido };
    const res = await submit.run(() =>
      corregirMinutoIncidencia(clubId, actor.actorUid, partido.uid, inc.uid, nuevo),
    );
    if (res.ok) {
      setCorreccion(null);
      showProfileNotification({
        kind: 'success',
        messageKey: 'partido.corregir.hecho',
        params: {
          antes: formatoMinuto({ minuto: inc.minuto, anadido: inc.minuto_anadido }),
          despues: formatoMinuto({ minuto: r.minuto, anadido: r.minuto_anadido }),
        },
      });
    }
  };
  const textoIncoherente = (uid: string | null): string | null => {
    const i = uid ? incs.find((x) => x.uid === uid) : undefined;
    if (!i) return null;
    const fila = textoIncidencia(i);
    // La propia incidencia, sin su minuto anterior.
    return i.uid === corrigiendo?.inc.uid ? fila.texto : `${fila.minuto} ${fila.texto}`;
  };
  // Anular con el acta cerrada (BL-16): el coordinador, con la temporada del partido abierta.
  const temporadaAbierta =
    temporadas?.find((x) => x.uid === partido?.temporada_uid)?.estado === 'abierta';
  const anula = permisos.anulaActa && Boolean(partido?.acta_cerrada) && temporadaAbierta;
  const incAnulacion = anulacion ? (incs.find((i) => i.uid === anulacion.uid) ?? null) : null;
  const anulando =
    anulacion && incAnulacion && anula && esCorregible(incAnulacion)
      ? { anulacion, inc: incAnulacion }
      : null;
  const confirmarAnulacion = async () => {
    if (!anulando || anulando.anulacion.incoherente || !partido || !clubId || !actor) return;
    const r = await submit.run(() =>
      anularConActaCerrada(clubId, actor.actorUid, {
        partido,
        incidenciaUid: anulando.inc.uid,
        incidencias: incs,
        config: club?.configuracion ?? { amarillas_para_sancion: 5, partidos_sancion_roja: 1 },
      }),
    );
    if (r.ok) {
      setAnulacion(null);
      showProfileNotification({
        kind: 'success',
        messageKey: 'partido.anularActa.hecho',
        params: { count: r.value.sanciones },
      });
    }
  };

  const disponibles = partido && !partido.acta_cerrada ? accionesDisponibles(partido) : [];
  const bloqueos =
    partido && estado === 'programado'
      ? bloqueosInicio({
          asistencia_validada: partido.asistencia_validada,
          alineacion,
          requeridos,
          ausentes,
        })
      : [];
  const configuracion = config ?? partido?.configuracion ?? { partes: 2, minutos_por_parte: 30 };

  const opciones = (() => {
    if (!flujo || flujo.equipo === 'rival' || flujo.paso === 'confirmar' || flujo.paso === 'rival')
      return [];
    const paso = flujo.paso === 'sale' || flujo.paso === 'entra' ? flujo.paso : 'jugador';
    return candidatosPaso(paso, flujo.tipo, situacion)
      .map((u) => ({ uid: u, texto: etiquetaJugador(u), dorsal: dorsalDe(u) ?? 999 }))
      .sort((a, b) => a.dorsal - b.dorsal);
  })();
  const opcionesAsistencia =
    flujo?.tipo === 'gol' && flujo.equipo === 'propio' && flujo.paso === 'confirmar'
      ? candidatosPaso('asistencia', 'gol', situacion)
          .filter((u) => u !== flujo.jugador_uid)
          .map((u) => ({ uid: u, texto: etiquetaJugador(u) }))
      : [];

  const enCampo = (s: 'campo' | 'banquillo' | 'expulsado') =>
    alineacion
      .filter((a) => situacion.get(a.jugador_uid)?.situacion === s)
      .sort((a, b) => a.numero_camiseta - b.numero_camiseta)
      .map((a) => ({
        uid: a.jugador_uid,
        texto: etiquetaJugador(a.jugador_uid),
        amarillas: situacion.get(a.jugador_uid)?.amarillas ?? 0,
      }));

  return {
    state: {
      loading: partido === undefined,
      partido: partido ?? null,
      permisos,
      estado,
      parte: partido?.parte_actual ?? 0,
      partes: partido?.configuracion.partes ?? 0,
      reloj: partido && enJuego(partido.estado) && minuto ? formatoMinuto(minuto) : null,
      local,
      visitante,
      golesLocal,
      golesVisitante,
      propioLocal: !visitantePropio,
      timeline: cronologico(incs)
        .reverse()
        .map((i) => ({
          ...textoIncidencia(i),
          anulada: i.anulada,
          corregible: corrige && esCorregible(i),
        })),
      timelineResumen: cronologico(vigentes(incs)).map((i) => ({
        ...textoIncidencia(i),
        anulable: anula && esCorregible(i),
      })),
      anulaActa: anula,
      anulacion: anulando
        ? {
            fila: textoIncidencia(anulando.inc),
            incoherente: textoIncoherente(anulando.anulacion.incoherente),
          }
        : null,
      goleadores: goles(incs).map(textoIncidencia),
      cargandoIncidencias: incidencias === undefined,
      // Preparación
      configuracion,
      configCambiada: config !== null,
      requeridos,
      bloqueos,
      titulares: alineacion.filter((a) => a.es_titular).length,
      sistemaNombre: sistema?.nombre ?? null,
      marcadoresAlineacion: (sistema?.posiciones ?? []).map((pos, i) => {
        const a = alineacion.find((x) => x.es_titular && x.orden === i);
        return {
          key: `alineado-${i}`,
          x: pos.x,
          y: pos.y,
          label: a ? String(a.numero_camiseta) : t(`coordinador.posicionesCortas.${pos.posicion}`),
          accessibilityLabel: a
            ? etiquetaJugador(a.jugador_uid)
            : t('partido.alineacion.puestoLibre', {
                puesto: t(`coordinador.posiciones.${pos.posicion}`),
              }),
        };
      }),
      editor: editor && permisos.prepara && estado === 'programado',
      editorParams: {
        partidoUid: uid,
        alineacion,
        sistemaUid,
        sistemas: sistemasModalidad,
        candidatos,
        ausentes,
        requeridos,
      },
      // En juego
      acciones: disponibles,
      ultimaParte: partido ? esUltimaParte(partido) : false,
      pausado: estado === 'descanso',
      registrable:
        permisos.registra && Boolean(partido) && !partido?.acta_cerrada && enJuego(estado),
      enCampo: enCampo('campo'),
      banquillo: enCampo('banquillo'),
      expulsados: enCampo('expulsado'),
      flujo,
      opciones,
      opcionesAsistencia,
      minutoFlujo: flujo ? formatoMinuto(normalizarMinuto(parte, flujo.minutoTotal, porParte)) : '',
      minutoMin,
      minutoMax,
      ultima: ultima ? textoIncidencia(ultima) : null,
      correccion: corrigiendo
        ? {
            fila: textoIncidencia(corrigiendo.inc),
            minutoTotal: corrigiendo.correccion.minutoTotal,
            minutoTexto: formatoMinuto(
              normalizarMinuto(corrigiendo.inc.parte, corrigiendo.correccion.minutoTotal, porParte),
            ),
            min: corrigiendo.limites.min,
            max: corrigiendo.limites.max,
            incoherente: textoIncoherente(corrigiendo.correccion.incoherente),
          }
        : null,
      confirmacion,
      submitting: submit.submitting,
      error: submit.error,
      actaCerrada: Boolean(partido?.acta_cerrada),
      puedeCerrarActa: permisos.registra && estado === 'finalizado' && !partido?.acta_cerrada,
    },
    actions: {
      accion: (a: AccionPartido) => {
        if (a === 'fin_parte') setConfirmacion('fin_parte');
        else void ejecutar(a);
      },
      abrirIncidencia: (tipo: TipoRegistrable, equipoInc: 'propio' | 'rival') =>
        setFlujo({
          tipo,
          equipo: equipoInc,
          paso: equipoInc === 'rival' ? 'rival' : tipo === 'sustitucion' ? 'sale' : 'jugador',
          dorsal: '',
          minutoTotal: minuto ? minuto.minuto + minuto.anadido : minutoMin,
          error: null,
        }),
      elegir: (u: string) => {
        if (!flujo) return;
        if (flujo.paso === 'sale') {
          setFlujo({ ...flujo, sale_uid: u, paso: 'entra', error: null });
          return;
        }
        if (flujo.paso === 'entra') {
          void registrar({ ...flujo, entra_uid: u });
          return;
        }
        const f: Flujo = { ...flujo, jugador_uid: u, error: null };
        if (flujo.tipo === 'amarilla') {
          const previa = prepararIncidencia(
            { tipo: 'amarilla', equipo: 'propio', jugador_uid: u },
            alineacion,
            incs,
          );
          if (previa.ok && previa.incidencia.tipo === 'segunda_amarilla') {
            setFlujo({ ...f, paso: 'confirmar', tipoFinal: 'segunda_amarilla' });
          } else {
            void registrar(f);
          }
          return;
        }
        setFlujo({ ...f, paso: 'confirmar', tipoFinal: flujo.tipo });
      },
      elegirAsistencia: (u: string | null) =>
        flujo && setFlujo({ ...flujo, asistencia_uid: u ?? undefined }),
      setDorsalRival: (texto: string) =>
        flujo && setFlujo({ ...flujo, dorsal: texto.replace(/\D/g, '').slice(0, 2), error: null }),
      setMinuto: (total: number) => flujo && setFlujo({ ...flujo, minutoTotal: total }),
      confirmarIncidencia: () => flujo && void registrar(flujo),
      cancelarIncidencia: () => setFlujo(null),
      pedirDeshacer: () => ultima && setConfirmacion('deshacer'),
      abrirCorreccion: (incidenciaUid: string) => {
        const i = incs.find((x) => x.uid === incidenciaUid);
        if (!i || !corrige || !esCorregible(i)) return;
        const { min, max } = limitesMinuto(i.parte, porParte, incs);
        setCorreccion({
          uid: incidenciaUid,
          minutoTotal: Math.min(max, Math.max(min, i.minuto + i.minuto_anadido)),
          incoherente: null,
        });
      },
      setMinutoCorreccion: (total: number) =>
        correccion && setCorreccion({ ...correccion, minutoTotal: total, incoherente: null }),
      guardarCorreccion: () => void guardarCorreccion(),
      cancelarCorreccion: () => setCorreccion(null),
      abrirAnulacion: (incidenciaUid: string) => {
        const i = incs.find((x) => x.uid === incidenciaUid);
        if (!i || !anula || !esCorregible(i)) return;
        const r = comprobarAnulacion(i, alineacion, incs);
        setAnulacion({ uid: i.uid, incoherente: r.ok ? null : r.incidenciaUid });
      },
      confirmarAnulacion: () => void confirmarAnulacion(),
      cancelarAnulacion: () => setAnulacion(null),
      pedirCierreActa: () => setConfirmacion('acta1'),
      confirmar: () => void confirmar(),
      cancelarConfirmacion: () => setConfirmacion(null),
      setPartes: (partes: number) => setConfig({ ...configuracion, partes }),
      setMinutos: (minutos: number) => setConfig({ ...configuracion, minutos_por_parte: minutos }),
      guardarConfiguracion: async () => {
        if (!config || !clubId || !user) return;
        const r = await submit.run(() => guardarConfiguracion(clubId, user.uid, uid, config));
        if (r.ok) {
          setConfig(null);
          showProfileNotification({
            kind: 'success',
            messageKey: 'partido.configuracion.guardada',
          });
        }
      },
      abrirEditor: () => setEditor(true),
      cerrarEditor: () => setEditor(false),
      validarAsistencia: () =>
        navigation.navigate('PaseLista', { tipo: 'partido', eventoUid: uid }),
    },
  };
}
