import type { Division, Equipo, EstadoAsistencia, Persona, Salud, Solicitud } from '../../models';
import { tasaAsistencia } from '../stats/asistencia';

/**
 * KPIs del dashboard del coordinador (§8.2): equipos activos, divisiones en curso, jugadores
 * activos, % de asistencia de los últimos 30 días, lesiones activas y solicitudes pendientes.
 */
export interface KpisClub {
  equiposActivos: number;
  divisionesEnCurso: number;
  jugadoresActivos: number;
  /** 0..1, o `null` si no hay asistencia registrada en la ventana. */
  asistencia30d: number | null;
  lesionesActivas: number;
  solicitudesPendientes: number;
}

export interface KpisInput {
  /** Equipos de la temporada activa. */
  equipos: readonly Pick<Equipo, 'es_activo' | 'eliminado_en'>[];
  /** Divisiones de la temporada activa. */
  divisiones: readonly Pick<Division, 'es_activa' | 'eliminado_en'>[];
  personas: readonly Pick<Persona, 'roles' | 'estado' | 'bloqueado' | 'eliminado_en'>[];
  /** Registros de asistencia de los eventos de la ventana. */
  asistencias: readonly { estado: EstadoAsistencia }[];
  salud: readonly Pick<Salud, 'tipo' | 'estado' | 'eliminado_en'>[];
  solicitudes: readonly Pick<Solicitud, 'estado'>[];
}

export function calcularKpis(input: KpisInput): KpisClub {
  return {
    equiposActivos: input.equipos.filter((e) => e.es_activo && !e.eliminado_en).length,
    divisionesEnCurso: input.divisiones.filter((d) => d.es_activa && !d.eliminado_en).length,
    jugadoresActivos: input.personas.filter(
      (p) =>
        !p.eliminado_en && !p.bloqueado && p.estado === 'activo' && p.roles.includes('jugador'),
    ).length,
    asistencia30d: tasaAsistencia(input.asistencias),
    lesionesActivas: input.salud.filter(
      (s) => !s.eliminado_en && s.tipo === 'lesion' && s.estado !== 'alta',
    ).length,
    solicitudesPendientes: input.solicitudes.filter((s) => s.estado === 'pendiente').length,
  };
}

/** Porcentaje entero para mostrar («87 %»), o `null`. */
export function porcentaje(valor: number | null): number | null {
  return valor === null ? null : Math.round(valor * 100);
}
