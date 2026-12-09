/**
 * Serialización a texto para AsyncStorage (caché y cola offline, §13): JSON que conserva las
 * fechas (`Date`), que JSON convertiría en cadenas.
 */

const MARCA = '__fecha';

export function serializar(valor: unknown): string {
  return JSON.stringify(valor, function (this: Record<string, unknown>, clave, v: unknown) {
    const original = this[clave];
    if (original instanceof Date) {
      return Number.isNaN(original.getTime()) ? null : { [MARCA]: original.toISOString() };
    }
    return v;
  });
}

function esFecha(v: unknown): v is Record<typeof MARCA, string> {
  return (
    typeof v === 'object' &&
    v !== null &&
    Object.keys(v).length === 1 &&
    typeof (v as Record<string, unknown>)[MARCA] === 'string'
  );
}

/** Lo contrario de `serializar`; `undefined` si el texto no es JSON válido. */
export function deserializar<T>(texto: string | null | undefined): T | undefined {
  if (!texto) return undefined;
  try {
    return JSON.parse(texto, (_clave, v: unknown) => (esFecha(v) ? new Date(v[MARCA]) : v)) as T;
  } catch {
    return undefined;
  }
}
