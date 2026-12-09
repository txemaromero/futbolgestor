import { useCallback, useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import {
  agruparPorCategoria,
  anadirJugador,
  disponibles,
  edadDe,
  estadoInicial,
  filtrarDisponibles,
  FILTROS_DISPONIBLES_VACIOS,
  hayCambiosPendientes,
  limitePlantilla,
  planAsignacion,
  quitarJugador,
  type EstadoAsignacion,
  type FiltrosDisponibles,
  type JugadorAsignable,
  type MotivoRechazoAlta,
} from '../../domain/coordinador/asignacion';
import { nombreCompleto } from '../../domain/coordinador/personas';
import { temporadaAnterior } from '../../domain/coordinador/temporadas';
import type { TranslationKey } from '../../i18n/types';
import type { Categoria, Equipo } from '../../models';
import { asignarJugadores } from '../../services/equipos.service';
import { datosParaAsignar } from '../../services/personas.service';
import { useAsyncData } from '../../shared/hooks/useAsyncData';
import { useSubmit } from '../../shared/hooks/useSubmit';
import { useTemporadaSeleccion } from '../TemporadaSeleccion';
import { useCategorias, useEquipos, usePersonas } from '../useClubData';

export interface JugadorConEdad extends JugadorAsignable {
  edad: number | null;
}

export interface GrupoConEdad {
  categoria: Categoria | null;
  jugadores: JugadorConEdad[];
}

export interface JugadorPlantilla extends JugadorConEdad {
  /** Añadido y pendiente de guardar. */
  pendiente: boolean;
  excepcionEdad: boolean;
  /** Asignado de todos modos con otro género que la categoría (BL-08). */
  excepcionGenero: boolean;
}

/** Aviso al añadir a alguien que no encaja en la categoría: por edad, por género o por ambos. */
export interface AvisoCategoria {
  jugador: JugadorAsignable;
  edad: number | null;
  fueraEdad: boolean;
  fueraGenero: boolean;
}

export interface AsignarJugadoresViewModel {
  state: {
    loading: boolean;
    equipo: Equipo | null;
    categoria: Categoria | null;
    limite: number;
    plantilla: JugadorPlantilla[];
    /** Quitados pendientes de guardar (se pueden recuperar). */
    quitados: JugadorPlantilla[];
    grupos: GrupoConEdad[];
    filtros: FiltrosDisponibles;
    categorias: Categoria[];
    equiposAnteriores: Equipo[];
    hayCambios: boolean;
    resumen: { anadidos: number; quitados: number };
    avisoEdad: AvisoCategoria | null;
    errorAlta: MotivoRechazoAlta | null;
    confirmar: boolean;
    submitting: boolean;
    error: TranslationKey | null;
    editable: boolean;
  };
  actions: {
    setFiltro: <K extends keyof FiltrosDisponibles>(k: K, v: FiltrosDisponibles[K]) => void;
    anadir: (personaUid: string) => void;
    forzarAlta: () => void;
    cancelarAviso: () => void;
    cerrarError: () => void;
    quitar: (personaUid: string) => void;
    deshacer: (personaUid: string) => void;
    descartar: () => void;
    pedirGuardar: () => void;
    cancelarGuardar: () => void;
    guardar: () => Promise<void>;
  };
}

/**
 * CU-06 «Asignar jugadores a equipo» (§8.2): dos listas (plantilla y disponibles agrupados por
 * categoría y filtrables), validaciones de edad, duplicados y límite, cambios pendientes con
 * «Guardar cambios» y transacción con detección de conflictos.
 */
export function useAsignarJugadoresViewModel(equipoUid: string): AsignarJugadoresViewModel {
  const { user } = useAuth();
  const { clubId, club } = useClub();
  const { showProfileNotification } = useNotifications();
  const { temporadas, temporada, temporadaUid, esActiva, editable } = useTemporadaSeleccion();
  const equipos = useEquipos(temporadaUid);
  const anterior = temporada && temporadas ? temporadaAnterior(temporadas, temporada) : null;
  const equiposAnteriores = useEquipos(anterior?.uid ?? null);
  const personas = usePersonas();
  const categoriasLista = useCategorias();
  const categorias = useMemo(() => categoriasLista ?? [], [categoriasLista]);
  const equipo = equipos?.find((e) => e.uid === equipoUid) ?? null;
  const categoria = categorias.find((c) => c.uid === equipo?.categoria_uid) ?? null;

  // Jugadores del club (activos y sin bloquear), su fecha de nacimiento y su género (privado).
  const candidatos = useMemo(
    () =>
      (personas ?? []).filter(
        (p) => p.roles.includes('jugador') && p.estado === 'activo' && !p.bloqueado,
      ),
    [personas],
  );
  const uids = candidatos.map((p) => p.uid).sort();
  const fechas = useAsyncData(
    clubId && uids.length > 0 ? `${clubId}:${uids.join(',')}` : null,
    () => datosParaAsignar(clubId ?? '', uids),
  );

  const jugadores = useMemo<JugadorAsignable[]>(() => {
    const equipoDe = new Map<string, string>();
    for (const e of equipos ?? []) {
      if (!e.eliminado_en) for (const j of e.jugadores_uids) equipoDe.set(j, e.uid);
    }
    const anteriorDe = new Map<string, string>();
    for (const e of equiposAnteriores ?? [])
      for (const j of e.jugadores_uids) anteriorDe.set(j, e.uid);
    return candidatos.map((p) => ({
      persona_uid: p.uid,
      nombre: nombreCompleto(p),
      fecha_nacimiento: fechas.data?.[p.uid]?.fecha_nacimiento ?? null,
      genero: fechas.data?.[p.uid]?.genero ?? null,
      posicion: p.posicion_habitual ?? null,
      numero_camiseta: p.numero_camiseta ?? null,
      equipo_temporada_uid: equipoDe.get(p.uid) ?? null,
      equipo_anterior_uid: anteriorDe.get(p.uid) ?? null,
    }));
  }, [candidatos, equipos, equiposAnteriores, fechas.data]);
  const porUid = useMemo(() => new Map(jugadores.map((j) => [j.persona_uid, j])), [jugadores]);

  // Cambios pendientes: hasta el primer cambio se sigue a la plantilla en tiempo real.
  const [local, setLocal] = useState<EstadoAsignacion | null>(null);
  const estado: EstadoAsignacion | null =
    local && local.equipoUid === equipoUid ? local : equipo ? estadoInicial(equipo) : null;

  const [filtros, setFiltros] = useState<FiltrosDisponibles>(FILTROS_DISPONIBLES_VACIOS);
  const [avisoEdad, setAvisoEdad] = useState<AvisoCategoria | null>(null);
  const [errorAlta, setErrorAlta] = useState<MotivoRechazoAlta | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const { submitting, error, setError, run } = useSubmit();

  const limite = equipo ? limitePlantilla(equipo, club?.configuracion) : 0;
  const ctx = useMemo(
    () => ({
      limite,
      categoria,
      temporada: temporada ?? { fecha_inicio: new Date() },
    }),
    [categoria, limite, temporada],
  );

  const enriquecer = useCallback(
    (uid: string, e: EstadoAsignacion): JugadorPlantilla => {
      const j = porUid.get(uid) ?? {
        persona_uid: uid,
        nombre: uid,
        fecha_nacimiento: null,
        genero: null,
        posicion: null,
        numero_camiseta: null,
        equipo_temporada_uid: equipoUid,
        equipo_anterior_uid: null,
      };
      return {
        ...j,
        edad: edadDe(j, ctx.temporada),
        pendiente: !e.originales.includes(uid),
        excepcionEdad: e.excepcionesEdad.includes(uid),
        excepcionGenero: e.excepcionesGenero.includes(uid),
      };
    },
    [ctx.temporada, equipoUid, porUid],
  );

  const intentar = (personaUid: string, forzar: boolean) => {
    const jugador = porUid.get(personaUid);
    if (!estado || !jugador) return;
    const { estado: nuevo, resultado } = anadirJugador(estado, jugador, ctx, { forzar });
    if (resultado.tipo === 'aviso_categoria') {
      setAvisoEdad({
        jugador,
        edad: resultado.edad,
        fueraEdad: resultado.fueraEdad,
        fueraGenero: resultado.fueraGenero,
      });
    } else if (resultado.tipo === 'error') setErrorAlta(resultado.motivo);
    else {
      setLocal(nuevo);
      setAvisoEdad(null);
    }
  };

  const guardar = async () => {
    if (!estado || !equipo || !clubId || !user) return;
    const nombres = Object.fromEntries(jugadores.map((j) => [j.persona_uid, j.nombre]));
    const result = await run(() =>
      asignarJugadores({
        clubId,
        actorUid: user.uid,
        equipo,
        esTemporadaActiva: esActiva,
        estado,
        nombres,
      }),
    );
    setConfirmar(false);
    if (result.ok) {
      setLocal(null);
      showProfileNotification({
        kind: 'success',
        messageKey: 'coordinador.asignacion.guardada',
        params: { anadidos: result.value.anadidos.length, quitados: result.value.quitados.length },
      });
    }
  };

  const plan = estado ? planAsignacion(estado) : null;
  const grupos = useMemo<GrupoConEdad[]>(
    () =>
      estado && temporada
        ? agruparPorCategoria(
            filtrarDisponibles(disponibles(jugadores, estado), filtros, { temporada, categorias }),
            categorias,
            temporada,
          ).map((g) => ({
            categoria: g.categoria,
            jugadores: g.jugadores.map((j) => ({ ...j, edad: edadDe(j, temporada) })),
          }))
        : [],
    [categorias, estado, filtros, jugadores, temporada],
  );

  return {
    state: {
      loading: equipos === undefined || personas === undefined || fechas.loading,
      equipo,
      categoria,
      limite,
      plantilla: estado ? estado.actuales.map((u) => enriquecer(u, estado)) : [],
      quitados: plan && estado ? plan.quitados.map((u) => enriquecer(u, estado)) : [],
      grupos,
      filtros,
      categorias,
      equiposAnteriores: equiposAnteriores ?? [],
      hayCambios: estado ? hayCambiosPendientes(estado) : false,
      resumen: { anadidos: plan?.anadidos.length ?? 0, quitados: plan?.quitados.length ?? 0 },
      avisoEdad,
      errorAlta,
      confirmar,
      submitting,
      error,
      editable,
    },
    actions: {
      setFiltro: (k, v) => setFiltros((f) => ({ ...f, [k]: v })),
      anadir: (uid) => intentar(uid, false),
      forzarAlta: () => {
        if (avisoEdad) intentar(avisoEdad.jugador.persona_uid, true);
      },
      cancelarAviso: () => setAvisoEdad(null),
      cerrarError: () => setErrorAlta(null),
      quitar: (uid) => {
        if (estado) setLocal(quitarJugador(estado, uid));
      },
      // Recuperar a un jugador quitado: ya estaba en la plantilla, no se revalida su edad.
      deshacer: (uid) => intentar(uid, true),
      // Descartar (o «Recargar» tras un conflicto): se vuelve a la plantilla en tiempo real.
      descartar: () => {
        setLocal(null);
        setError(null);
      },
      pedirGuardar: () => setConfirmar(true),
      cancelarGuardar: () => setConfirmar(false),
      guardar,
    },
  };
}
