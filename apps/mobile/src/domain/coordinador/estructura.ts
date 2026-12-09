import type {
  Categoria,
  Division,
  Equipo,
  Genero,
  Modalidad,
  NewEntity,
  TipoRecurso,
} from '../../models';
import type { FieldErrors } from '../auth/validation';
import { coincideBusqueda, compararTexto } from '../texto';

/**
 * Categorías, divisiones, equipos y recursos (§8.2): validación de formularios, búsqueda y
 * orden. Los formularios trabajan con texto; aquí se convierte y se valida.
 */

/** Entero en `[min, max]` a partir del texto de un campo, o `null` si no lo es. */
export function parseEntero(texto: string, min: number, max: number): number | null {
  const t = texto.trim();
  if (!/^-?\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

// ---------------------------------------------------------------------------------------
// Categorías
// ---------------------------------------------------------------------------------------

export interface CategoriaInput {
  nombre: string;
  edad_min: string;
  edad_max: string;
  genero: Genero;
  modalidad: Modalidad;
  orden: string;
}

export type CategoriaField = keyof CategoriaInput;

export const EDAD_MIN = 3;
export const EDAD_MAX = 99;

export function validarCategoria(input: CategoriaInput): FieldErrors<CategoriaField> {
  const errors: FieldErrors<CategoriaField> = {};
  if (!input.nombre.trim()) errors.nombre = 'validation.required';
  else if (input.nombre.trim().length > 60) errors.nombre = 'validation.tooLong';
  const min = parseEntero(input.edad_min, EDAD_MIN, EDAD_MAX);
  const max = parseEntero(input.edad_max, EDAD_MIN, EDAD_MAX);
  if (min === null) errors.edad_min = 'coordinador.categorias.errors.edad';
  if (max === null) errors.edad_max = 'coordinador.categorias.errors.edad';
  else if (min !== null && min > max) errors.edad_max = 'coordinador.categorias.errors.rango';
  if (parseEntero(input.orden, 0, 1000) === null) errors.orden = 'coordinador.errors.numero';
  return errors;
}

export function categoriaDesdeInput(input: CategoriaInput): NewEntity<Categoria> {
  return {
    nombre: input.nombre.trim(),
    edad_min: Number(input.edad_min.trim()),
    edad_max: Number(input.edad_max.trim()),
    genero: input.genero,
    modalidad: input.modalidad,
    orden: Number(input.orden.trim()),
  };
}

export function ordenarCategorias<T extends Pick<Categoria, 'orden' | 'nombre'>>(
  lista: readonly T[],
): T[] {
  return [...lista].sort((a, b) => a.orden - b.orden || compararTexto(a.nombre, b.nombre));
}

/** Buscador de categorías (§8.2): por nombre, modalidad o edades. */
export function buscarCategorias<
  T extends Pick<Categoria, 'nombre' | 'modalidad' | 'edad_min' | 'edad_max' | 'orden'>,
>(lista: readonly T[], texto: string): T[] {
  return ordenarCategorias(
    lista.filter((c) => coincideBusqueda(texto, c.nombre, c.modalidad, c.edad_min, c.edad_max)),
  );
}

// ---------------------------------------------------------------------------------------
// Divisiones
// ---------------------------------------------------------------------------------------

export interface DivisionInput {
  nombre: string;
  categoria_uid: string | null;
  nivel: string;
  es_activa: boolean;
}

export type DivisionField = keyof DivisionInput;

export function validarDivision(input: DivisionInput): FieldErrors<DivisionField> {
  const errors: FieldErrors<DivisionField> = {};
  if (!input.nombre.trim()) errors.nombre = 'validation.required';
  else if (input.nombre.trim().length > 80) errors.nombre = 'validation.tooLong';
  if (!input.categoria_uid) errors.categoria_uid = 'validation.required';
  if (parseEntero(input.nivel, 0, 100) === null) errors.nivel = 'coordinador.errors.numero';
  return errors;
}

export function ordenarDivisiones<T extends Pick<Division, 'nivel' | 'nombre'>>(
  lista: readonly T[],
): T[] {
  return [...lista].sort((a, b) => a.nivel - b.nivel || compararTexto(a.nombre, b.nombre));
}

// ---------------------------------------------------------------------------------------
// Equipos
// ---------------------------------------------------------------------------------------

export interface EquipoInput {
  nombre: string;
  categoria_uid: string | null;
  division_uid: string | null;
  sistema_juego_uid: string | null;
  /** Vacío = límite del club. */
  max_jugadores: string;
  es_activo: boolean;
}

export type EquipoField = keyof EquipoInput;

export function validarEquipo(
  input: EquipoInput,
  ctx: { jugadoresActuales: number },
): FieldErrors<EquipoField> {
  const errors: FieldErrors<EquipoField> = {};
  if (!input.nombre.trim()) errors.nombre = 'validation.required';
  else if (input.nombre.trim().length > 80) errors.nombre = 'validation.tooLong';
  if (!input.categoria_uid) errors.categoria_uid = 'validation.required';
  if (input.max_jugadores.trim()) {
    const max = parseEntero(input.max_jugadores, 1, 60);
    if (max === null) errors.max_jugadores = 'coordinador.errors.numero';
    else if (max < ctx.jugadoresActuales) {
      errors.max_jugadores = 'coordinador.equipos.errors.maxMenorQuePlantilla';
    }
  }
  return errors;
}

export function ordenarEquipos<T extends Pick<Equipo, 'nombre' | 'categoria_uid'>>(
  lista: readonly T[],
  categorias: readonly Pick<Categoria, 'uid' | 'orden'>[] = [],
): T[] {
  const orden = new Map(categorias.map((c) => [c.uid, c.orden]));
  return [...lista].sort(
    (a, b) =>
      (orden.get(a.categoria_uid) ?? 1e6) - (orden.get(b.categoria_uid) ?? 1e6) ||
      compararTexto(a.nombre, b.nombre),
  );
}

// ---------------------------------------------------------------------------------------
// Recursos
// ---------------------------------------------------------------------------------------

export interface RecursoInput {
  tipo: TipoRecurso;
  nombre: string;
  ubicacion: string;
  notas: string;
  es_activo: boolean;
}

export type RecursoField = keyof RecursoInput;

export function validarRecurso(input: RecursoInput): FieldErrors<RecursoField> {
  const errors: FieldErrors<RecursoField> = {};
  if (!input.nombre.trim()) errors.nombre = 'validation.required';
  else if (input.nombre.trim().length > 80) errors.nombre = 'validation.tooLong';
  if (input.ubicacion.trim().length > 200) errors.ubicacion = 'validation.tooLong';
  if (input.notas.trim().length > 1000) errors.notas = 'validation.tooLong';
  return errors;
}

/** Texto opcional: vacío → `undefined` (no se guarda el campo). */
export function textoOpcional(texto: string): string | undefined {
  const t = texto.trim();
  return t ? t : undefined;
}
