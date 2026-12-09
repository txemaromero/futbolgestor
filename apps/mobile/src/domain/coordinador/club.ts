import {
  CONFIGURACION_CLUB_POR_DEFECTO,
  ZONA_HORARIA_POR_DEFECTO,
  type Club,
  type ColoresEquipacion,
  type ConfiguracionClub,
  type ZonaHorariaClub,
} from '../../models';
import { isValidEmail, normalizeEmail, type FieldErrors } from '../auth/validation';
import { parseEntero, textoOpcional } from './estructura';

/**
 * Club e identidad (§8.2): datos, configuración deportiva y equipaciones (colores con los que
 * se dibujan el escudo y las camisetas en SVG).
 */
export type Equipaciones = NonNullable<Club['equipaciones']>;
export type PrendaEquipacion = keyof ColoresEquipacion;

export const EQUIPACIONES_POR_DEFECTO: Readonly<Equipaciones> = {
  principal: { camiseta: '#0B2A4A', pantalon: '#FFFFFF', medias: '#0B2A4A' },
  secundaria: { camiseta: '#FFFFFF', pantalon: '#0B2A4A', medias: '#FFFFFF' },
};

/** Muestrario de colores habituales de equipaciones. */
export const COLORES_SUGERIDOS: readonly string[] = [
  '#FFFFFF',
  '#111827',
  '#0B2A4A',
  '#2563EB',
  '#38BDF8',
  '#DC2626',
  '#7F1D1D',
  '#16A34A',
  '#FACC15',
  '#F97316',
  '#7C3AED',
  '#6B7280',
];

const HEX_RE = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i;

/** «#abc», «AABBCC» o «#aabbcc» → «#AABBCC»; `null` si no es un color. */
export function normalizarHex(valor: string): string | null {
  const m = HEX_RE.exec(valor.trim());
  if (!m?.[1]) return null;
  const hex = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return `#${hex.toUpperCase()}`;
}

function canal(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** Luminancia relativa WCAG (0 negro … 1 blanco). */
export function luminancia(hex: string): number {
  const n = normalizarHex(hex) ?? '#000000';
  const r = parseInt(n.slice(1, 3), 16);
  const g = parseInt(n.slice(3, 5), 16);
  const b = parseInt(n.slice(5, 7), 16);
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

export function contraste(a: string, b: string): number {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Texto legible (blanco o casi negro) sobre un color: el de mayor contraste. */
export function colorTextoSobre(fondo: string): '#FFFFFF' | '#111827' {
  return contraste(fondo, '#FFFFFF') >= contraste(fondo, '#111827') ? '#FFFFFF' : '#111827';
}

/** Iniciales del escudo: hasta 3 letras del nombre corto («CD Demo» → «CDD»). */
export function inicialesClub(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 1) return (palabras[0] ?? '').slice(0, 3).toUpperCase();
  return palabras
    .slice(0, 3)
    .map((p) => p[0] ?? '')
    .join('')
    .toUpperCase();
}

export function conPrenda(
  equipaciones: Equipaciones,
  equipacion: keyof Equipaciones,
  prenda: PrendaEquipacion,
  color: string,
): Equipaciones {
  return { ...equipaciones, [equipacion]: { ...equipaciones[equipacion], [prenda]: color } };
}

// ---------------------------------------------------------------------------------------
// Formulario del club
// ---------------------------------------------------------------------------------------

export interface ClubInput {
  nombre: string;
  nombre_corto: string;
  nif: string;
  email: string;
  telefono: string;
  direccion: string;
  max_jugadores_equipo: string;
  amarillas_para_sancion: string;
  partidos_sancion_roja: string;
  horas_cierre_convocatoria: string;
  /** La de las fechas de los avisos push (BL-20). */
  zona_horaria: ZonaHorariaClub;
  equipaciones: Equipaciones;
}

export type ClubField = Exclude<keyof ClubInput, 'equipaciones'> | 'equipaciones';

export function inputDesdeClub(club: Club): ClubInput {
  const c = club.configuracion ?? CONFIGURACION_CLUB_POR_DEFECTO;
  return {
    nombre: club.nombre,
    nombre_corto: club.nombre_corto,
    nif: club.nif ?? '',
    email: club.email ?? '',
    telefono: club.telefono ?? '',
    direccion: club.direccion ?? '',
    max_jugadores_equipo: String(c.max_jugadores_equipo),
    amarillas_para_sancion: String(c.amarillas_para_sancion),
    partidos_sancion_roja: String(c.partidos_sancion_roja),
    horas_cierre_convocatoria: String(c.horas_cierre_convocatoria),
    zona_horaria: c.zona_horaria ?? ZONA_HORARIA_POR_DEFECTO,
    equipaciones: club.equipaciones ?? { ...EQUIPACIONES_POR_DEFECTO },
  };
}

type CampoNumerico = Exclude<keyof ConfiguracionClub, 'zona_horaria'>;

const RANGOS: Readonly<Record<CampoNumerico, [number, number]>> = {
  max_jugadores_equipo: [1, 60],
  amarillas_para_sancion: [1, 20],
  partidos_sancion_roja: [0, 10],
  horas_cierre_convocatoria: [0, 168],
};

export function validarClub(input: ClubInput): FieldErrors<ClubField> {
  const errors: FieldErrors<ClubField> = {};
  if (!input.nombre.trim()) errors.nombre = 'validation.required';
  else if (input.nombre.trim().length > 100) errors.nombre = 'validation.tooLong';
  if (!input.nombre_corto.trim()) errors.nombre_corto = 'validation.required';
  else if (input.nombre_corto.trim().length > 30) errors.nombre_corto = 'validation.tooLong';
  if (input.nif.trim().length > 20) errors.nif = 'validation.tooLong';
  if (input.email.trim() && !isValidEmail(input.email)) errors.email = 'validation.emailInvalid';
  if (input.telefono.trim() && !/^\+?[\d\s-]{6,20}$/.test(input.telefono.trim())) {
    errors.telefono = 'validation.phoneInvalid';
  }
  if (input.direccion.trim().length > 300) errors.direccion = 'validation.tooLong';
  for (const [campo, [min, max]] of Object.entries(RANGOS) as [CampoNumerico, [number, number]][]) {
    if (parseEntero(input[campo], min, max) === null) errors[campo] = 'coordinador.errors.numero';
  }
  const colores = [input.equipaciones.principal, input.equipaciones.secundaria].flatMap((e) => [
    e.camiseta,
    e.pantalon,
    e.medias,
  ]);
  if (colores.some((c) => !normalizarHex(c))) errors.equipaciones = 'coordinador.club.errors.color';
  return errors;
}

/** Cambios del club a partir del formulario ya validado. */
export function clubDesdeInput(
  input: ClubInput,
): Pick<
  Club,
  | 'nombre'
  | 'nombre_corto'
  | 'nif'
  | 'email'
  | 'telefono'
  | 'direccion'
  | 'configuracion'
  | 'equipaciones'
> {
  const color = (c: string) => normalizarHex(c) ?? '#000000';
  const prendas = (e: ColoresEquipacion): ColoresEquipacion => ({
    camiseta: color(e.camiseta),
    pantalon: color(e.pantalon),
    medias: color(e.medias),
  });
  const email = input.email.trim();
  return {
    nombre: input.nombre.trim(),
    nombre_corto: input.nombre_corto.trim(),
    nif: textoOpcional(input.nif),
    email: email ? normalizeEmail(email) : undefined,
    telefono: textoOpcional(input.telefono),
    direccion: textoOpcional(input.direccion),
    configuracion: {
      max_jugadores_equipo: Number(input.max_jugadores_equipo.trim()),
      amarillas_para_sancion: Number(input.amarillas_para_sancion.trim()),
      partidos_sancion_roja: Number(input.partidos_sancion_roja.trim()),
      horas_cierre_convocatoria: Number(input.horas_cierre_convocatoria.trim()),
      zona_horaria: input.zona_horaria,
    },
    equipaciones: {
      principal: prendas(input.equipaciones.principal),
      secundaria: prendas(input.equipaciones.secundaria),
    },
  };
}
