import {
  JUGADORES_POR_MODALIDAD,
  MODALIDADES,
  type Modalidad,
  type NewEntity,
  type Posicion,
  type PosicionSistema,
  type SistemaJuego,
} from '../../models';
import type { FieldErrors } from '../auth/validation';

/**
 * Sistemas de juego (RF-015, §8.2): semillas predefinidas por modalidad, validación y
 * operaciones del editor visual. Coordenadas normalizadas: `x` de izquierda (0) a derecha
 * (1) y `y` de la portería rival (0) a la propia (1).
 */

type Punto = readonly [Posicion, number, number];

const POR: Punto = ['portero', 0.5, 0.92];

/** Línea de cuatro defensas (F11). */
const DEF4: readonly Punto[] = [
  ['lateral_derecho', 0.85, 0.72],
  ['defensa_central', 0.62, 0.76],
  ['defensa_central', 0.38, 0.76],
  ['lateral_izquierdo', 0.15, 0.72],
];

/** Línea de tres centrales (F11). */
const DEF3: readonly Punto[] = [
  ['defensa_central', 0.75, 0.75],
  ['defensa_central', 0.5, 0.78],
  ['defensa_central', 0.25, 0.75],
];

const SEMILLAS: Readonly<Record<string, { modalidad: Modalidad; puntos: readonly Punto[] }>> = {
  '1-4-4-2': {
    modalidad: 'F11',
    puntos: [
      POR,
      ...DEF4,
      ['interior_derecho', 0.85, 0.46],
      ['mediocentro', 0.62, 0.5],
      ['mediocentro', 0.38, 0.5],
      ['interior_izquierdo', 0.15, 0.46],
      ['delantero_centro', 0.62, 0.2],
      ['segundo_delantero', 0.38, 0.22],
    ],
  },
  '1-4-3-3': {
    modalidad: 'F11',
    puntos: [
      POR,
      ...DEF4,
      ['mediocentro_defensivo', 0.5, 0.56],
      ['interior_derecho', 0.7, 0.45],
      ['interior_izquierdo', 0.3, 0.45],
      ['extremo_derecho', 0.85, 0.22],
      ['delantero_centro', 0.5, 0.16],
      ['extremo_izquierdo', 0.15, 0.22],
    ],
  },
  '1-4-2-3-1': {
    modalidad: 'F11',
    puntos: [
      POR,
      ...DEF4,
      ['mediocentro_defensivo', 0.62, 0.56],
      ['mediocentro_defensivo', 0.38, 0.56],
      ['extremo_derecho', 0.85, 0.34],
      ['mediapunta', 0.5, 0.36],
      ['extremo_izquierdo', 0.15, 0.34],
      ['delantero_centro', 0.5, 0.14],
    ],
  },
  '1-3-5-2': {
    modalidad: 'F11',
    puntos: [
      POR,
      ...DEF3,
      ['carrilero_derecho', 0.9, 0.5],
      ['interior_derecho', 0.68, 0.43],
      ['mediocentro_defensivo', 0.5, 0.56],
      ['interior_izquierdo', 0.32, 0.43],
      ['carrilero_izquierdo', 0.1, 0.5],
      ['delantero_centro', 0.62, 0.18],
      ['segundo_delantero', 0.38, 0.2],
    ],
  },
  '1-3-4-3': {
    modalidad: 'F11',
    puntos: [
      POR,
      ...DEF3,
      ['carrilero_derecho', 0.88, 0.48],
      ['mediocentro', 0.62, 0.52],
      ['mediocentro', 0.38, 0.52],
      ['carrilero_izquierdo', 0.12, 0.48],
      ['extremo_derecho', 0.82, 0.22],
      ['delantero_centro', 0.5, 0.16],
      ['extremo_izquierdo', 0.18, 0.22],
    ],
  },
  '1-3-3-1': {
    modalidad: 'F8',
    puntos: [
      POR,
      ['lateral_derecho', 0.8, 0.72],
      ['defensa_central', 0.5, 0.76],
      ['lateral_izquierdo', 0.2, 0.72],
      ['interior_derecho', 0.8, 0.45],
      ['mediocentro', 0.5, 0.5],
      ['interior_izquierdo', 0.2, 0.45],
      ['delantero_centro', 0.5, 0.17],
    ],
  },
  '1-2-3-2': {
    modalidad: 'F8',
    puntos: [
      POR,
      ['defensa_central', 0.66, 0.74],
      ['defensa_central', 0.34, 0.74],
      ['interior_derecho', 0.82, 0.48],
      ['mediocentro', 0.5, 0.52],
      ['interior_izquierdo', 0.18, 0.48],
      ['delantero_centro', 0.62, 0.2],
      ['segundo_delantero', 0.38, 0.22],
    ],
  },
  '1-3-2-1': {
    modalidad: 'F7',
    puntos: [
      POR,
      ['lateral_derecho', 0.8, 0.72],
      ['defensa_central', 0.5, 0.76],
      ['lateral_izquierdo', 0.2, 0.72],
      ['mediocentro', 0.65, 0.48],
      ['mediocentro', 0.35, 0.48],
      ['delantero_centro', 0.5, 0.18],
    ],
  },
  '1-2-3-1': {
    modalidad: 'F7',
    puntos: [
      POR,
      ['defensa_central', 0.66, 0.74],
      ['defensa_central', 0.34, 0.74],
      ['interior_derecho', 0.82, 0.48],
      ['mediocentro', 0.5, 0.5],
      ['interior_izquierdo', 0.18, 0.48],
      ['delantero_centro', 0.5, 0.18],
    ],
  },
};

/** Disposición inicial para fútbol sala (sin semillas en §6): portero + rombo. */
const FS_INICIAL: readonly Punto[] = [
  POR,
  ['defensa_central', 0.5, 0.7],
  ['interior_derecho', 0.8, 0.48],
  ['interior_izquierdo', 0.2, 0.48],
  ['delantero_centro', 0.5, 0.22],
];

const aPosiciones = (puntos: readonly Punto[]): PosicionSistema[] =>
  puntos.map(([posicion, x, y]) => ({ posicion, x, y }));

/** ID determinista de una semilla: sembrar dos veces no duplica (§5). */
export function idSistemaPredefinido(modalidad: Modalidad, nombre: string): string {
  return `predef-${modalidad.toLowerCase()}-${nombre}`;
}

export interface SemillaSistema {
  id: string;
  data: NewEntity<SistemaJuego>;
}

/** Semillas de §6: 5 de F11, 2 de F8 y 2 de F7. */
export function sistemasPredefinidos(): SemillaSistema[] {
  return Object.entries(SEMILLAS).map(([nombre, { modalidad, puntos }]) => ({
    id: idSistemaPredefinido(modalidad, nombre),
    data: {
      nombre,
      modalidad,
      num_jugadores: JUGADORES_POR_MODALIDAD[modalidad],
      posiciones: aPosiciones(puntos),
      predefinido: true,
    },
  }));
}

/** Semillas que faltan en el club (las borradas no se vuelven a crear). */
export function semillasPendientes(existentes: readonly { uid: string }[]): SemillaSistema[] {
  const ya = new Set(existentes.map((s) => s.uid));
  return sistemasPredefinidos().filter((s) => !ya.has(s.id));
}

/** Posiciones con las que arranca el editor para una modalidad. */
export function posicionesIniciales(modalidad: Modalidad): PosicionSistema[] {
  if (modalidad === 'FS') return aPosiciones(FS_INICIAL);
  const primera = Object.values(SEMILLAS).find((s) => s.modalidad === modalidad);
  return aPosiciones(primera?.puntos ?? FS_INICIAL);
}

// ---------------------------------------------------------------------------------------
// Validación
// ---------------------------------------------------------------------------------------

export interface SistemaInput {
  nombre: string;
  modalidad: Modalidad;
  posiciones: PosicionSistema[];
}

export type SistemaField = keyof SistemaInput;

const NOMBRE_DIBUJO_RE = /^\d+(-\d+)+$/;

export function validarSistema(input: SistemaInput): FieldErrors<SistemaField> {
  const errors: FieldErrors<SistemaField> = {};
  const nombre = input.nombre.trim();
  const esperados = JUGADORES_POR_MODALIDAD[input.modalidad];
  if (!nombre) errors.nombre = 'validation.required';
  else if (nombre.length > 30) errors.nombre = 'validation.tooLong';
  else if (
    NOMBRE_DIBUJO_RE.test(nombre) &&
    nombre.split('-').reduce((s, n) => s + Number(n), 0) !== esperados
  ) {
    errors.nombre = 'coordinador.sistemas.errors.dibujo';
  }
  if (!MODALIDADES.includes(input.modalidad)) errors.modalidad = 'validation.required';
  if (input.posiciones.length !== esperados) {
    errors.posiciones = 'coordinador.sistemas.errors.numero';
  } else if (input.posiciones.filter((p) => p.posicion === 'portero').length !== 1) {
    errors.posiciones = 'coordinador.sistemas.errors.portero';
  } else if (input.posiciones.some((p) => p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1)) {
    errors.posiciones = 'coordinador.sistemas.errors.coordenadas';
  }
  return errors;
}

// ---------------------------------------------------------------------------------------
// Editor (tocar para seleccionar y tocar el campo para mover; flechas accesibles)
// ---------------------------------------------------------------------------------------

/** Margen para que los marcadores no se salgan del campo. */
export const MARGEN_CAMPO = 0.04;

const clamp = (v: number) =>
  Math.round(Math.min(1 - MARGEN_CAMPO, Math.max(MARGEN_CAMPO, v)) * 1000) / 1000;

export function moverPosicion(
  posiciones: readonly PosicionSistema[],
  index: number,
  x: number,
  y: number,
): PosicionSistema[] {
  return posiciones.map((p, i) => (i === index ? { ...p, x: clamp(x), y: clamp(y) } : p));
}

export const PASO_EDITOR = 0.05;

export function desplazarPosicion(
  posiciones: readonly PosicionSistema[],
  index: number,
  dx: number,
  dy: number,
): PosicionSistema[] {
  const p = posiciones[index];
  return p ? moverPosicion(posiciones, index, p.x + dx, p.y + dy) : [...posiciones];
}

export function cambiarPuesto(
  posiciones: readonly PosicionSistema[],
  index: number,
  posicion: Posicion,
): PosicionSistema[] {
  return posiciones.map((p, i) => (i === index ? { ...p, posicion } : p));
}

/** Al cambiar de modalidad se parte de su disposición inicial. */
export function cambiarModalidad(modalidad: Modalidad): PosicionSistema[] {
  return posicionesIniciales(modalidad);
}
