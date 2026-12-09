import type { EstadoSalud, GravedadSalud, Salud, SeguimientoSalud, TipoSalud } from '../../models';
import type { FieldErrors } from '../auth/validation';
import { inicioDelDia } from '../intervalos';
import { erroresZona, zonaAInput, ZONA_VACIA } from './zonas';

/**
 * Salud (§8.6, RU-04): incidencias (lesiones, enfermedades y molestias), reporte privado del
 * jugador o su familia, seguimiento con % de progreso, alta prevista y alta.
 */

export const TIPOS_SALUD: readonly TipoSalud[] = ['lesion', 'enfermedad', 'molestia'];
export const GRAVEDADES: readonly GravedadSalud[] = ['leve', 'moderada', 'grave'];
export const ESTADOS_SALUD: readonly EstadoSalud[] = ['activa', 'en_recuperacion', 'alta'];

export const LIMITES_SALUD = { zona: 80, descripcion: 2000, nota: 2000 } as const;

// ---------------------------------------------------------------------------------------
// Reporte del jugador o familiar (privado)
// ---------------------------------------------------------------------------------------

export interface ReporteInput {
  tipo: TipoSalud;
  /** Código de la zona (BL-15), `OTRA_ZONA` o vacío. */
  zona: string;
  /** La zona escrita si se eligió «Otra zona». */
  zona_otra: string;
  gravedad: GravedadSalud;
  descripcion: string;
}

export type ReporteField = keyof ReporteInput;

export const REPORTE_VACIO: ReporteInput = {
  tipo: 'molestia',
  zona: ZONA_VACIA.zona,
  zona_otra: ZONA_VACIA.otra,
  gravedad: 'leve',
  descripcion: '',
};

export function validarReporte(input: ReporteInput): FieldErrors<ReporteField> {
  const errors: FieldErrors<ReporteField> = {};
  // La zona es obligatoria salvo en una enfermedad.
  const zona = erroresZona(
    { zona: input.zona, otra: input.zona_otra },
    input.tipo !== 'enfermedad',
  );
  if (zona.zona) errors.zona = zona.zona;
  if (zona.otra) errors.zona_otra = zona.otra;
  if (input.descripcion.trim().length > LIMITES_SALUD.descripcion) {
    errors.descripcion = 'validation.tooLong';
  }
  return errors;
}

// ---------------------------------------------------------------------------------------
// Incidencia del staff
// ---------------------------------------------------------------------------------------

export interface SaludInput extends ReporteInput {
  jugador_uid: string | null;
  fecha_inicio: Date;
  fecha_alta_prevista: Date | null;
  estado: EstadoSalud;
}

export type SaludField = keyof SaludInput;

export function saludNueva(jugadorUid: string | null, hoy: Date): SaludInput {
  return {
    ...REPORTE_VACIO,
    jugador_uid: jugadorUid,
    fecha_inicio: hoy,
    fecha_alta_prevista: null,
    estado: 'activa',
  };
}

function zonaInputDe(valor: string | undefined): Pick<ReporteInput, 'zona' | 'zona_otra'> {
  const z = zonaAInput(valor);
  return { zona: z.zona, zona_otra: z.otra };
}

export function saludAInput(s: Salud): SaludInput {
  return {
    jugador_uid: s.jugador_uid,
    tipo: s.tipo,
    ...zonaInputDe(s.zona),
    gravedad: s.gravedad,
    descripcion: s.descripcion ?? '',
    fecha_inicio: s.fecha_inicio,
    fecha_alta_prevista: s.fecha_alta_prevista ?? null,
    estado: s.estado,
  };
}

export function validarSalud(input: SaludInput, hoy: Date): FieldErrors<SaludField> {
  const errors: FieldErrors<SaludField> = validarReporte(input);
  if (!input.jugador_uid) errors.jugador_uid = 'validation.required';
  if (inicioDelDia(input.fecha_inicio).getTime() > inicioDelDia(hoy).getTime()) {
    errors.fecha_inicio = 'salud.errores.inicioFuturo';
  }
  if (
    input.fecha_alta_prevista &&
    inicioDelDia(input.fecha_alta_prevista).getTime() < inicioDelDia(input.fecha_inicio).getTime()
  ) {
    errors.fecha_alta_prevista = 'salud.errores.altaAntesInicio';
  }
  return errors;
}

// ---------------------------------------------------------------------------------------
// Seguimiento y progreso
// ---------------------------------------------------------------------------------------

export interface SeguimientoInput {
  nota: string;
  progreso_pct: number;
}

export function validarSeguimiento(input: SeguimientoInput): FieldErrors<keyof SeguimientoInput> {
  const errors: FieldErrors<keyof SeguimientoInput> = {};
  if (!input.nota.trim()) errors.nota = 'validation.required';
  else if (input.nota.trim().length > LIMITES_SALUD.nota) errors.nota = 'validation.tooLong';
  if (!Number.isInteger(input.progreso_pct) || input.progreso_pct < 0 || input.progreso_pct > 100) {
    errors.progreso_pct = 'salud.errores.progreso';
  }
  return errors;
}

/** Puntos de la gráfica de progreso, por fecha. */
export function serieProgreso(
  seguimientos: readonly Pick<SeguimientoSalud, 'fecha' | 'progreso_pct'>[],
): { fecha: Date; progreso: number }[] {
  return [...seguimientos]
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime())
    .map((s) => ({ fecha: s.fecha, progreso: s.progreso_pct }));
}

/** Progreso actual: el del último seguimiento (100 % tras el alta; 0 % sin seguimientos). */
export function progresoActual(
  salud: Pick<Salud, 'estado'>,
  seguimientos: readonly Pick<SeguimientoSalud, 'fecha' | 'progreso_pct'>[],
): number {
  if (salud.estado === 'alta') return 100;
  return serieProgreso(seguimientos).at(-1)?.progreso ?? 0;
}

/** Días desde el inicio hasta el alta (o hasta hoy si sigue abierta). */
export function diasDeBaja(salud: Pick<Salud, 'fecha_inicio' | 'fecha_alta'>, hoy: Date): number {
  const fin = salud.fecha_alta ?? hoy;
  return Math.max(
    0,
    Math.round(
      (inicioDelDia(fin).getTime() - inicioDelDia(salud.fecha_inicio).getTime()) / 86_400_000,
    ),
  );
}

// ---------------------------------------------------------------------------------------
// Listas y estado del jugador
// ---------------------------------------------------------------------------------------

const ORDEN_ESTADO: Record<EstadoSalud, number> = { activa: 0, en_recuperacion: 1, alta: 2 };

/** Primero las sin revisar, luego activas, en recuperación y altas; las recientes primero. */
export function ordenarIncidencias<
  T extends Pick<Salud, 'revisada' | 'estado' | 'fecha_inicio' | 'eliminado_en'>,
>(lista: readonly T[]): T[] {
  return lista
    .filter((s) => !s.eliminado_en)
    .sort(
      (a, b) =>
        Number(a.revisada) - Number(b.revisada) ||
        ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] ||
        b.fecha_inicio.getTime() - a.fecha_inicio.getTime(),
    );
}

export type EstadoJugadorSalud = 'lesion' | 'enfermedad' | 'molestia' | 'recuperacion' | 'ok';

/** Estado de salud de un jugador para la ficha del equipo (lo más grave abierto). */
export function estadoSaludJugador(
  incidencias: readonly Pick<Salud, 'jugador_uid' | 'tipo' | 'estado' | 'eliminado_en'>[],
  jugadorUid: string,
): EstadoJugadorSalud {
  const abiertas = incidencias.filter(
    (s) => s.jugador_uid === jugadorUid && !s.eliminado_en && s.estado !== 'alta',
  );
  const activas = abiertas.filter((s) => s.estado === 'activa');
  if (activas.some((s) => s.tipo === 'lesion')) return 'lesion';
  if (activas.some((s) => s.tipo === 'enfermedad')) return 'enfermedad';
  if (activas.some((s) => s.tipo === 'molestia')) return 'molestia';
  if (abiertas.length > 0) return 'recuperacion';
  return 'ok';
}

/** Cambios al dar el alta: estado `alta` y fecha de hoy. */
export function cambiosAlta(hoy: Date): Pick<Salud, 'estado' | 'fecha_alta'> {
  return { estado: 'alta', fecha_alta: hoy };
}
