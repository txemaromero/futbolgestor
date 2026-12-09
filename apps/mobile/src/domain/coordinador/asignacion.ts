import {
  CONFIGURACION_CLUB_POR_DEFECTO,
  GRUPO_POR_POSICION,
  type Categoria,
  type ConfiguracionClub,
  type Equipo,
  type GeneroPersona,
  type GrupoPosicion,
  type Posicion,
  type Temporada,
} from '../../models';
import { coincideBusqueda, compararTexto } from '../texto';
import { categoriaParaEdad, edadDeportiva, encajaGenero, enRangoDeEdad } from './edad';

/**
 * Asignación de jugadores a un equipo (CU-06, §8.2). Funciones puras: el ViewModel mantiene
 * el estado de cambios pendientes y el servicio aplica el plan en una transacción que vuelve
 * a comprobar los conflictos con datos frescos.
 */

/** Jugador candidato a la plantilla (datos ya combinados por el ViewModel). */
export interface JugadorAsignable {
  persona_uid: string;
  /** Nombre completo para mostrar y buscar. */
  nombre: string;
  /** De `privado/datos`; `null` si no consta. */
  fecha_nacimiento: Date | null;
  /** De `privado/datos` (BL-08); `null` si no consta. */
  genero: GeneroPersona | null;
  posicion: Posicion | null;
  numero_camiseta: number | null;
  /** Equipo en la temporada del equipo que se edita (`null` = libre). */
  equipo_temporada_uid: string | null;
  /** Equipo en la temporada anterior (filtro «equipo anterior»). */
  equipo_anterior_uid: string | null;
}

/** Límite de plantilla: el del equipo o el del club (25 por defecto). */
export function limitePlantilla(
  equipo: Pick<Equipo, 'max_jugadores'>,
  configuracion?: Pick<ConfiguracionClub, 'max_jugadores_equipo'> | null,
): number {
  return (
    equipo.max_jugadores ??
    configuracion?.max_jugadores_equipo ??
    CONFIGURACION_CLUB_POR_DEFECTO.max_jugadores_equipo
  );
}

// ---------------------------------------------------------------------------------------
// Cambios pendientes de guardar
// ---------------------------------------------------------------------------------------

export interface EstadoAsignacion {
  equipoUid: string;
  /** Plantilla tal y como se cargó (base para detectar cambios concurrentes). */
  originales: readonly string[];
  /** Plantilla con los cambios pendientes aplicados. */
  actuales: readonly string[];
  /** Jugadores añadidos con «Asignar de todos modos» (fuera del rango de edad). */
  excepcionesEdad: readonly string[];
  /** Jugadores añadidos con «Asignar de todos modos» (de otro género que la categoría, BL-08). */
  excepcionesGenero: readonly string[];
}

export function estadoInicial(equipo: Pick<Equipo, 'uid' | 'jugadores_uids'>): EstadoAsignacion {
  return {
    equipoUid: equipo.uid,
    originales: [...equipo.jugadores_uids],
    actuales: [...equipo.jugadores_uids],
    excepcionesEdad: [],
    excepcionesGenero: [],
  };
}

export interface ContextoAlta {
  limite: number;
  /** Categoría del equipo (`null` si no se encuentra: no se valida la edad ni el género). */
  categoria: (Pick<Categoria, 'edad_min' | 'edad_max'> & Partial<Pick<Categoria, 'genero'>>) | null;
  temporada: Pick<Temporada, 'fecha_inicio'>;
}

export type MotivoRechazoAlta = 'duplicado' | 'limite' | 'otro_equipo';

export type ResultadoAlta =
  | { tipo: 'ok'; excepcionEdad: boolean; excepcionGenero: boolean }
  /**
   * No encaja en la categoría: fuera del rango de edad (o sin fecha de nacimiento) o de otro
   * género (BL-08). Requiere «Asignar de todos modos».
   */
  | { tipo: 'aviso_categoria'; edad: number | null; fueraEdad: boolean; fueraGenero: boolean }
  | { tipo: 'error'; motivo: MotivoRechazoAlta };

export function edadDe(
  jugador: Pick<JugadorAsignable, 'fecha_nacimiento'>,
  temporada: Pick<Temporada, 'fecha_inicio'>,
): number | null {
  return jugador.fecha_nacimiento ? edadDeportiva(jugador.fecha_nacimiento, temporada) : null;
}

/**
 * Validaciones al añadir (CU-06): sin duplicados, libre en la temporada, límite de plantilla y
 * que encaje en la categoría: edad dentro del rango y, si consta, su género (BL-08). Si no
 * encaja, aviso que se puede forzar.
 */
export function validarAlta(
  estado: EstadoAsignacion,
  jugador: JugadorAsignable,
  ctx: ContextoAlta,
  opciones: { forzar?: boolean } = {},
): ResultadoAlta {
  if (estado.actuales.includes(jugador.persona_uid)) return { tipo: 'error', motivo: 'duplicado' };
  if (jugador.equipo_temporada_uid && jugador.equipo_temporada_uid !== estado.equipoUid) {
    return { tipo: 'error', motivo: 'otro_equipo' };
  }
  if (estado.actuales.length >= ctx.limite) return { tipo: 'error', motivo: 'limite' };

  const edad = edadDe(jugador, ctx.temporada);
  const fueraEdad =
    ctx.categoria !== null && (edad === null || !enRangoDeEdad(edad, ctx.categoria));
  const fueraGenero = ctx.categoria !== null && !encajaGenero(jugador.genero, ctx.categoria);
  if ((fueraEdad || fueraGenero) && !opciones.forzar) {
    return { tipo: 'aviso_categoria', edad, fueraEdad, fueraGenero };
  }
  return { tipo: 'ok', excepcionEdad: fueraEdad, excepcionGenero: fueraGenero };
}

/** Añade el jugador si pasa las validaciones; si no, devuelve el estado sin cambios. */
export function anadirJugador(
  estado: EstadoAsignacion,
  jugador: JugadorAsignable,
  ctx: ContextoAlta,
  opciones: { forzar?: boolean } = {},
): { estado: EstadoAsignacion; resultado: ResultadoAlta } {
  const resultado = validarAlta(estado, jugador, ctx, opciones);
  if (resultado.tipo !== 'ok') return { estado, resultado };
  const uid = jugador.persona_uid;
  const marcar = (lista: readonly string[], si: boolean) =>
    si ? [...lista.filter((u) => u !== uid), uid] : lista.filter((u) => u !== uid);
  return {
    resultado,
    estado: {
      ...estado,
      actuales: [...estado.actuales, uid],
      excepcionesEdad: marcar(estado.excepcionesEdad, resultado.excepcionEdad),
      excepcionesGenero: marcar(estado.excepcionesGenero, resultado.excepcionGenero),
    },
  };
}

export function quitarJugador(estado: EstadoAsignacion, personaUid: string): EstadoAsignacion {
  return {
    ...estado,
    actuales: estado.actuales.filter((u) => u !== personaUid),
    excepcionesEdad: estado.excepcionesEdad.filter((u) => u !== personaUid),
    excepcionesGenero: estado.excepcionesGenero.filter((u) => u !== personaUid),
  };
}

export function descartarCambios(estado: EstadoAsignacion): EstadoAsignacion {
  return {
    ...estado,
    actuales: [...estado.originales],
    excepcionesEdad: [],
    excepcionesGenero: [],
  };
}

export interface PlanAsignacion {
  /** Plantilla final, en el orden de la lista. */
  jugadores_uids: string[];
  anadidos: string[];
  quitados: string[];
  /** Añadidos fuera de rango de edad (se registran en la auditoría como `excepcion_edad`). */
  excepcionesEdad: string[];
  /** Añadidos de otro género que la categoría (en la auditoría, `excepcion_genero`). */
  excepcionesGenero: string[];
}

/** Lo que se va a guardar: «Vas a asignar X y quitar Y». */
export function planAsignacion(estado: EstadoAsignacion): PlanAsignacion {
  const anadidos = estado.actuales.filter((u) => !estado.originales.includes(u));
  return {
    jugadores_uids: [...estado.actuales],
    anadidos,
    quitados: estado.originales.filter((u) => !estado.actuales.includes(u)),
    excepcionesEdad: estado.excepcionesEdad.filter((u) => anadidos.includes(u)),
    excepcionesGenero: estado.excepcionesGenero.filter((u) => anadidos.includes(u)),
  };
}

export function hayCambiosPendientes(estado: EstadoAsignacion): boolean {
  const plan = planAsignacion(estado);
  return plan.anadidos.length > 0 || plan.quitados.length > 0;
}

// ---------------------------------------------------------------------------------------
// Conflictos al guardar (se evalúa dentro de la transacción con datos frescos)
// ---------------------------------------------------------------------------------------

export interface EquipoTemporada {
  uid: string;
  jugadores_uids: readonly string[];
  eliminado_en?: Date | null;
}

export type ConflictoAsignacion =
  /** El equipo cambió (o se borró) desde que se cargó la pantalla. */
  | { tipo: 'equipo_modificado' }
  /** Algún jugador añadido ya está en otro equipo de la misma temporada. */
  | { tipo: 'jugador_en_otro_equipo'; jugadores: string[] };

function mismoConjunto(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

/**
 * CU-06, flujo alternativo «conflicto»: otro coordinador cambió la plantilla o asignó en
 * paralelo a alguno de los jugadores a otro equipo de la temporada.
 */
export function detectarConflictoAsignacion(params: {
  estado: EstadoAsignacion;
  /** Equipo leído en la transacción (`null` si ya no existe). */
  equipoActual: (EquipoTemporada & { eliminado_en?: Date | null }) | null;
  /** Resto de equipos de la temporada, leídos en la transacción. */
  otrosEquipos: readonly EquipoTemporada[];
  /** `persona.equipo_uid` leído en la transacción (solo temporada activa). */
  equipoDePersona?: Readonly<Record<string, string | null | undefined>>;
}): ConflictoAsignacion | null {
  const { estado, equipoActual, otrosEquipos, equipoDePersona = {} } = params;
  if (!equipoActual || equipoActual.eliminado_en) return { tipo: 'equipo_modificado' };
  if (!mismoConjunto(equipoActual.jugadores_uids, estado.originales)) {
    return { tipo: 'equipo_modificado' };
  }
  const { anadidos } = planAsignacion(estado);
  const ocupados = anadidos.filter((uid) => {
    const enOtro = otrosEquipos.some(
      (e) => e.uid !== estado.equipoUid && !e.eliminado_en && e.jugadores_uids.includes(uid),
    );
    const marcado = equipoDePersona[uid];
    return enOtro || (marcado != null && marcado !== estado.equipoUid);
  });
  return ocupados.length > 0 ? { tipo: 'jugador_en_otro_equipo', jugadores: ocupados } : null;
}

// ---------------------------------------------------------------------------------------
// Lista «Disponibles»: filtros y agrupación por categoría
// ---------------------------------------------------------------------------------------

export interface FiltrosDisponibles {
  texto: string;
  categoriaUid: string | null;
  grupo: GrupoPosicion | null;
  edad: number | null;
  equipoAnteriorUid: string | null;
}

export const FILTROS_DISPONIBLES_VACIOS: Readonly<FiltrosDisponibles> = {
  texto: '',
  categoriaUid: null,
  grupo: null,
  edad: null,
  equipoAnteriorUid: null,
};

/** Jugadores libres en la temporada que no están ya en la plantilla (pendiente incluida). */
export function disponibles(
  jugadores: readonly JugadorAsignable[],
  estado: EstadoAsignacion,
): JugadorAsignable[] {
  return jugadores.filter(
    (j) =>
      !estado.actuales.includes(j.persona_uid) &&
      (j.equipo_temporada_uid === null || j.equipo_temporada_uid === estado.equipoUid),
  );
}

export function filtrarDisponibles(
  jugadores: readonly JugadorAsignable[],
  filtros: FiltrosDisponibles,
  ctx: {
    temporada: Pick<Temporada, 'fecha_inicio'>;
    categorias: readonly (Pick<Categoria, 'uid' | 'edad_min' | 'edad_max'> &
      Partial<Pick<Categoria, 'genero'>>)[];
  },
): JugadorAsignable[] {
  const categoria = filtros.categoriaUid
    ? (ctx.categorias.find((c) => c.uid === filtros.categoriaUid) ?? null)
    : null;
  return jugadores.filter((j) => {
    if (!coincideBusqueda(filtros.texto, j.nombre, j.numero_camiseta)) return false;
    const edad = edadDe(j, ctx.temporada);
    // La categoría elegida: su edad y, si consta, su género (BL-08).
    if (categoria && (edad === null || !enRangoDeEdad(edad, categoria))) return false;
    if (categoria && !encajaGenero(j.genero, categoria)) return false;
    if (filtros.edad !== null && edad !== filtros.edad) return false;
    if (filtros.grupo && (!j.posicion || GRUPO_POR_POSICION[j.posicion] !== filtros.grupo)) {
      return false;
    }
    if (filtros.equipoAnteriorUid && j.equipo_anterior_uid !== filtros.equipoAnteriorUid) {
      return false;
    }
    return true;
  });
}

export function ordenarPorNombre<T extends { nombre: string }>(lista: readonly T[]): T[] {
  return [...lista].sort((a, b) => compararTexto(a.nombre, b.nombre));
}

export interface GrupoDisponibles<C> {
  /** `null` = sin categoría (sin fecha de nacimiento o fuera de todas). */
  categoria: C | null;
  jugadores: JugadorAsignable[];
}

/**
 * Agrupa por la categoría que corresponde a la edad y, si consta, al género (BL-08); «sin
 * categoría» al final.
 */
export function agruparPorCategoria<
  C extends Pick<Categoria, 'uid' | 'edad_min' | 'edad_max' | 'orden'> &
    Partial<Pick<Categoria, 'genero'>>,
>(
  jugadores: readonly JugadorAsignable[],
  categorias: readonly C[],
  temporada: Pick<Temporada, 'fecha_inicio'>,
): GrupoDisponibles<C>[] {
  const ordenadas = [...categorias].sort((a, b) => a.orden - b.orden);
  const grupos = new Map<string, JugadorAsignable[]>();
  for (const j of jugadores) {
    const c = categoriaParaEdad(edadDe(j, temporada), ordenadas, j.genero);
    const key = c?.uid ?? '';
    grupos.set(key, [...(grupos.get(key) ?? []), j]);
  }
  const resultado: GrupoDisponibles<C>[] = ordenadas
    .filter((c) => grupos.has(c.uid))
    .map((c) => ({ categoria: c, jugadores: ordenarPorNombre(grupos.get(c.uid) ?? []) }));
  const sinCategoria = grupos.get('');
  if (sinCategoria) resultado.push({ categoria: null, jugadores: ordenarPorNombre(sinCategoria) });
  return resultado;
}
