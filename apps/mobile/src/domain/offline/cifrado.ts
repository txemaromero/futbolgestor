/**
 * Formato de lo que se guarda cifrado en el dispositivo (caché y cola offline, BL-22,
 * ADR-0075). El cifrado (AES-GCM) lo hace `almacen-seguro.service`; aquí está lo puro:
 * - el texto se cifra como bytes UTF-8 (`aUtf8` / `deUtf8`, sin depender de que el motor de
 *   JavaScript tenga `TextEncoder` y `TextDecoder`);
 * - el valor guardado es `fgc1:` seguido del base64 de nonce, texto cifrado y etiqueta. Lo que
 *   no lleva la marca no se ha cifrado aquí y no se lee.
 */

export const MARCA_CIFRADO = 'fgc1:';

export function envolver(base64: string): string {
  return MARCA_CIFRADO + base64;
}

/** El base64 de un valor cifrado; `null` si el valor no lleva la marca. */
export function desenvolver(valor: string): string | null {
  return valor.startsWith(MARCA_CIFRADO) ? valor.slice(MARCA_CIFRADO.length) : null;
}

const REEMPLAZO = 0xfffd;

/** Texto a bytes UTF-8 (un sustituto suelto se codifica como U+FFFD, igual que `TextEncoder`). */
export function aUtf8(texto: string): Uint8Array {
  const bytes = new Uint8Array(texto.length * 3);
  let n = 0;
  for (let i = 0; i < texto.length; i++) {
    let c = texto.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const siguiente = i + 1 < texto.length ? texto.charCodeAt(i + 1) : 0;
      if (siguiente >= 0xdc00 && siguiente <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (siguiente - 0xdc00);
        i++;
      } else c = REEMPLAZO;
    } else if (c >= 0xdc00 && c <= 0xdfff) c = REEMPLAZO;

    if (c < 0x80) bytes[n++] = c;
    else if (c < 0x800) {
      bytes[n++] = 0xc0 | (c >> 6);
      bytes[n++] = 0x80 | (c & 0x3f);
    } else if (c < 0x10000) {
      bytes[n++] = 0xe0 | (c >> 12);
      bytes[n++] = 0x80 | ((c >> 6) & 0x3f);
      bytes[n++] = 0x80 | (c & 0x3f);
    } else {
      bytes[n++] = 0xf0 | (c >> 18);
      bytes[n++] = 0x80 | ((c >> 12) & 0x3f);
      bytes[n++] = 0x80 | ((c >> 6) & 0x3f);
      bytes[n++] = 0x80 | (c & 0x3f);
    }
  }
  return bytes.slice(0, n);
}

const BLOQUE = 4096;

/** Bytes UTF-8 a texto; una secuencia no válida se lee como U+FFFD. */
export function deUtf8(bytes: Uint8Array): string {
  const unidades = new Uint16Array(bytes.length);
  let n = 0;
  let i = 0;
  const continuacion = (k: number) => k < bytes.length && (bytes[k]! & 0xc0) === 0x80;
  while (i < bytes.length) {
    const b = bytes[i]!;
    let c = REEMPLAZO;
    let largo = 1;
    if (b < 0x80) c = b;
    else if (b >= 0xc2 && b <= 0xdf && continuacion(i + 1)) {
      c = ((b & 0x1f) << 6) | (bytes[i + 1]! & 0x3f);
      largo = 2;
    } else if (b >= 0xe0 && b <= 0xef && continuacion(i + 1) && continuacion(i + 2)) {
      const v = ((b & 0x0f) << 12) | ((bytes[i + 1]! & 0x3f) << 6) | (bytes[i + 2]! & 0x3f);
      if (v >= 0x800 && (v < 0xd800 || v > 0xdfff)) c = v;
      largo = 3;
    } else if (
      b >= 0xf0 &&
      b <= 0xf4 &&
      continuacion(i + 1) &&
      continuacion(i + 2) &&
      continuacion(i + 3)
    ) {
      const v =
        ((b & 0x07) << 18) |
        ((bytes[i + 1]! & 0x3f) << 12) |
        ((bytes[i + 2]! & 0x3f) << 6) |
        (bytes[i + 3]! & 0x3f);
      if (v >= 0x10000 && v <= 0x10ffff) c = v;
      largo = 4;
    }
    i += largo;
    if (c >= 0x10000) {
      unidades[n++] = 0xd800 + ((c - 0x10000) >> 10);
      unidades[n++] = 0xdc00 + ((c - 0x10000) & 0x3ff);
    } else unidades[n++] = c;
  }
  let texto = '';
  for (let k = 0; k < n; k += BLOQUE) {
    texto += String.fromCharCode(...unidades.subarray(k, Math.min(k + BLOQUE, n)));
  }
  return texto;
}
