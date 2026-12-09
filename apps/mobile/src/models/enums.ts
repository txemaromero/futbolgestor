/** Enumeraciones de dominio compartidas (§6). Cada tipo tiene su lista de valores. */

export type Rol = 'coordinador' | 'entrenador' | 'ayudante' | 'jugador' | 'familiar';
export const ROLES: readonly Rol[] = [
  'coordinador',
  'entrenador',
  'ayudante',
  'jugador',
  'familiar',
];

export type Posicion =
  | 'portero'
  | 'lateral_derecho'
  | 'lateral_izquierdo'
  | 'defensa_central'
  | 'carrilero_derecho'
  | 'carrilero_izquierdo'
  | 'mediocentro_defensivo'
  | 'mediocentro'
  | 'interior_derecho'
  | 'interior_izquierdo'
  | 'mediapunta'
  | 'extremo_derecho'
  | 'extremo_izquierdo'
  | 'segundo_delantero'
  | 'delantero_centro';

/** Grupo de posición derivado (§6). */
export type GrupoPosicion = 'POR' | 'DEF' | 'CEN' | 'DEL';

export const GRUPO_POR_POSICION: Readonly<Record<Posicion, GrupoPosicion>> = {
  portero: 'POR',
  lateral_derecho: 'DEF',
  lateral_izquierdo: 'DEF',
  defensa_central: 'DEF',
  carrilero_derecho: 'DEF',
  carrilero_izquierdo: 'DEF',
  mediocentro_defensivo: 'CEN',
  mediocentro: 'CEN',
  interior_derecho: 'CEN',
  interior_izquierdo: 'CEN',
  mediapunta: 'CEN',
  extremo_derecho: 'DEL',
  extremo_izquierdo: 'DEL',
  segundo_delantero: 'DEL',
  delantero_centro: 'DEL',
};

export const POSICIONES = Object.keys(GRUPO_POR_POSICION) as readonly Posicion[];

/** Modalidad de juego: F11, F8, F7 o fútbol sala (FS). */
export type Modalidad = 'F11' | 'F8' | 'F7' | 'FS';
export const MODALIDADES: readonly Modalidad[] = ['F11', 'F8', 'F7', 'FS'];

/** Jugadores en campo por modalidad (§6). */
export const JUGADORES_POR_MODALIDAD: Readonly<Record<Modalidad, number>> = {
  F11: 11,
  F8: 8,
  F7: 7,
  FS: 5,
};

/** Configuración de partido por defecto según la modalidad (§8.3). */
export const PARTES_POR_DEFECTO: Readonly<
  Record<Modalidad, { partes: number; minutos_por_parte: number }>
> = {
  F11: { partes: 2, minutos_por_parte: 45 },
  F8: { partes: 2, minutos_por_parte: 30 },
  F7: { partes: 2, minutos_por_parte: 25 },
  FS: { partes: 2, minutos_por_parte: 20 },
};

export type MotivoAusencia =
  'lesion' | 'enfermedad' | 'permiso' | 'estudios' | 'sin_justificar' | 'otro';
export const MOTIVOS_AUSENCIA: readonly MotivoAusencia[] = [
  'lesion',
  'enfermedad',
  'permiso',
  'estudios',
  'sin_justificar',
  'otro',
];

export type Genero = 'masculino' | 'femenino' | 'mixto';
/** Género de un jugador (BL-08, ADR-0084): opcional, en sus datos privados. */
export type GeneroPersona = 'masculino' | 'femenino';
export const GENEROS_PERSONA: readonly GeneroPersona[] = ['masculino', 'femenino'];
export type PieDominante = 'derecho' | 'izquierdo' | 'ambos';
export type EventoTipo = 'partido' | 'entrenamiento';
