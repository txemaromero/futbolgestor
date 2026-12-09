import { useCallback, useRef, useState } from 'react';

import { useConnectivity } from '../../contexts/ConnectivityContext';
import { isAppError } from '../../domain/errors';
import type { TranslationKey } from '../../i18n/types';

/** Clave i18n de cualquier error: la de un `AppError` o el mensaje genérico. */
export function errorMessageKey(error: unknown): TranslationKey {
  return isAppError(error) ? error.messageKey : 'errors.unknown';
}

/**
 * Ejecuta una acción del ViewModel con estado `submitting` (deshabilita los botones) y un
 * candado contra dobles pulsaciones (§5 idempotencia, CL-03). Los errores se guardan como
 * clave i18n para mostrarlos en el formulario.
 *
 * Sin conexión, la acción no se intenta y se avisa de que necesita internet (§13): solo las
 * operaciones de la cola offline pasan `sinConexion` (ADR-0065).
 */
export function useSubmit() {
  const { online } = useConnectivity();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<TranslationKey | null>(null);
  const busy = useRef(false);

  const run = useCallback(
    async <T>(
      action: () => Promise<T>,
      opciones: { sinConexion?: boolean } = {},
    ): Promise<{ ok: true; value: T } | { ok: false }> => {
      if (busy.current) return { ok: false };
      if (!online && !opciones.sinConexion) {
        setError('offline.requiereConexion');
        return { ok: false };
      }
      busy.current = true;
      setSubmitting(true);
      setError(null);
      try {
        return { ok: true, value: await action() };
      } catch (e) {
        setError(errorMessageKey(e));
        return { ok: false };
      } finally {
        busy.current = false;
        setSubmitting(false);
      }
    },
    [online],
  );

  return { submitting, error, setError, run };
}
