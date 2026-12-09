import type {
  Asistencia,
  Bienestar,
  BienestarCiclo,
  Club,
  Convocatoria,
  DatosPrivados,
  Dispositivo,
  DocumentoMedico,
  Entrenamiento,
  EstadisticasJugador,
  EventoTipo,
  Incidencia,
  Miembro,
  Notificacion,
  Partido,
  Persona,
  RespuestaConvocatoria,
  Salud,
  Sancion,
  SeguimientoSalud,
  UserProfile,
} from '../../models';

/**
 * Exportar mis datos (§14 RGPD, derechos de acceso y portabilidad; ADR-0068). La app reúne lo
 * que las reglas dejan leer al usuario sobre sí mismo y, si es familiar, sobre sus tutelados;
 * este módulo le da la forma final: JSON legible, fechas ISO 8601 y sin el token del push.
 */
export const FORMATO_EXPORTACION = 'futbolgestor.mis-datos.v1';

/**
 * Lo que sale de un evento del equipo (BL-23, ADR-0074): fecha, lugar y estado para situar la
 * asistencia y las incidencias del jugador. Nunca el pase de lista ni la alineación, que
 * tienen los datos de los compañeros.
 */
export interface EventoExportacion {
  tipo: EventoTipo;
  uid: string;
  equipo_uid: string;
  temporada_uid: string;
  fecha_inicio: Date;
  fecha_fin?: Date;
  lugar: string;
  estado: string;
  titulo?: string;
  rival?: string;
  condicion?: Partido['condicion'];
  competicion?: Partido['competicion'];
  jornada?: number;
  marcador?: Partido['marcador'];
}

export function resumenEvento(
  tipo: EventoTipo,
  evento: Entrenamiento | Partido,
): EventoExportacion {
  const comun = {
    tipo,
    uid: evento.uid,
    equipo_uid: evento.equipo_uid,
    temporada_uid: evento.temporada_uid,
    fecha_inicio: evento.fecha_inicio,
    lugar: evento.lugar,
    estado: evento.estado,
  };
  if (tipo === 'entrenamiento') {
    const e = evento as Entrenamiento;
    return { ...comun, fecha_fin: e.fecha_fin, titulo: e.titulo };
  }
  const p = evento as Partido;
  return {
    ...comun,
    rival: p.rival,
    condicion: p.condicion,
    competicion: p.competicion,
    jornada: p.jornada,
    marcador: p.marcador,
  };
}

/**
 * ¿Puede haber un registro de asistencia del jugador en el evento? El resumen del pase de
 * lista lo dice; sin resumen (eventos anteriores a ADR-0055), basta con que se pasara lista.
 */
export function puedeTenerAsistencia(evento: Entrenamiento | Partido, personaUid: string): boolean {
  if (evento.asistencia_resumen) return personaUid in evento.asistencia_resumen;
  return 'asistencia_validada' in evento
    ? evento.asistencia_validada === true
    : evento.asistencia_registrada_en != null;
}

/** Campos de una incidencia que señalan a un jugador (gol o tarjeta, cambio, asistencia de gol). */
export const CAMPOS_JUGADOR_INCIDENCIA = [
  'jugador_uid',
  'entra_uid',
  'sale_uid',
  'asistencia_uid',
] as const;

/** Las incidencias en las que aparece el jugador, sin repetir y en el orden del partido. */
export function incidenciasDeJugador(
  personaUid: string,
  incidencias: readonly Incidencia[],
): Incidencia[] {
  const propias = new Map(
    incidencias
      .filter((i) => CAMPOS_JUGADOR_INCIDENCIA.some((campo) => i[campo] === personaUid))
      .map((i) => [i.uid, i]),
  );
  return [...propias.values()].sort(
    (a, b) => a.parte - b.parte || a.minuto - b.minuto || a.minuto_anadido - b.minuto_anadido,
  );
}

/** Datos de un jugador (el propio usuario o un tutelado) en un club. */
export interface DatosJugadorExportacion {
  persona_uid: string;
  persona: Persona | null;
  privado: DatosPrivados | null;
  bienestar: { formulario: Bienestar; ciclo: BienestarCiclo | null }[];
  salud: { incidencia: Salud; seguimiento: SeguimientoSalud[] }[];
  sanciones: Sancion[];
  documentos_medicos: DocumentoMedico[];
  convocatorias: {
    convocatoria: Convocatoria;
    respuesta: RespuestaConvocatoria | null;
    asistencia: Asistencia | null;
    estadisticas: EstadisticasJugador | null;
    /** Las del partido en las que aparece, si estuvo presente (BL-23). */
    incidencias: Incidencia[];
  }[];
  /**
   * Entrenamientos y partidos de sus equipos (cualquier temporada) que no están en sus
   * convocatorias y en los que tiene registro de asistencia: los del pase de lista con la
   * plantilla, sin convocatoria (BL-23).
   */
  eventos: {
    evento: EventoExportacion;
    asistencia: Asistencia;
    estadisticas: EstadisticasJugador | null;
    incidencias: Incidencia[];
  }[];
}

export interface DatosClubExportacion {
  club_uid: string;
  club: Pick<Club, 'nombre'> | null;
  miembro: Miembro | null;
  /** La ficha propia, aunque no sea jugador (staff, coordinador, familiar). */
  propio: DatosJugadorExportacion | null;
  tutelados: DatosJugadorExportacion[];
}

export interface DatosExportacion {
  perfil: UserProfile | null;
  dispositivos: Dispositivo[];
  notificaciones: Notificacion[];
  clubs: DatosClubExportacion[];
  /** Secciones que no se pudieron leer (permiso o red): se indican en vez de fallar entera. */
  no_disponible: string[];
}

/** Valor apto para JSON: fechas en ISO 8601 y sin `undefined`, en cualquier nivel. */
export function aDatoPlano(valor: unknown): unknown {
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor.toISOString();
  if (Array.isArray(valor)) return valor.map(aDatoPlano);
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(
      Object.entries(valor)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, aDatoPlano(v)]),
    );
  }
  return valor;
}

export interface ResumenExportacion {
  clubs: number;
  jugadores: number;
  formularios: number;
  incidencias: number;
  documentos: number;
  convocatorias: number;
  eventos: number;
  incidenciasPartido: number;
  notificaciones: number;
  noDisponibles: number;
}

const jugadoresDe = (c: DatosClubExportacion): DatosJugadorExportacion[] =>
  c.propio ? [c.propio, ...c.tutelados] : c.tutelados;

export function resumirExportacion(datos: DatosExportacion): ResumenExportacion {
  const jugadores = datos.clubs.flatMap(jugadoresDe);
  const suma = (f: (j: DatosJugadorExportacion) => number) =>
    jugadores.reduce((n, j) => n + f(j), 0);
  return {
    clubs: datos.clubs.length,
    jugadores: jugadores.length,
    formularios: suma((j) => j.bienestar.length),
    incidencias: suma((j) => j.salud.length),
    documentos: suma((j) => j.documentos_medicos.length),
    convocatorias: suma((j) => j.convocatorias.length),
    eventos: suma((j) => j.eventos.length),
    incidenciasPartido: suma(
      (j) =>
        j.convocatorias.reduce((n, c) => n + c.incidencias.length, 0) +
        j.eventos.reduce((n, e) => n + e.incidencias.length, 0),
    ),
    notificaciones: datos.notificaciones.length,
    noDisponibles: datos.no_disponible.length,
  };
}

/** Documento final (objeto JSON) con la fecha de generación y el formato. */
export function componerExportacion(datos: DatosExportacion, generadoEn: Date) {
  return aDatoPlano({
    formato: FORMATO_EXPORTACION,
    generado_en: generadoEn,
    cuenta: {
      perfil: datos.perfil,
      // El token del push identifica el dispositivo ante Expo: no sale del sistema.
      dispositivos: datos.dispositivos.map(({ plataforma, idioma, actualizado_en }) => ({
        plataforma,
        idioma,
        actualizado_en,
      })),
      notificaciones: datos.notificaciones,
    },
    clubs: datos.clubs,
    no_disponible: datos.no_disponible,
  });
}

export function serializarExportacion(datos: DatosExportacion, generadoEn: Date): string {
  return `${JSON.stringify(componerExportacion(datos, generadoEn), null, 2)}\n`;
}

/** `futbolgestor-mis-datos-2026-12-05.json` (fecha local). */
export function nombreFicheroExportacion(fecha: Date): string {
  const dos = (n: number) => String(n).padStart(2, '0');
  const dia = `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
  return `futbolgestor-mis-datos-${dia}.json`;
}
