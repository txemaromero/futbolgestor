import type { ConfiguracionPartido, Entrenamiento, Partido } from '../models';

/**
 * Intervalos de tiempo de los eventos (§9.4). Los solapamientos usan intervalos semiabiertos
 * `[inicio, fin)`: un evento que empieza justo cuando termina otro no se solapa con él.
 */
export interface Intervalo {
  inicio: Date;
  fin: Date;
}

const MINUTO_MS = 60_000;

export function solapan(a: Intervalo, b: Intervalo): boolean {
  return a.inicio.getTime() < b.fin.getTime() && b.inicio.getTime() < a.fin.getTime();
}

/** Un partido sin hora de fin dura `partes × minutos_por_parte + 30` minutos (§9.4). */
export function duracionPartidoMin(configuracion: ConfiguracionPartido): number {
  return configuracion.partes * configuracion.minutos_por_parte + 30;
}

export function intervaloEntrenamiento(
  e: Pick<Entrenamiento, 'fecha_inicio' | 'fecha_fin'>,
): Intervalo {
  return { inicio: e.fecha_inicio, fin: e.fecha_fin };
}

export function intervaloPartido(p: Pick<Partido, 'fecha_inicio' | 'configuracion'>): Intervalo {
  return {
    inicio: p.fecha_inicio,
    fin: new Date(p.fecha_inicio.getTime() + duracionPartidoMin(p.configuracion) * MINUTO_MS),
  };
}

/** Inicio del día (00:00 local). */
export function inicioDelDia(fecha: Date): Date {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
}

/** Suma días respetando el calendario local (cambios de hora incluidos). */
export function sumarDias(fecha: Date, dias: number): Date {
  return new Date(
    fecha.getFullYear(),
    fecha.getMonth(),
    fecha.getDate() + dias,
    fecha.getHours(),
    fecha.getMinutes(),
    fecha.getSeconds(),
    fecha.getMilliseconds(),
  );
}

/** Lunes de la semana de `fecha`, a las 00:00 local. */
export function inicioDeSemana(fecha: Date): Date {
  const dia = inicioDelDia(fecha);
  const desdeLunes = (dia.getDay() + 6) % 7;
  return sumarDias(dia, -desdeLunes);
}
