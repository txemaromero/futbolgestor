/**
 * Utilidades de texto puras: búsquedas sin tildes ni mayúsculas y orden alfabético en español.
 */

/** Minúsculas, sin tildes ni espacios sobrantes («Álvaro » → «alvaro»). */
export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * `true` si todas las palabras de la búsqueda aparecen en alguno de los campos. Una búsqueda
 * vacía lo acepta todo.
 */
export function coincideBusqueda(
  busqueda: string,
  ...campos: readonly (string | number | null | undefined)[]
): boolean {
  const q = normalizarTexto(busqueda);
  if (!q) return true;
  const texto = normalizarTexto(campos.filter((c) => c !== null && c !== undefined).join(' '));
  return q.split(' ').every((palabra) => texto.includes(palabra));
}

const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

/** Comparador alfabético en español (ñ, tildes y números «naturales»). */
export function compararTexto(a: string, b: string): number {
  return collator.compare(a, b);
}
