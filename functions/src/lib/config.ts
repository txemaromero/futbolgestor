/**
 * Configuración global compartida por todas las funciones.
 * Región europea por RGPD y cercanía a los usuarios (ver docs/DECISIONS.md, ADR-0007).
 */
export const REGION = 'europe-west1';
export const MAX_INSTANCES = 10;

/**
 * Zona horaria por defecto de las fechas de los push (las funciones se ejecutan en UTC) y de
 * los horarios de las funciones programadas (ADR-0059).
 */
export const ZONA_HORARIA = 'Europe/Madrid';

/**
 * Zonas que puede elegir un club (`configuracion.zona_horaria`, BL-20, ADR-0085): la hora
 * peninsular y la de Canarias. La misma lista que la app y las reglas.
 */
export const ZONAS_CLUB = ['Europe/Madrid', 'Atlantic/Canary'] as const;

/** La zona del club, o la peninsular si no la tiene o no es de la lista. */
export function zonaDelClub(club: Record<string, unknown> | undefined): string {
  const config = club?.configuracion as Record<string, unknown> | undefined;
  const zona = config?.zona_horaria;
  return typeof zona === 'string' && (ZONAS_CLUB as readonly string[]).includes(zona)
    ? zona
    : ZONA_HORARIA;
}

/**
 * Recordatorios programados (§12, ADR-0061). La función se ejecuta cada 15 minutos y revisa una
 * ventana de `ventanaMin`: si se pierde una ejecución, la siguiente lo cubre, y el ID
 * determinista de la bandeja evita avisar dos veces.
 */
export const RECORDATORIOS = {
  convocatoriaHorasAntes: 24,
  bienestarPreHorasAntes: 2,
  bienestarPostHorasDespues: 1,
  ventanaMin: 60,
  /** Duración máxima de un partido para buscar los que acaban en la ventana (§9.3). */
  partidoMaxMin: 4 * 60,
} as const;

/**
 * Aviso de documentos médicos que caducan (§8.10, ADR-0063): una vez al día, los que caducan
 * en los próximos `diasAviso` días (el mismo umbral que `thresholds.documentos` de la app).
 */
export const CADUCIDAD = { diasAviso: 30, horario: 'every day 09:00' } as const;

/** Recibos de Expo: se piden pasados 15 minutos y Expo los guarda 24 horas. */
export const RECIBOS = { esperaMin: 15, caducanHoras: 24, lote: 1000 } as const;

/**
 * Limpieza de ficheros huérfanos de documentos médicos (ADR-0069): una vez a la semana se
 * borran los ficheros de Storage sin metadatos o con los metadatos eliminados, si tienen más de
 * `graciaHoras` (una subida en curso escribe primero el fichero y después los metadatos).
 */
export const HUERFANOS = { graciaHoras: 24, horario: 'every sunday 03:30' } as const;
