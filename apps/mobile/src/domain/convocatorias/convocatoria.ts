import {
  JUGADORES_POR_MODALIDAD,
  type Asistencia,
  type Convocatoria,
  type EstadoConvocatoria,
  type EstadoRespuesta,
  type EventoTipo,
  type Modalidad,
  type MotivoAusencia,
  type RespuestaConvocatoria,
  type Salud,
  type Sancion,
} from '../../models';
import type { FieldErrors } from '../auth/validation';
import { lesionadosActivos } from '../eventos/conflictos';
import type { EventoCalendario } from '../eventos/evento';

/**
 * Convocatorias (§8.4, CU-02 y CU-03): una por evento, con jugadores del equipo y de otros
 * equipos, mensaje y cierre de respuestas. Publicar crea las respuestas en `pendiente`; el
 * jugador o su familiar confirman o rechazan hasta el cierre.
 */

/** ID determinista: una convocatoria por evento (`{tipo}_{eventoUid}`). */
export function convocatoriaId(tipo: EventoTipo, eventoUid: string): string {
  return `${tipo}_${eventoUid}`;
}

/** Límites que validan también las reglas. */
export const LIMITES_CONVOCATORIA = {
  jugadores: 60,
  externos: 20,
  mensaje: 1000,
  comentario: 500,
} as const;

/** Motivos que ofrece «No puedo» (§8.4). */
export const MOTIVOS_RECHAZO: readonly MotivoAusencia[] = [
  'lesion',
  'enfermedad',
  'permiso',
  'estudios',
  'otro',
];

/** Cierre por defecto: el inicio del evento menos `horas_cierre_convocatoria`. */
export function cierrePorDefecto(fechaEvento: Date, horasCierre: number): Date {
  return new Date(fechaEvento.getTime() - Math.max(0, horasCierre) * 3_600_000);
}

/** Publicada y antes del cierre (lo mismo que comprueban las reglas). */
export function admiteRespuestas(
  conv: Pick<Convocatoria, 'estado' | 'cierre_respuestas_en'>,
  ahora: Date,
): boolean {
  return (
    conv.estado === 'publicada' &&
    (!conv.cierre_respuestas_en || ahora.getTime() < conv.cierre_respuestas_en.getTime())
  );
}

/** Estado que se muestra: una publicada cuyo cierre ya pasó se ve como cerrada (§8.4). */
export function estadoVisible(
  conv: Pick<Convocatoria, 'estado' | 'cierre_respuestas_en'>,
  ahora: Date,
): EstadoConvocatoria {
  if (conv.estado === 'publicada' && !admiteRespuestas(conv, ahora)) return 'cerrada';
  return conv.estado;
}

/** Todos los convocados (del equipo y de otros equipos), sin repetir. */
export function convocadosDe(
  conv: Pick<Convocatoria, 'jugadores_uids' | 'jugadores_externos_uids'>,
): string[] {
  return [...new Set([...conv.jugadores_uids, ...conv.jugadores_externos_uids])];
}

/** Título que se guarda: el rival del partido o el título del entrenamiento (o el equipo). */
export function tituloConvocatoria(
  evento: Pick<EventoCalendario, 'tipo' | 'titulo'>,
  nombreEquipo: string,
): string {
  return (evento.titulo || nombreEquipo).slice(0, 120);
}

// ---------------------------------------------------------------------------------------
// Formulario (CU-02)
// ---------------------------------------------------------------------------------------

export interface ConvocatoriaInput {
  jugadores_uids: string[];
  jugadores_externos_uids: string[];
  mensaje: string;
  cierre_respuestas_en: Date | null;
}

export type ConvocatoriaField = keyof ConvocatoriaInput;

export function validarConvocatoria(
  input: ConvocatoriaInput,
  params: { fechaEvento: Date; ahora: Date; publicar: boolean },
): FieldErrors<ConvocatoriaField> {
  const errors: FieldErrors<ConvocatoriaField> = {};
  if (input.jugadores_uids.length + input.jugadores_externos_uids.length === 0) {
    errors.jugadores_uids = 'convocatorias.errores.sinJugadores';
  } else if (input.jugadores_uids.length > LIMITES_CONVOCATORIA.jugadores) {
    errors.jugadores_uids = 'validation.tooLong';
  }
  if (input.jugadores_externos_uids.length > LIMITES_CONVOCATORIA.externos) {
    errors.jugadores_externos_uids = 'validation.tooLong';
  }
  if (input.mensaje.trim().length > LIMITES_CONVOCATORIA.mensaje) {
    errors.mensaje = 'validation.tooLong';
  }
  const cierre = input.cierre_respuestas_en;
  if (cierre) {
    if (cierre.getTime() > params.fechaEvento.getTime()) {
      errors.cierre_respuestas_en = 'convocatorias.errores.cierreDespues';
    } else if (params.publicar && cierre.getTime() <= params.ahora.getTime()) {
      errors.cierre_respuestas_en = 'convocatorias.errores.cierrePasado';
    }
  }
  return errors;
}

/**
 * Aviso al publicar (§8.4): menos convocados que jugadores en campo en la modalidad (11 en
 * F11). Devuelve los necesarios o `null` si hay suficientes.
 */
export function pocosJugadores(numConvocados: number, modalidad: Modalidad | null): number | null {
  if (!modalidad) return null;
  const necesarios = JUGADORES_POR_MODALIDAD[modalidad];
  return numConvocados < necesarios ? necesarios : null;
}

export function cambiosConvocados(
  antes: readonly string[],
  despues: readonly string[],
): { anadidos: string[]; quitados: string[] } {
  return {
    anadidos: despues.filter((u) => !antes.includes(u)),
    quitados: antes.filter((u) => !despues.includes(u)),
  };
}

// ---------------------------------------------------------------------------------------
// Respuestas (CU-03) y panel del entrenador
// ---------------------------------------------------------------------------------------

export type RespuestaResumen = Pick<
  RespuestaConvocatoria,
  'uid' | 'estado' | 'motivo' | 'comentario'
>;

export interface ResumenRespuestas {
  confirmados: string[];
  rechazados: { uid: string; motivo?: MotivoAusencia; comentario?: string }[];
  pendientes: string[];
  total: number;
  respondidos: number;
  /** Respondidos / convocados, de 0 a 1 (`null` sin convocados). */
  porcentaje: number | null;
}

/** Resumen en tiempo real (§8.4). Las respuestas de quien ya no está convocado no cuentan. */
export function resumenRespuestas(
  convocados: readonly string[],
  respuestas: readonly RespuestaResumen[],
): ResumenRespuestas {
  const porUid = new Map(respuestas.map((r) => [r.uid, r]));
  const confirmados: string[] = [];
  const rechazados: ResumenRespuestas['rechazados'] = [];
  const pendientes: string[] = [];
  for (const uid of convocados) {
    const r = porUid.get(uid);
    if (r?.estado === 'confirmada') confirmados.push(uid);
    else if (r?.estado === 'rechazada') {
      rechazados.push({ uid, motivo: r.motivo, comentario: r.comentario });
    } else pendientes.push(uid);
  }
  const total = convocados.length;
  const respondidos = confirmados.length + rechazados.length;
  return {
    confirmados,
    rechazados,
    pendientes,
    total,
    respondidos,
    porcentaje: total > 0 ? respondidos / total : null,
  };
}

export interface NuevaRespuesta {
  estado: Exclude<EstadoRespuesta, 'pendiente'>;
  motivo?: MotivoAusencia;
  comentario?: string;
}

/** «Confirmar» descarta motivo y comentario; «No puedo» los guarda (opcionales). */
export function normalizarRespuesta(r: NuevaRespuesta): NuevaRespuesta {
  if (r.estado === 'confirmada') return { estado: 'confirmada' };
  const comentario = r.comentario?.trim();
  return {
    estado: 'rechazada',
    ...(r.motivo ? { motivo: r.motivo } : {}),
    ...(comentario ? { comentario: comentario.slice(0, LIMITES_CONVOCATORIA.comentario) } : {}),
  };
}

/**
 * Un «No puedo» por lesión crea una incidencia de salud en borrador (§8.4), solo la primera
 * vez: repetir la misma respuesta (doble toque, CL-03) no la duplica.
 */
export function generaIncidencia(
  anterior: Pick<RespuestaConvocatoria, 'estado' | 'motivo'> | null | undefined,
  nueva: NuevaRespuesta,
): boolean {
  const esLesion = (r: { estado: string; motivo?: string } | null | undefined) =>
    r?.estado === 'rechazada' && r.motivo === 'lesion';
  return esLesion(nueva) && !esLesion(anterior);
}

// ---------------------------------------------------------------------------------------
// Indicadores por jugador (🔴 lesión, 🟡 sanción, ⚪ rechazó o justificó en el anterior)
// ---------------------------------------------------------------------------------------

export interface IndicadoresJugador {
  lesion: boolean;
  /** Partidos de sanción pendientes con este equipo. */
  sancion: number;
  ausenteAnterior: boolean;
}

export function indicadoresJugadores(
  jugadores: readonly string[],
  datos: {
    equipoUid: string;
    salud: readonly Pick<Salud, 'jugador_uid' | 'tipo' | 'estado' | 'eliminado_en'>[];
    sanciones: readonly Pick<
      Sancion,
      'jugador_uid' | 'equipo_uid' | 'partidos_restantes' | 'eliminado_en'
    >[];
    ausentesAnterior: ReadonlySet<string>;
    /** Lesionados del club según su resumen de disponibilidad: los externos (BL-14). */
    lesionados?: Iterable<string>;
  },
): Record<string, IndicadoresJugador> {
  const lesionados = lesionadosActivos(datos.salud, datos.lesionados);
  const out: Record<string, IndicadoresJugador> = {};
  for (const uid of jugadores) {
    out[uid] = {
      lesion: lesionados.has(uid),
      sancion: datos.sanciones
        .filter(
          (s) =>
            !s.eliminado_en &&
            s.jugador_uid === uid &&
            s.equipo_uid === datos.equipoUid &&
            s.partidos_restantes > 0,
        )
        .reduce((t, s) => t + s.partidos_restantes, 0),
      ausenteAnterior: datos.ausentesAnterior.has(uid),
    };
  }
  return out;
}

/**
 * Jugadores que se proponen en una convocatoria nueva (BL-13, ADR-0076): la plantilla sin
 * los lesionados y, si es un partido, sin los sancionados (la sanción se cumple en partidos).
 * `fuera` son los que se dejan sin marcar, en el orden de la plantilla.
 */
export function propuestaConvocatoria(
  plantilla: readonly string[],
  indicadores: Readonly<Record<string, IndicadoresJugador | undefined>>,
  tipo: EventoTipo,
): { convocados: string[]; fuera: string[] } {
  const fuera = plantilla.filter((uid) => {
    const i = indicadores[uid];
    return Boolean(i && (i.lesion || (tipo === 'partido' && i.sancion > 0)));
  });
  return { convocados: plantilla.filter((uid) => !fuera.includes(uid)), fuera };
}

/** Último evento del equipo antes de este (no cancelado). */
export function eventoAnterior(
  eventos: readonly EventoCalendario[],
  evento: Pick<EventoCalendario, 'uid' | 'tipo' | 'equipo_uid' | 'inicio'>,
): EventoCalendario | null {
  return (
    eventos
      .filter(
        (e) =>
          e.equipo_uid === evento.equipo_uid &&
          e.estado !== 'cancelado' &&
          !(e.uid === evento.uid && e.tipo === evento.tipo) &&
          e.inicio.getTime() < evento.inicio.getTime(),
      )
      .sort((a, b) => b.inicio.getTime() - a.inicio.getTime())[0] ?? null
  );
}

/** Jugadores que rechazaron la convocatoria o justificaron la ausencia del evento anterior. */
export function ausentesEventoAnterior(
  respuestas: readonly Pick<RespuestaConvocatoria, 'uid' | 'estado'>[],
  asistencias: readonly Pick<Asistencia, 'uid' | 'estado'>[],
): Set<string> {
  return new Set([
    ...respuestas.filter((r) => r.estado === 'rechazada').map((r) => r.uid),
    ...asistencias.filter((a) => a.estado === 'justificado').map((a) => a.uid),
  ]);
}
