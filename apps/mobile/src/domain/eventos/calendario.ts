import type { Equipo, EventoTipo, Rol, Temporada } from '../../models';
import { inicioDeSemana, inicioDelDia, solapan, sumarDias, type Intervalo } from '../intervalos';
import { estaCancelado, esPasado, type EventoCalendario } from './evento';

/**
 * Calendario unificado (§8.3): claves de día, rangos de consulta, marcas por día, filtros e
 * historial de las 2 temporadas anteriores (RF-013).
 */

const dos = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' del día local (formato de `react-native-calendars`). */
export function claveDia(fecha: Date): string {
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

/** Inverso de `claveDia`: 00:00 local. `null` si el texto no es una fecha válida. */
export function desdeClaveDia(clave: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clave);
  if (!m) return null;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const fecha = new Date(anio, mes - 1, dia);
  return fecha.getFullYear() === anio && fecha.getMonth() === mes - 1 && fecha.getDate() === dia
    ? fecha
    : null;
}

export type ModoCalendario = 'semana' | 'mes';

/**
 * Rango que se consulta para pintar la vista: la semana (lunes–domingo) o las semanas
 * completas que cubren el mes. `[desde, hasta)`.
 */
export function rangoVista(modo: ModoCalendario, referencia: Date): Intervalo {
  if (modo === 'semana') {
    const lunes = inicioDeSemana(referencia);
    return { inicio: lunes, fin: sumarDias(lunes, 7) };
  }
  const primero = new Date(referencia.getFullYear(), referencia.getMonth(), 1);
  const siguiente = new Date(referencia.getFullYear(), referencia.getMonth() + 1, 1);
  const finSemana = inicioDeSemana(sumarDias(siguiente, -1));
  return { inicio: inicioDeSemana(primero), fin: sumarDias(finSemana, 7) };
}

/** Eventos que ocupan un día (incluye los que empiezan antes y terminan ese día). */
export function eventosDelDia(eventos: readonly EventoCalendario[], dia: Date): EventoCalendario[] {
  const inicio = inicioDelDia(dia);
  const franja = { inicio, fin: sumarDias(inicio, 1) };
  return eventos.filter((e) => solapan(e, franja));
}

export interface MarcaDia {
  entrenamientos: number;
  partidos: number;
  /** Todos los eventos del día están cancelados. */
  soloCancelados: boolean;
}

/** Marcas por día para el calendario (un punto por tipo de evento). */
export function marcasPorDia(eventos: readonly EventoCalendario[]): Record<string, MarcaDia> {
  const marcas: Record<string, MarcaDia> = {};
  for (const e of eventos) {
    const clave = claveDia(e.inicio);
    const marca = marcas[clave] ?? { entrenamientos: 0, partidos: 0, soloCancelados: true };
    if (e.tipo === 'partido') marca.partidos += 1;
    else marca.entrenamientos += 1;
    marca.soloCancelados = marca.soloCancelados && estaCancelado(e);
    marcas[clave] = marca;
  }
  return marcas;
}

// ---------------------------------------------------------------------------------------
// Filtros
// ---------------------------------------------------------------------------------------

export interface FiltrosEventos {
  equipo_uid: string | null;
  categoria_uid: string | null;
  tipo: EventoTipo | null;
}

export const FILTROS_VACIOS: Readonly<FiltrosEventos> = {
  equipo_uid: null,
  categoria_uid: null,
  tipo: null,
};

export function filtrarEventos(
  eventos: readonly EventoCalendario[],
  filtros: FiltrosEventos,
  equipos: readonly Pick<Equipo, 'uid' | 'categoria_uid'>[],
): EventoCalendario[] {
  const categoriaDe = new Map(equipos.map((e) => [e.uid, e.categoria_uid]));
  return eventos.filter(
    (e) =>
      (!filtros.equipo_uid || e.equipo_uid === filtros.equipo_uid) &&
      (!filtros.categoria_uid || categoriaDe.get(e.equipo_uid) === filtros.categoria_uid) &&
      (!filtros.tipo || e.tipo === filtros.tipo),
  );
}

/** Lista de entrenamientos o partidos del equipo, con el toggle «Ocultar pasados» (§8.3). */
export function listaDeEquipo(
  eventos: readonly EventoCalendario[],
  params: { equipoUid: string; tipo: EventoTipo; ocultarPasados: boolean; ahora: Date },
): EventoCalendario[] {
  return eventos.filter(
    (e) =>
      e.equipo_uid === params.equipoUid &&
      e.tipo === params.tipo &&
      (!params.ocultarPasados || !esPasado(e, params.ahora)),
  );
}

/** Próximos eventos (no cancelados ni terminados), los `max` primeros. */
export function proximosEventos(
  eventos: readonly EventoCalendario[],
  ahora: Date,
  max: number,
): EventoCalendario[] {
  return eventos.filter((e) => !estaCancelado(e) && !esPasado(e, ahora)).slice(0, max);
}

/** Cambio de última hora reciente: se destaca durante 48 h (§8.3, Journey 2). */
export const HORAS_CAMBIO_RECIENTE = 48;

export function cambioReciente(
  evento: Pick<EventoCalendario, 'cambio_importante_en'>,
  ahora: Date,
): boolean {
  const en = evento.cambio_importante_en;
  if (!en) return false;
  return ahora.getTime() - en.getTime() < HORAS_CAMBIO_RECIENTE * 3_600_000;
}

// ---------------------------------------------------------------------------------------
// Historial (RF-013)
// ---------------------------------------------------------------------------------------

/** Temporadas anteriores consultables además de la activa. */
export const TEMPORADAS_HISTORIAL = 2;

/**
 * Temporadas del historial: la activa y las 2 anteriores (por fecha de inicio), de la más
 * reciente a la más antigua. Sin activa, las 3 más recientes.
 */
export function temporadasHistorial(temporadas: readonly Temporada[]): Temporada[] {
  const ordenadas = [...temporadas]
    .filter((t) => !t.eliminado_en)
    .sort((a, b) => b.fecha_inicio.getTime() - a.fecha_inicio.getTime());
  const activa = ordenadas.findIndex((t) => t.es_activa);
  const desde = activa === -1 ? 0 : activa;
  return ordenadas.slice(desde, desde + TEMPORADAS_HISTORIAL + 1);
}

export interface FiltrosHistorial {
  temporada_uid: string | null;
  equipo_uid: string | null;
  tipo: EventoTipo | null;
  desde: Date | null;
  hasta: Date | null;
}

/**
 * Rango de fechas efectivo del historial: lo pedido, recortado a las temporadas consultables
 * y al momento actual (solo eventos pasados). `null` si el rango queda vacío.
 */
export function rangoHistorial(
  temporadas: readonly Pick<Temporada, 'uid' | 'fecha_inicio' | 'fecha_fin'>[],
  filtros: Pick<FiltrosHistorial, 'temporada_uid' | 'desde' | 'hasta'>,
  ahora: Date,
): Intervalo | null {
  const elegidas = filtros.temporada_uid
    ? temporadas.filter((t) => t.uid === filtros.temporada_uid)
    : temporadas;
  if (elegidas.length === 0) return null;
  const minimo = Math.min(...elegidas.map((t) => t.fecha_inicio.getTime()));
  const maximo = Math.max(...elegidas.map((t) => sumarDias(t.fecha_fin, 1).getTime()));
  const desde = Math.max(minimo, filtros.desde ? inicioDelDia(filtros.desde).getTime() : minimo);
  const hasta = Math.min(
    maximo,
    ahora.getTime(),
    filtros.hasta ? sumarDias(inicioDelDia(filtros.hasta), 1).getTime() : Infinity,
  );
  return hasta > desde ? { inicio: new Date(desde), fin: new Date(hasta) } : null;
}

/** Eventos pasados del historial, los más recientes primero. */
export function filtrarHistorial(
  eventos: readonly EventoCalendario[],
  filtros: Pick<FiltrosHistorial, 'temporada_uid' | 'equipo_uid' | 'tipo'>,
  ahora: Date,
): EventoCalendario[] {
  return eventos
    .filter(
      (e) =>
        esPasado(e, ahora) &&
        (!filtros.temporada_uid || e.temporada_uid === filtros.temporada_uid) &&
        (!filtros.equipo_uid || e.equipo_uid === filtros.equipo_uid) &&
        (!filtros.tipo || e.tipo === filtros.tipo),
    )
    .sort((a, b) => b.inicio.getTime() - a.inicio.getTime());
}

/**
 * Equipos del rol activo en las temporadas del historial (ADR-0036): donde la persona figura
 * con ese rol (staff o jugador) o, como familiar, donde juega alguno de sus tutelados.
 */
export function equiposDePersona(
  equipos: readonly Pick<
    Equipo,
    'uid' | 'entrenador_principal_uid' | 'entrenadores_uids' | 'ayudantes_uids' | 'jugadores_uids'
  >[],
  rol: Rol,
  personaUid: string,
  tutelados: readonly string[] = [],
): string[] {
  const figura = (e: (typeof equipos)[number]): boolean => {
    switch (rol) {
      case 'entrenador':
        return (
          e.entrenador_principal_uid === personaUid || e.entrenadores_uids.includes(personaUid)
        );
      case 'ayudante':
        return e.ayudantes_uids.includes(personaUid);
      case 'jugador':
        return e.jugadores_uids.includes(personaUid);
      case 'familiar':
        return tutelados.some((t) => e.jugadores_uids.includes(t));
      case 'coordinador':
        return true;
    }
  };
  return equipos.filter(figura).map((e) => e.uid);
}
