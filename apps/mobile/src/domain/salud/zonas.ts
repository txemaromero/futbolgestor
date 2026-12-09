import type { TranslationKey } from '../../i18n/types';

/**
 * Zonas del cuerpo predefinidas (BL-15, ADR-0082) para las molestias del formulario de
 * bienestar y las incidencias de salud. Se guarda el código de la zona (`rodilla_der`) en el
 * mismo campo de texto `zona`; si no está en la lista, «Otra zona» guarda lo que se escriba.
 * Lo guardado antes como texto libre se sigue mostrando tal cual.
 */

export type RegionCuerpo = 'cabeza_tronco' | 'brazos' | 'cadera_muslos' | 'piernas_pies';
export type Lado = 'izq' | 'der';

/** Zonas sin lado, por región. */
const CENTRALES = {
  cabeza: 'cabeza_tronco',
  cuello: 'cabeza_tronco',
  pecho: 'cabeza_tronco',
  abdomen: 'cabeza_tronco',
  espalda_alta: 'cabeza_tronco',
  espalda_baja: 'cabeza_tronco',
} as const satisfies Record<string, RegionCuerpo>;

/** Zonas con lado izquierdo y derecho, por región. */
const LATERALES = {
  hombro: 'brazos',
  brazo: 'brazos',
  codo: 'brazos',
  muneca_mano: 'brazos',
  cadera: 'cadera_muslos',
  gluteo: 'cadera_muslos',
  ingle: 'cadera_muslos',
  cuadriceps: 'cadera_muslos',
  isquiotibiales: 'cadera_muslos',
  rodilla: 'piernas_pies',
  gemelo: 'piernas_pies',
  espinilla: 'piernas_pies',
  aquiles: 'piernas_pies',
  tobillo: 'piernas_pies',
  pie: 'piernas_pies',
} as const satisfies Record<string, RegionCuerpo>;

export type CodigoZona = keyof typeof CENTRALES | `${keyof typeof LATERALES}_${Lado}`;

export interface ZonaCuerpo {
  codigo: CodigoZona;
  region: RegionCuerpo;
}

export const REGIONES: readonly RegionCuerpo[] = [
  'cabeza_tronco',
  'brazos',
  'cadera_muslos',
  'piernas_pies',
];

/** Todas las zonas, por región y, en las que tienen lado, primero la izquierda. */
export const ZONAS: readonly ZonaCuerpo[] = REGIONES.flatMap((region) => [
  ...Object.entries(CENTRALES)
    .filter(([, r]) => r === region)
    .map(([base]) => ({ codigo: base as CodigoZona, region })),
  ...Object.entries(LATERALES)
    .filter(([, r]) => r === region)
    .flatMap(([base]) =>
      (['izq', 'der'] as const).map((lado) => ({
        codigo: `${base}_${lado}` as CodigoZona,
        region,
      })),
    ),
]);

const CODIGOS = new Set<string>(ZONAS.map((z) => z.codigo));

/** Valor del selector para escribir una zona que no está en la lista. */
export const OTRA_ZONA = 'otra';
/** Longitud máxima de la zona guardada (las reglas: `optStr(zona, 80)`). */
export const MAX_ZONA = 80;

export function esCodigoZona(valor: unknown): valor is CodigoZona {
  return typeof valor === 'string' && CODIGOS.has(valor);
}

export function regionDe(codigo: CodigoZona): RegionCuerpo {
  return ZONAS.find((z) => z.codigo === codigo)?.region ?? 'cabeza_tronco';
}

/** La zona en un formulario: el código elegido (u `OTRA_ZONA`, o vacío) y el texto de «Otra». */
export interface ZonaInput {
  zona: string;
  otra: string;
}

export const ZONA_VACIA: ZonaInput = { zona: '', otra: '' };

/** Lo guardado → formulario: un código se elige; un texto (también el de antes) va a «Otra». */
export function zonaAInput(valor: string | null | undefined): ZonaInput {
  const v = (valor ?? '').trim();
  if (!v) return ZONA_VACIA;
  return esCodigoZona(v) ? { zona: v, otra: '' } : { zona: OTRA_ZONA, otra: v };
}

/** Formulario → lo que se guarda: el código, el texto de «Otra» o nada. */
export function zonaGuardada(input: ZonaInput): string | undefined {
  if (input.zona === OTRA_ZONA) return input.otra.trim() || undefined;
  return input.zona || undefined;
}

/**
 * Errores de la zona: falta (si es obligatoria) o no es de la lista, en `zona`; falta el texto
 * de «Otra» o es demasiado largo, en `otra`.
 */
export function erroresZona(
  input: ZonaInput,
  obligatoria: boolean,
): { zona?: TranslationKey; otra?: TranslationKey } {
  if (input.zona === OTRA_ZONA) {
    const texto = input.otra.trim();
    if (!texto) return { otra: 'salud.errores.zonaOtra' };
    return texto.length > MAX_ZONA ? { otra: 'validation.tooLong' } : {};
  }
  if (!input.zona) return obligatoria ? { zona: 'salud.errores.zona' } : {};
  return esCodigoZona(input.zona) ? {} : { zona: 'salud.errores.zona' };
}
