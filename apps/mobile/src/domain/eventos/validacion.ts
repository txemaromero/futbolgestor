import type {
  Competicion,
  ConfiguracionPartido,
  Entrenamiento,
  Modalidad,
  Partido,
  Temporada,
} from '../../models';
import { PARTES_POR_DEFECTO } from '../../models';
import type { FieldErrors } from '../auth/validation';
import { duracionPartidoMin, inicioDelDia, sumarDias, type Intervalo } from '../intervalos';
import { MAX_OCURRENCIAS, ocurrencias, type DiaSemana, type Repeticion } from './repeticion';

/**
 * Formularios de entrenamientos y partidos (§8.3): validación, valores por defecto y detección
 * del «cambio de última hora» (Journey 2). Los límites coinciden con `firestore.rules`.
 */

export const LIMITES_EVENTO = {
  lugar: 200,
  titulo: 120,
  texto: 2000,
  rival: 100,
  motivo: 500,
  recursos: 20,
  /** Un entrenamiento dura como mucho 8 h. */
  duracionMaxMin: 8 * 60,
  /** La concentración es como mucho 6 h antes del partido. */
  concentracionMaxMin: 6 * 60,
  partes: { min: 1, max: 4 },
  minutosPorParte: { min: 1, max: 60 },
  jornada: { min: 0, max: 100 },
} as const;

/** Combina el día de `dia` con la hora y los minutos de `hora` (hora local). */
export function conHora(dia: Date, hora: Date): Date {
  return new Date(
    dia.getFullYear(),
    dia.getMonth(),
    dia.getDate(),
    hora.getHours(),
    hora.getMinutes(),
  );
}

/** Hora del día como `Date` de hoy (para los selectores de hora). */
export function hora(h: number, m = 0, base: Date = new Date()): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m);
}

export function dentroDeTemporada(
  fecha: Date,
  temporada: Pick<Temporada, 'fecha_inicio' | 'fecha_fin'> | null,
): boolean {
  if (!temporada) return true;
  const dia = inicioDelDia(fecha).getTime();
  return (
    dia >= inicioDelDia(temporada.fecha_inicio).getTime() &&
    dia <= inicioDelDia(temporada.fecha_fin).getTime()
  );
}

/** Entero de un campo de texto; `null` si está vacío y `NaN` si no es un entero. */
export function enteroDeTexto(texto: string): number | null {
  const t = texto.trim();
  if (!t) return null;
  return /^\d+$/.test(t) ? Number(t) : Number.NaN;
}

// ---------------------------------------------------------------------------------------
// Entrenamientos
// ---------------------------------------------------------------------------------------

export interface EntrenamientoInput {
  equipo_uid: string | null;
  dia: Date;
  hora_inicio: Date;
  hora_fin: Date;
  lugar: string;
  recurso_uids: string[];
  titulo: string;
  descripcion: string;
  objetivos: string;
  /** Repetición semanal (solo al crear). */
  repetir: boolean;
  dias_repeticion: DiaSemana[];
  repetir_hasta: Date | null;
}

export type EntrenamientoField = keyof EntrenamientoInput;

export function intervaloDeEntrenamiento(
  input: Pick<EntrenamientoInput, 'dia' | 'hora_inicio' | 'hora_fin'>,
): Intervalo {
  return { inicio: conHora(input.dia, input.hora_inicio), fin: conHora(input.dia, input.hora_fin) };
}

export function repeticionDe(input: EntrenamientoInput): Repeticion | null {
  return input.repetir && input.repetir_hasta
    ? { dias: input.dias_repeticion, hasta: input.repetir_hasta }
    : null;
}

export function validarEntrenamiento(
  input: EntrenamientoInput,
  temporada: Pick<Temporada, 'fecha_inicio' | 'fecha_fin'> | null,
): FieldErrors<EntrenamientoField> {
  const errors: FieldErrors<EntrenamientoField> = {};
  if (!input.equipo_uid) errors.equipo_uid = 'validation.required';
  if (!dentroDeTemporada(input.dia, temporada)) errors.dia = 'eventos.errores.fueraTemporada';
  const { inicio, fin } = intervaloDeEntrenamiento(input);
  const minutos = (fin.getTime() - inicio.getTime()) / 60_000;
  if (minutos <= 0) errors.hora_fin = 'eventos.errores.finAntesInicio';
  else if (minutos > LIMITES_EVENTO.duracionMaxMin) errors.hora_fin = 'eventos.errores.duracion';
  if (!input.lugar.trim()) errors.lugar = 'validation.required';
  else if (input.lugar.trim().length > LIMITES_EVENTO.lugar) errors.lugar = 'validation.tooLong';
  if (input.recurso_uids.length > LIMITES_EVENTO.recursos)
    errors.recurso_uids = 'validation.tooLong';
  if (input.titulo.trim().length > LIMITES_EVENTO.titulo) errors.titulo = 'validation.tooLong';
  if (input.descripcion.trim().length > LIMITES_EVENTO.texto) {
    errors.descripcion = 'validation.tooLong';
  }
  if (input.objetivos.trim().length > LIMITES_EVENTO.texto) errors.objetivos = 'validation.tooLong';
  if (input.repetir) {
    if (input.dias_repeticion.length === 0) {
      errors.dias_repeticion = 'eventos.errores.diasRepeticion';
    }
    if (!input.repetir_hasta) errors.repetir_hasta = 'validation.required';
    else if (inicioDelDia(input.repetir_hasta) < inicioDelDia(input.dia)) {
      errors.repetir_hasta = 'eventos.errores.hastaAntesInicio';
    } else if (!dentroDeTemporada(input.repetir_hasta, temporada)) {
      errors.repetir_hasta = 'eventos.errores.fueraTemporada';
    } else if (!errors.hora_fin && ocurrencias({ inicio, fin }, repeticionDe(input)).truncado) {
      errors.repetir_hasta = 'eventos.errores.demasiadasRepeticiones';
    }
  }
  return errors;
}

/** Valores del formulario para un entrenamiento nuevo: hoy (o el día elegido) de 18:00 a 19:30. */
export function entrenamientoNuevo(dia: Date, equipoUid: string | null): EntrenamientoInput {
  const base = inicioDelDia(dia);
  return {
    equipo_uid: equipoUid,
    dia: new Date(base.getFullYear(), base.getMonth(), base.getDate(), 12),
    hora_inicio: hora(18, 0, base),
    hora_fin: hora(19, 30, base),
    lugar: '',
    recurso_uids: [],
    titulo: '',
    descripcion: '',
    objetivos: '',
    repetir: false,
    dias_repeticion: [((base.getDay() + 6) % 7) as DiaSemana],
    repetir_hasta: null,
  };
}

export function entrenamientoAInput(e: Entrenamiento): EntrenamientoInput {
  const dia = e.fecha_inicio;
  return {
    equipo_uid: e.equipo_uid,
    dia: new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 12),
    hora_inicio: e.fecha_inicio,
    hora_fin: e.fecha_fin,
    lugar: e.lugar,
    recurso_uids: [...e.recurso_uids],
    titulo: e.titulo ?? '',
    descripcion: e.descripcion ?? '',
    objetivos: e.objetivos ?? '',
    repetir: false,
    dias_repeticion: [((dia.getDay() + 6) % 7) as DiaSemana],
    repetir_hasta: null,
  };
}

export { MAX_OCURRENCIAS };

// ---------------------------------------------------------------------------------------
// Partidos
// ---------------------------------------------------------------------------------------

export interface PartidoInput {
  equipo_uid: string | null;
  rival: string;
  condicion: Partido['condicion'];
  dia: Date;
  hora_inicio: Date;
  /** Hora de concentración (opcional). */
  hora_concentracion: Date | null;
  lugar: string;
  recurso_uids: string[];
  competicion: Competicion;
  jornada: string;
  partes: string;
  minutos_por_parte: string;
  sistema_juego_uid: string | null;
}

export type PartidoField = keyof PartidoInput;

export const COMPETICIONES: readonly Competicion[] = ['liga', 'copa', 'amistoso', 'torneo'];

/** Partes y minutos por defecto según la modalidad de la categoría (§8.3). */
export function configuracionPorDefecto(modalidad: Modalidad | null): ConfiguracionPartido {
  return { ...PARTES_POR_DEFECTO[modalidad ?? 'F11'] };
}

export function configuracionDe(input: Pick<PartidoInput, 'partes' | 'minutos_por_parte'>): {
  partes: number;
  minutos_por_parte: number;
} {
  return {
    partes: enteroDeTexto(input.partes) ?? Number.NaN,
    minutos_por_parte: enteroDeTexto(input.minutos_por_parte) ?? Number.NaN,
  };
}

export function intervaloDePartido(input: PartidoInput): Intervalo {
  const inicio = conHora(input.dia, input.hora_inicio);
  const config = configuracionDe(input);
  const valida = Number.isFinite(config.partes) && Number.isFinite(config.minutos_por_parte);
  const minutos = valida ? duracionPartidoMin(config) : duracionPartidoMin(PARTES_POR_DEFECTO.F11);
  return { inicio, fin: new Date(inicio.getTime() + minutos * 60_000) };
}

/** Concentración como fecha completa (mismo día que el partido). */
export function concentracionDe(input: PartidoInput): Date | null {
  return input.hora_concentracion ? conHora(input.dia, input.hora_concentracion) : null;
}

function enRango(n: number | null, r: { min: number; max: number }): boolean {
  return n !== null && Number.isInteger(n) && n >= r.min && n <= r.max;
}

export function validarPartido(
  input: PartidoInput,
  temporada: Pick<Temporada, 'fecha_inicio' | 'fecha_fin'> | null,
): FieldErrors<PartidoField> {
  const errors: FieldErrors<PartidoField> = {};
  if (!input.equipo_uid) errors.equipo_uid = 'validation.required';
  if (!input.rival.trim()) errors.rival = 'validation.required';
  else if (input.rival.trim().length > LIMITES_EVENTO.rival) errors.rival = 'validation.tooLong';
  if (!dentroDeTemporada(input.dia, temporada)) errors.dia = 'eventos.errores.fueraTemporada';
  if (!input.lugar.trim()) errors.lugar = 'validation.required';
  else if (input.lugar.trim().length > LIMITES_EVENTO.lugar) errors.lugar = 'validation.tooLong';
  if (input.recurso_uids.length > LIMITES_EVENTO.recursos)
    errors.recurso_uids = 'validation.tooLong';
  const jornada = enteroDeTexto(input.jornada);
  if (jornada !== null && !enRango(jornada, LIMITES_EVENTO.jornada)) {
    errors.jornada = 'eventos.errores.jornada';
  }
  if (!enRango(enteroDeTexto(input.partes), LIMITES_EVENTO.partes)) {
    errors.partes = 'eventos.errores.partes';
  }
  if (!enRango(enteroDeTexto(input.minutos_por_parte), LIMITES_EVENTO.minutosPorParte)) {
    errors.minutos_por_parte = 'eventos.errores.minutosPorParte';
  }
  const concentracion = concentracionDe(input);
  if (concentracion) {
    const antes =
      (conHora(input.dia, input.hora_inicio).getTime() - concentracion.getTime()) / 60_000;
    if (antes < 0) errors.hora_concentracion = 'eventos.errores.concentracionDespues';
    else if (antes > LIMITES_EVENTO.concentracionMaxMin) {
      errors.hora_concentracion = 'eventos.errores.concentracionLejos';
    }
  }
  return errors;
}

export function partidoNuevo(
  dia: Date,
  equipoUid: string | null,
  modalidad: Modalidad | null,
): PartidoInput {
  const base = inicioDelDia(dia);
  const config = configuracionPorDefecto(modalidad);
  return {
    equipo_uid: equipoUid,
    rival: '',
    condicion: 'local',
    dia: new Date(base.getFullYear(), base.getMonth(), base.getDate(), 12),
    hora_inicio: hora(10, 0, base),
    hora_concentracion: null,
    lugar: '',
    recurso_uids: [],
    competicion: 'liga',
    jornada: '',
    partes: String(config.partes),
    minutos_por_parte: String(config.minutos_por_parte),
    sistema_juego_uid: null,
  };
}

export function partidoAInput(p: Partido): PartidoInput {
  const dia = p.fecha_inicio;
  return {
    equipo_uid: p.equipo_uid,
    rival: p.rival,
    condicion: p.condicion,
    dia: new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 12),
    hora_inicio: p.fecha_inicio,
    hora_concentracion: p.hora_concentracion ?? null,
    lugar: p.lugar,
    recurso_uids: [...p.recurso_uids],
    competicion: p.competicion,
    jornada: p.jornada === undefined || p.jornada === null ? '' : String(p.jornada),
    partes: String(p.configuracion.partes),
    minutos_por_parte: String(p.configuracion.minutos_por_parte),
    sistema_juego_uid: p.sistema_juego_uid ?? null,
  };
}

// ---------------------------------------------------------------------------------------
// Cambio de última hora y cancelación (Journey 2)
// ---------------------------------------------------------------------------------------

export interface DatosClaveEvento {
  fecha_inicio: Date;
  fecha_fin?: Date | null;
  hora_concentracion?: Date | null;
  lugar: string;
}

const ms = (d: Date | null | undefined) => (d ? d.getTime() : null);

/** Cambia la fecha, la hora (inicio, fin o concentración) o el lugar. */
export function cambiaFechaHoraOLugar(antes: DatosClaveEvento, despues: DatosClaveEvento): boolean {
  return (
    ms(antes.fecha_inicio) !== ms(despues.fecha_inicio) ||
    ms(antes.fecha_fin) !== ms(despues.fecha_fin) ||
    ms(antes.hora_concentracion) !== ms(despues.hora_concentracion) ||
    antes.lugar.trim() !== despues.lugar.trim()
  );
}

/**
 * Es un cambio de última hora si cambia la fecha, la hora o el lugar de un evento con la
 * convocatoria publicada (§8.3): se marca `cambio_importante_en` y se avisa con prioridad alta.
 */
export function esCambioImportante(
  antes: DatosClaveEvento,
  despues: DatosClaveEvento,
  convocatoriaPublicada: boolean,
): boolean {
  return convocatoriaPublicada && cambiaFechaHoraOLugar(antes, despues);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Fecha neutra para la auditoría (no depende del idioma): «2026-03-12 18:00». */
export function fechaAuditoria(fecha: Date): string {
  return `${fecha.getFullYear()}-${pad(fecha.getMonth() + 1)}-${pad(fecha.getDate())} ${pad(
    fecha.getHours(),
  )}:${pad(fecha.getMinutes())}`;
}

/** «Infantil A · 2026-03-12 18:00 → 2026-03-13 19:00 · Campo 1 → Campo 2». */
export function resumenCambio(
  titulo: string,
  antes: DatosClaveEvento,
  despues: DatosClaveEvento,
): string {
  const partes = [titulo];
  if (ms(antes.fecha_inicio) !== ms(despues.fecha_inicio)) {
    partes.push(`${fechaAuditoria(antes.fecha_inicio)} → ${fechaAuditoria(despues.fecha_inicio)}`);
  }
  if (ms(antes.fecha_fin) !== ms(despues.fecha_fin) && antes.fecha_fin && despues.fecha_fin) {
    partes.push(`fin ${fechaAuditoria(antes.fecha_fin)} → ${fechaAuditoria(despues.fecha_fin)}`);
  }
  if (ms(antes.hora_concentracion) !== ms(despues.hora_concentracion)) {
    const f = (d: Date | null | undefined) => (d ? fechaAuditoria(d) : '—');
    partes.push(`conc. ${f(antes.hora_concentracion)} → ${f(despues.hora_concentracion)}`);
  }
  if (antes.lugar.trim() !== despues.lugar.trim()) {
    partes.push(`${antes.lugar.trim()} → ${despues.lugar.trim()}`);
  }
  return partes.join(' · ');
}

export function validarMotivoCancelacion(
  motivo: string,
): 'validation.required' | 'validation.tooLong' | null {
  const m = motivo.trim();
  if (!m) return 'validation.required';
  if (m.length > LIMITES_EVENTO.motivo) return 'validation.tooLong';
  return null;
}

/** Último día para repetir por defecto: 4 semanas después (sin pasar del fin de temporada). */
export function hastaPorDefecto(dia: Date, temporada: Pick<Temporada, 'fecha_fin'> | null): Date {
  const propuesto = sumarDias(inicioDelDia(dia), 27);
  const fin = temporada ? inicioDelDia(temporada.fecha_fin) : null;
  const elegido = fin && fin < propuesto ? fin : propuesto;
  return new Date(elegido.getFullYear(), elegido.getMonth(), elegido.getDate(), 12);
}
