import { ZONA_HORARIA } from './config';
import { TEXTOS, type Idioma } from './textos';

/**
 * Texto de una notificación en el idioma del destinatario. La bandeja guarda claves y
 * parámetros neutros (`fecha_ms`, `evento_tipo`, `titulo`, `tipo_salud`…) y la app los pinta
 * con su i18n; el push se pinta aquí con las mismas reglas (ADR-0059).
 */

export type Params = Record<string, string | number>;

const LOCALE: Record<Idioma, string> = { es: 'es-ES', en: 'en-GB' };

export function idiomaDe(valor: unknown): Idioma {
  return valor === 'en' ? 'en' : 'es';
}

/** El idioma elegido en el perfil (`users.idioma`), o `null` si sigue al del dispositivo. */
export function idiomaElegido(valor: unknown): Idioma | null {
  return valor === 'es' || valor === 'en' ? valor : null;
}

/**
 * Idioma de un push (BL-27, ADR-0090): el elegido en el perfil; si el perfil sigue al
 * dispositivo, el del móvil que la app guarda con su token (como la app, que se ve en ese
 * idioma); si no consta, español.
 */
export function idiomaDelPush(perfil: unknown, dispositivo: unknown): Idioma {
  return idiomaElegido(perfil) ?? idiomaDe(dispositivo);
}

/** Texto de una clave `push.x.y` (o `null` si no existe). */
export function texto(idioma: Idioma, clave: string): string | null {
  const partes = clave.split('.');
  if (partes[0] !== 'push') return null;
  let nodo: unknown = TEXTOS[idioma];
  for (const p of partes.slice(1)) {
    if (typeof nodo !== 'object' || nodo === null) return null;
    nodo = (nodo as Record<string, unknown>)[p];
  }
  return typeof nodo === 'string' ? nodo : null;
}

export function interpolar(plantilla: string, params: Params): string {
  return plantilla.replace(/\{(\w+)\}/g, (todo, nombre: string) =>
    nombre in params ? String(params[nombre]) : todo,
  );
}

export function formatearFecha(idioma: Idioma, fecha: Date, zona = ZONA_HORARIA): string {
  return new Intl.DateTimeFormat(LOCALE[idioma], {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: zona,
  }).format(fecha);
}

/** Solo el día (caducidad de un documento), en la zona del club. */
export function formatearDia(idioma: Idioma, fecha: Date, zona = ZONA_HORARIA): string {
  return new Intl.DateTimeFormat(LOCALE[idioma], { dateStyle: 'medium', timeZone: zona }).format(
    fecha,
  );
}

/** Parámetros que dependen del idioma: `{evento}`, `{fecha}`, `{dia}` y `{tipo_salud}`. */
export function derivar(params: Params, idioma: Idioma, zona = ZONA_HORARIA): Params {
  const comun = TEXTOS[idioma].comun;
  const out: Params = { ...params };
  if (params.evento_tipo !== undefined) {
    const titulo = String(params.titulo ?? '');
    out.evento =
      params.evento_tipo === 'partido'
        ? interpolar(comun.contraRival, { rival: titulo })
        : titulo || comun.entrenamiento;
  }
  if (typeof params.fecha_ms === 'number') {
    out.fecha = formatearFecha(idioma, new Date(params.fecha_ms), zona);
  }
  if (typeof params.dia_ms === 'number')
    out.dia = formatearDia(idioma, new Date(params.dia_ms), zona);
  const tipoSalud = params.tipo_salud;
  if (tipoSalud === 'lesion' || tipoSalud === 'molestia' || tipoSalud === 'enfermedad') {
    out.tipo_salud = comun.salud[tipoSalud];
  }
  return out;
}

/** El texto con sus parámetros, con las fechas en la zona del club (BL-20). */
export function renderizar(
  idioma: Idioma,
  clave: string,
  params: Params,
  zona: string = ZONA_HORARIA,
): string {
  const plantilla = texto(idioma, clave) ?? texto('es', clave) ?? clave;
  return interpolar(plantilla, derivar(params, idioma, zona));
}
