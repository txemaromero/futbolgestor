import type { Categoria, GeneroPersona, Temporada } from '../../models';

/**
 * Edad deportiva (§8.2, ADR-0026): las categorías se definen por **año natural de
 * nacimiento**, así que la edad es `año de inicio de la temporada − año de nacimiento`
 * (en 2025/26, un nacido en 2014 tiene 11 años deportivos todo el curso, aunque cumpla en
 * diciembre).
 */
export function edadDeportiva(
  fechaNacimiento: Date,
  temporada: Pick<Temporada, 'fecha_inicio'>,
): number {
  return temporada.fecha_inicio.getFullYear() - fechaNacimiento.getFullYear();
}

export function enRangoDeEdad(
  edad: number,
  categoria: Pick<Categoria, 'edad_min' | 'edad_max'>,
): boolean {
  return edad >= categoria.edad_min && edad <= categoria.edad_max;
}

/** Años de nacimiento que admite la categoría en la temporada («Nacidos 2014–2015»). */
export function aniosNacimiento(
  categoria: Pick<Categoria, 'edad_min' | 'edad_max'>,
  temporada: Pick<Temporada, 'fecha_inicio'>,
): { desde: number; hasta: number } {
  const anio = temporada.fecha_inicio.getFullYear();
  return { desde: anio - categoria.edad_max, hasta: anio - categoria.edad_min };
}

/**
 * ¿Encaja el jugador en el género de la categoría (BL-08, ADR-0084)? Una mixta admite a
 * cualquiera; sin género en la ficha, no se puede decir que no encaje.
 */
export function encajaGenero(
  genero: GeneroPersona | null,
  categoria: Partial<Pick<Categoria, 'genero'>>,
): boolean {
  return (
    !genero || !categoria.genero || categoria.genero === 'mixto' || categoria.genero === genero
  );
}

/**
 * Categoría que corresponde a una edad: la primera (por `orden`) cuyo rango la contiene y
 * cuyo género encaja con el del jugador (BL-08); sin género, la primera de su edad.
 */
export function categoriaParaEdad<
  C extends Pick<Categoria, 'uid' | 'edad_min' | 'edad_max' | 'orden'> &
    Partial<Pick<Categoria, 'genero'>>,
>(edad: number | null, categorias: readonly C[], genero: GeneroPersona | null = null): C | null {
  if (edad === null) return null;
  return (
    [...categorias]
      .sort((a, b) => a.orden - b.orden)
      .find((c) => enRangoDeEdad(edad, c) && encajaGenero(genero, c)) ?? null
  );
}

/** Edad real en una fecha (para saber si es menor de edad, §14 RGPD). */
export function edadReal(fechaNacimiento: Date, hoy: Date): number {
  let edad = hoy.getFullYear() - fechaNacimiento.getFullYear();
  const antesDelCumple =
    hoy.getMonth() < fechaNacimiento.getMonth() ||
    (hoy.getMonth() === fechaNacimiento.getMonth() && hoy.getDate() < fechaNacimiento.getDate());
  if (antesDelCumple) edad -= 1;
  return edad;
}

export const MAYORIA_DE_EDAD = 18;

export function esMenor(fechaNacimiento: Date, hoy: Date): boolean {
  return edadReal(fechaNacimiento, hoy) < MAYORIA_DE_EDAD;
}
