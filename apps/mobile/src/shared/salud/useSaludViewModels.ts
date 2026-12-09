import { useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useConnectivity } from '../../contexts/ConnectivityContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useRole } from '../../contexts/RoleContext';
import { useEquipos } from '../../coordinator/useClubData';
import { hasErrors, type FieldErrors } from '../../domain/auth/validation';
import { molestiasRepetidas, type MolestiaRepetida } from '../../domain/bienestar/molestias';
import { esPre } from '../../domain/bienestar/resumen';
import { thresholds } from '../../domain/config/thresholds';
import { textoOpcional } from '../../domain/coordinador/estructura';
import { sumarDias } from '../../domain/intervalos';
import { isCoachOf, isCoordinator } from '../../domain/permissions';
import {
  diasDeBaja,
  estadoSaludJugador,
  ordenarIncidencias,
  progresoActual,
  REPORTE_VACIO,
  saludAInput,
  saludNueva,
  serieProgreso,
  validarReporte,
  validarSalud,
  validarSeguimiento,
  type ReporteField,
  type ReporteInput,
  type SaludField,
  type SaludInput,
} from '../../domain/salud/salud';
import { zonaGuardada } from '../../domain/salud/zonas';
import { useEquipoActivo } from '../../entrenador/EquipoActivo';
import type { EstadoSalud, Salud, SeguimientoSalud } from '../../models';
import {
  anadirSeguimiento,
  darAlta,
  guardarIncidencia,
  nuevoIdSalud,
  revisarIncidencia,
  subscribeIncidencia,
  subscribeSaludEquipos,
  subscribeSaludJugadores,
  subscribeSeguimiento,
} from '../../services/salud.service';
import { cargarBienestarEquipo } from '../../services/bienestar.service';
import { useAsyncData } from '../hooks/useAsyncData';
import { useDraft } from '../hooks/useDraft';
import { useSubmit } from '../hooks/useSubmit';
import { useSubscription } from '../hooks/useSubscription';
import { useJugadoresPropios, usePersonasPorUid } from '../convocatorias/useConvocatoriaDatos';
import { useSaludNavigation } from './navigation';

/** Puede editar la incidencia (coordinador o entrenador del equipo, §7.2 y reglas). */
function puedeEditarSalud(
  activeRole: string | null,
  miembro: Parameters<typeof isCoordinator>[0],
  equipoUid: string,
): boolean {
  if (activeRole === 'coordinador') return isCoordinator(miembro);
  if (activeRole === 'entrenador') return isCoachOf(miembro, equipoUid);
  return false;
}

/** Equipos cuya salud ve el rol activo: todos (coordinador) o los suyos (staff). */
function useAlcanceSalud(): readonly string[] | 'all' | null {
  const { activeRole, visibleTeams } = useRole();
  if (activeRole === 'coordinador') return 'all';
  if (activeRole === 'entrenador' || activeRole === 'ayudante') return visibleTeams;
  return null;
}

function claveAlcance(alcance: readonly string[] | 'all'): string {
  return alcance === 'all' ? '*' : [...alcance].sort().join(',');
}

export type FiltroSalud = EstadoSalud | 'abiertas' | null;

/** Salud del equipo (§8.6): incidencias de los equipos del staff, sin revisar primero. */
export function useSaludEquipoViewModel() {
  const { clubId } = useClub();
  const { activeRole } = useRole();
  const navigation = useSaludNavigation();
  const alcance = useAlcanceSalud();
  const personas = usePersonasPorUid();
  const { temporada } = useClub();
  const equipos = useEquipos(temporada?.uid ?? null);
  const [filtro, setFiltro] = useState<FiltroSalud>('abiertas');
  const [equipoFiltro, setEquipoFiltro] = useState<string | null>(null);
  const incidencias = useSubscription<Salud[]>(
    clubId && alcance ? `${clubId}|salud-eq|${claveAlcance(alcance)}` : null,
    (_k, onData, onError) => subscribeSaludEquipos(clubId ?? '', alcance ?? [], onData, onError),
  );
  const lista = ordenarIncidencias(incidencias ?? []).filter(
    (s) =>
      (filtro === null || (filtro === 'abiertas' ? s.estado !== 'alta' : s.estado === filtro)) &&
      (!equipoFiltro || s.equipo_uid === equipoFiltro),
  );
  return {
    state: {
      cargando: incidencias === undefined,
      lista,
      sinRevisar: (incidencias ?? []).filter((s) => !s.revisada && !s.eliminado_en).length,
      filtro,
      equipoFiltro,
      equiposOpciones:
        alcance === 'all'
          ? (equipos ?? []).map((e) => ({ value: e.uid, label: e.nombre }))
          : (equipos ?? [])
              .filter((e) => (alcance ?? []).includes(e.uid))
              .map((e) => ({ value: e.uid, label: e.nombre })),
      puedeCrear: activeRole === 'coordinador' || activeRole === 'entrenador',
      nombre: personas.nombre,
    },
    actions: {
      setFiltro,
      setEquipoFiltro,
      abrir: (s: Salud) => navigation.navigate('SaludDetalle', { saludId: s.uid }),
      nueva: () => navigation.navigate('SaludForm', {}),
    },
  };
}

/**
 * Detalle de una incidencia (§8.6): datos, seguimiento con gráfica de progreso y, para el
 * staff que puede editar, revisar, editar, añadir seguimiento y dar el alta.
 */
export function useSaludDetalleViewModel(saludId: string, hoy: Date = new Date()) {
  const { user } = useAuth();
  const { clubId, miembro } = useClub();
  const { activeRole } = useRole();
  const { showProfileNotification } = useNotifications();
  const navigation = useSaludNavigation();
  const personas = usePersonasPorUid();
  const salud = useSubscription<Salud>(
    clubId ? `${clubId}|salud|${saludId}` : null,
    (_k, onData, onError) => subscribeIncidencia(clubId ?? '', saludId, onData, onError),
  );
  const seguimiento = useSubscription<SeguimientoSalud[]>(
    clubId && salud ? `${clubId}|seg|${saludId}` : null,
    (_k, onData, onError) => subscribeSeguimiento(clubId ?? '', saludId, onData, onError),
  );
  const submit = useSubmit();
  const [nota, setNota] = useState('');
  const [progreso, setProgreso] = useState('');
  const [errores, setErrores] = useState<FieldErrors<'nota' | 'progreso_pct'>>({});
  const [confirmarAlta, setConfirmarAlta] = useState(false);

  const editable = Boolean(salud) && puedeEditarSalud(activeRole, miembro, salud?.equipo_uid ?? '');
  const ejecutar = async (
    accion: () => Promise<unknown>,
    mensaje:
      'salud.detalle.revisada' | 'salud.detalle.altaHecha' | 'salud.detalle.seguimientoGuardado',
  ) => {
    const r = await submit.run(accion);
    if (r.ok) showProfileNotification({ kind: 'success', messageKey: mensaje });
    return r.ok;
  };

  return {
    state: {
      // También el seguimiento: sin él, el progreso se vería un momento en «0 %».
      cargando: salud === undefined || seguimiento === undefined,
      salud: salud ?? null,
      jugador: salud ? personas.nombre(salud.jugador_uid) : '',
      reportadaPor: salud ? personas.nombre(salud.reportado_por) : '',
      dias: salud ? diasDeBaja(salud, hoy) : 0,
      seguimiento: [...(seguimiento ?? [])].sort((a, b) => b.fecha.getTime() - a.fecha.getTime()),
      serie: serieProgreso(seguimiento ?? []),
      progreso: salud ? progresoActual(salud, seguimiento ?? []) : 0,
      editable,
      nota,
      progresoTexto: progreso,
      errores,
      confirmarAlta,
      submitting: submit.submitting,
      error: submit.error,
      nombre: personas.nombre,
    },
    actions: {
      revisar: () => {
        if (clubId && user && salud)
          void ejecutar(
            () => revisarIncidencia(clubId, user.uid, salud.uid),
            'salud.detalle.revisada',
          );
      },
      editar: () => navigation.navigate('SaludForm', { saludId }),
      setNota: (v: string) => {
        setNota(v);
        setErrores((e) => ({ ...e, nota: undefined }));
      },
      setProgreso: (v: string) => {
        setProgreso(v);
        setErrores((e) => ({ ...e, progreso_pct: undefined }));
      },
      guardarSeguimiento: async () => {
        if (!clubId || !user || !miembro || !salud) return;
        const valor = /^\d+$/.test(progreso.trim()) ? Number(progreso.trim()) : Number.NaN;
        const v = validarSeguimiento({ nota, progreso_pct: valor });
        setErrores(v);
        if (hasErrors(v)) return;
        const ok = await ejecutar(
          () =>
            anadirSeguimiento(
              clubId,
              user.uid,
              salud,
              { nota: nota.trim(), progreso_pct: valor, registrado_por: miembro.persona_uid },
              hoy,
            ),
          'salud.detalle.seguimientoGuardado',
        );
        if (ok) {
          setNota('');
          setProgreso('');
        }
      },
      pedirAlta: () => setConfirmarAlta(true),
      cancelarAlta: () => setConfirmarAlta(false),
      confirmarAlta: async () => {
        setConfirmarAlta(false);
        if (clubId && user && salud)
          await ejecutar(
            () => darAlta(clubId, user.uid, salud.uid, hoy),
            'salud.detalle.altaHecha',
          );
      },
    },
  };
}

/** Alta o edición de una incidencia por el staff (§8.6). */
export function useSaludFormViewModel(
  params: { saludId?: string; jugadorUid?: string } | undefined,
  hoy: Date = new Date(),
) {
  const saludId = params?.saludId;
  const { user } = useAuth();
  const { clubId, miembro, temporada } = useClub();
  const { activeRole, visibleTeams } = useRole();
  const { showProfileNotification } = useNotifications();
  const navigation = useSaludNavigation();
  const personas = usePersonasPorUid();
  const equipos = useEquipos(temporada?.uid ?? null);
  const existente = useSubscription<Salud>(
    clubId && saludId ? `${clubId}|salud|${saludId}` : null,
    (_k, onData, onError) => subscribeIncidencia(clubId ?? '', saludId ?? '', onData, onError),
  );
  const base = useMemo<SaludInput>(
    () => (existente ? saludAInput(existente) : saludNueva(params?.jugadorUid ?? null, hoy)),
    // `hoy` solo cuenta en el primer render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [existente, params?.jugadorUid],
  );
  const { form, setField } = useDraft<SaludInput>(base);
  const [errores, setErrores] = useState<FieldErrors<SaludField>>({});
  const submit = useSubmit();

  // Jugadores de los equipos que el rol puede gestionar (coordinador: todos).
  const gestionables = (equipos ?? []).filter((e) =>
    activeRole === 'coordinador'
      ? true
      : visibleTeams !== 'all' && visibleTeams.includes(e.uid) && isCoachOf(miembro, e.uid),
  );
  const equipoDe = (jugador: string) =>
    gestionables.find((e) => e.jugadores_uids.includes(jugador))?.uid ?? null;
  const opciones = gestionables.flatMap((e) =>
    e.jugadores_uids.map((uid) => ({
      value: uid,
      label: personas.nombre(uid),
      sublabel: e.nombre,
    })),
  );

  const set = <K extends SaludField>(k: K, v: SaludInput[K]) => {
    setField(k, v);
    setErrores((e) => ({ ...e, [k]: undefined }));
  };

  const guardar = async () => {
    const v = validarSalud(form, hoy);
    setErrores(v);
    if (hasErrors(v) || !clubId || !user || !miembro || !form.jugador_uid) return;
    const equipoUid = existente?.equipo_uid ?? equipoDe(form.jugador_uid);
    if (!equipoUid) {
      setErrores({ jugador_uid: 'salud.errores.sinPermiso' });
      return;
    }
    const r = await submit.run(() =>
      guardarIncidencia(
        clubId,
        user.uid,
        saludId ?? null,
        {
          jugador_uid: form.jugador_uid ?? '',
          equipo_uid: equipoUid,
          tipo: form.tipo,
          zona: zonaGuardada({ zona: form.zona, otra: form.zona_otra }),
          gravedad: form.gravedad,
          descripcion: textoOpcional(form.descripcion),
          fecha_inicio: form.fecha_inicio,
          fecha_alta_prevista: form.fecha_alta_prevista,
          estado: form.estado,
          ...(form.estado === 'alta' && !existente?.fecha_alta ? { fecha_alta: hoy } : {}),
        },
        miembro.persona_uid,
      ),
    );
    if (!r.ok) return;
    showProfileNotification({ kind: 'success', messageKey: 'salud.form.guardado' });
    navigation.goBack();
  };

  return {
    state: {
      cargando: Boolean(saludId) && existente === undefined,
      editando: Boolean(saludId),
      sinPermiso:
        (Boolean(existente) &&
          !puedeEditarSalud(activeRole, miembro, existente?.equipo_uid ?? '')) ||
        (!saludId && !(activeRole === 'coordinador' || activeRole === 'entrenador')),
      form,
      errores,
      opciones,
      jugadorFijo: Boolean(saludId),
      submitting: submit.submitting,
      error: submit.error,
    },
    actions: { set, guardar },
  };
}

/** «Mi salud» (jugador) y «Salud de tus jugadores» (familiar). */
export function useMiSaludViewModel() {
  const { clubId } = useClub();
  const { activeRole } = useRole();
  const { pendientes } = useConnectivity();
  const navigation = useSaludNavigation();
  const propios = useJugadoresPropios();
  const personas = usePersonasPorUid();
  const incidencias = useSubscription<Salud[]>(
    clubId && propios.length > 0 ? `${clubId}|mi-salud|${[...propios].sort().join(',')}` : null,
    (_k, onData, onError) => subscribeSaludJugadores(clubId ?? '', propios, onData, onError),
  );
  return {
    state: {
      familiar: activeRole === 'familiar',
      cargando: propios.length > 0 && incidencias === undefined,
      lista: ordenarIncidencias(incidencias ?? []),
      mostrarNombre: propios.length > 1 || activeRole === 'familiar',
      nombre: personas.nombre,
      puedeReportar: propios.length > 0,
      /** Reportes hechos sin conexión que aún no se han enviado (§13). */
      reportesPendientes: pendientes.flatMap((op) =>
        op.tipo === 'reporte_salud' && propios.includes(op.datos.datos.jugador_uid)
          ? [{ id: op.datos.id, ...op.datos.datos }]
          : [],
      ),
    },
    actions: {
      abrir: (s: Salud) => navigation.navigate('SaludDetalle', { saludId: s.uid }),
      reportar: () => navigation.navigate('ReportarSalud', {}),
    },
  };
}

/** Progreso de una incidencia para listas («60 %»). */
export function useProgresoIncidencia(salud: Salud) {
  const { clubId } = useClub();
  const seguimiento = useSubscription<SeguimientoSalud[]>(
    clubId ? `${clubId}|seg|${salud.uid}` : null,
    (_k, onData, onError) => subscribeSeguimiento(clubId ?? '', salud.uid, onData, onError),
  );
  return progresoActual(salud, seguimiento ?? []);
}

/** Reporte privado del jugador o su familia (§8.6): lo revisa el cuerpo técnico. */
export function useReportarSaludViewModel(
  params: { jugadorUid?: string } | undefined,
  hoy: Date = new Date(),
) {
  const { user } = useAuth();
  const { clubId, miembro } = useClub();
  const { showProfileNotification } = useNotifications();
  const { ejecutar } = useConnectivity();
  const navigation = useSaludNavigation();
  const propios = useJugadoresPropios();
  const personas = usePersonasPorUid();
  const [jugador, setJugador] = useState<string | null>(params?.jugadorUid ?? null);
  const { form, setField } = useDraft<ReporteInput>(REPORTE_VACIO);
  const [errores, setErrores] = useState<FieldErrors<ReporteField | 'jugador'>>({});
  const submit = useSubmit();
  const elegido = jugador ?? (propios.length === 1 ? (propios[0] ?? null) : null);

  const guardar = async () => {
    const v: FieldErrors<ReporteField | 'jugador'> = validarReporte(form);
    if (!elegido) v.jugador = 'validation.required';
    const equipo = elegido ? (personas.persona(elegido)?.equipo_uid ?? null) : null;
    if (elegido && !equipo) v.jugador = 'salud.reportar.sinEquipo';
    setErrores(v);
    if (hasErrors(v) || !clubId || !user || !miembro || !elegido || !equipo) return;
    const r = await submit.run(
      () =>
        ejecutar(
          {
            tipo: 'reporte_salud',
            datos: {
              // ID fijo: si el envío se repite (cola offline), no se duplica.
              id: nuevoIdSalud(clubId),
              datos: {
                jugador_uid: elegido,
                equipo_uid: equipo,
                tipo: form.tipo,
                zona: zonaGuardada({ zona: form.zona, otra: form.zona_otra }),
                gravedad: form.gravedad,
                descripcion: textoOpcional(form.descripcion),
              },
              reportadoPor: miembro.persona_uid,
              hoy,
            },
          },
          { clubId, actorUid: user.uid },
        ),
      { sinConexion: true },
    );
    if (!r.ok) return;
    showProfileNotification(
      r.value.estado === 'pendiente'
        ? { kind: 'info', messageKey: 'offline.guardadoSinConexion' }
        : { kind: 'success', messageKey: 'salud.reportar.enviado' },
    );
    navigation.goBack();
  };

  return {
    state: {
      form,
      errores,
      jugador: elegido,
      opciones: propios.map((uid) => ({ value: uid, label: personas.nombre(uid) })),
      elegirJugador: propios.length > 1,
      submitting: submit.submitting,
      error: submit.error,
    },
    actions: {
      set: <K extends ReporteField>(k: K, v: ReporteInput[K]) => {
        setField(k, v);
        setErrores((e) => ({ ...e, [k]: undefined }));
      },
      setJugador: (uid: string | null) => {
        setJugador(uid);
        setErrores((e) => ({ ...e, jugador: undefined }));
      },
      guardar,
    },
  };
}

/**
 * Ficha del equipo (§8.9): plantilla con dorsal, posición y estado de salud, y las molestias
 * que se repiten en la misma zona en sus formularios previos recientes (BL-25).
 */
export function useFichaEquipoViewModel(ahora: Date = new Date()) {
  const { clubId, temporada } = useClub();
  const { activeRole, visibleTeams } = useRole();
  const navigation = useSaludNavigation();
  const activo = useEquipoActivo();
  const personas = usePersonasPorUid();
  const equipos = useEquipos(temporada?.uid ?? null);
  const equipoUid =
    activeRole === 'entrenador'
      ? activo.equipoUid
      : visibleTeams !== 'all'
        ? (visibleTeams[0] ?? null)
        : null;
  const equipo = equipos?.find((e) => e.uid === equipoUid) ?? null;
  const incidencias = useSubscription<Salud[]>(
    clubId && equipoUid ? `${clubId}|salud-eq|${equipoUid}` : null,
    (_k, onData, onError) =>
      subscribeSaludEquipos(clubId ?? '', [equipoUid ?? ''], onData, onError),
  );
  // Formularios previos del equipo en la ventana de las molestias repetidas (los lee el staff).
  const dias = thresholds.alertas.molestiasRepetidas.dias;
  const bienestar = useAsyncData(
    clubId && equipoUid ? `${clubId}|ficha-bien|${equipoUid}` : null,
    () => cargarBienestarEquipo(clubId ?? '', equipoUid ?? '', sumarDias(ahora, -dias)),
  );
  const repetidas = (uid: string): MolestiaRepetida[] =>
    molestiasRepetidas(
      (bienestar.data ?? []).filter((b) => b.jugador_uid === uid).filter(esPre),
      ahora,
    );
  const jugadores = [...(equipo?.jugadores_uids ?? [])]
    .map((uid) => ({ uid, persona: personas.persona(uid), nombre: personas.nombre(uid) }))
    .sort(
      (a, b) =>
        (a.persona?.numero_camiseta ?? 999) - (b.persona?.numero_camiseta ?? 999) ||
        a.nombre.localeCompare(b.nombre),
    );
  return {
    state: {
      cargando: equipos === undefined || (Boolean(equipoUid) && incidencias === undefined),
      equipo: equipo?.nombre ?? null,
      jugadores: jugadores.map((j) => ({
        ...j,
        salud: estadoSaludJugador(incidencias ?? [], j.uid),
        incidencia:
          ordenarIncidencias(
            (incidencias ?? []).filter((s) => s.jugador_uid === j.uid && s.estado !== 'alta'),
          )[0] ?? null,
        molestiasRepetidas: repetidas(j.uid),
      })),
      /** Días de la ventana de las molestias repetidas (para el texto). */
      diasMolestias: dias,
    },
    actions: {
      abrir: (s: Salud) => navigation.navigate('SaludDetalle', { saludId: s.uid }),
    },
  };
}
