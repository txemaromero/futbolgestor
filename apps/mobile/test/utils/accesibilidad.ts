import { StyleSheet } from 'react-native';

import { touchTarget } from '../../src/ui/tokens';

/**
 * Auditoría de accesibilidad de lo renderizado (§10, Fase 12). `vitest.setup.ts` la ejecuta al
 * final de cada test sobre la pantalla que quede montada, así que cubre todas las pantallas y
 * estados que ya recorren los tests:
 * - área táctil: alto (y ancho, si es fijo) ≥ 44 px, contando el `hitSlop`;
 * - cada elemento pulsable tiene rol y nombre accesible (etiqueta o texto);
 * - cada campo de texto tiene etiqueta accesible.
 */

interface Nodo {
  type: unknown;
  props: Record<string, unknown>;
  children: (Nodo | string)[];
}

export interface Infraccion {
  elemento: string;
  problema: string;
}

const numero = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);

function holgura(hitSlop: unknown, eje: 'alto' | 'ancho'): number {
  if (typeof hitSlop === 'number') return hitSlop * 2;
  if (hitSlop && typeof hitSlop === 'object') {
    const h = hitSlop as Record<string, number | undefined>;
    return eje === 'alto' ? (h.top ?? 0) + (h.bottom ?? 0) : (h.left ?? 0) + (h.right ?? 0);
  }
  return 0;
}

function textoDe(nodo: Nodo | string): string {
  if (typeof nodo === 'string') return nodo;
  if (nodo.props.accessibilityElementsHidden === true) return '';
  return nodo.children.map(textoDe).join('');
}

function nombre(props: Record<string, unknown>, texto: string): string {
  const id = props.testID ?? props.accessibilityLabel;
  return typeof id === 'string' ? id : texto.trim().slice(0, 40) || '(sin nombre)';
}

export function auditarAccesibilidad(raiz: Nodo): Infraccion[] {
  const infracciones: Infraccion[] = [];
  const visitar = (nodo: Nodo | string) => {
    if (typeof nodo === 'string') return;
    const { props } = nodo;
    if (typeof props.onStartShouldSetResponder === 'function') {
      const texto = textoDe(nodo);
      const elemento = nombre(props, texto);
      const estilo = (StyleSheet.flatten(props.style as never) ?? {}) as Record<string, unknown>;
      const alto = numero(estilo.minHeight) ?? numero(estilo.height);
      const ancho = numero(estilo.minWidth) ?? numero(estilo.width);
      if (alto === undefined) {
        infracciones.push({ elemento, problema: 'sin alto mínimo' });
      } else if (alto + holgura(props.hitSlop, 'alto') < touchTarget.min) {
        infracciones.push({ elemento, problema: `alto ${alto} < ${touchTarget.min}` });
      }
      if (ancho !== undefined && ancho + holgura(props.hitSlop, 'ancho') < touchTarget.min) {
        infracciones.push({ elemento, problema: `ancho ${ancho} < ${touchTarget.min}` });
      }
      if (!props.accessibilityRole && !props.role) {
        infracciones.push({ elemento, problema: 'sin rol accesible' });
      }
      if (!props.accessibilityLabel && !texto.trim()) {
        infracciones.push({ elemento, problema: 'sin nombre accesible' });
      }
    }
    if (nodo.type === 'TextInput' && !props.accessibilityLabel && !props.placeholder) {
      infracciones.push({ elemento: nombre(props, ''), problema: 'campo sin etiqueta' });
    }
    nodo.children.forEach(visitar);
  };
  visitar(raiz);
  return infracciones;
}
