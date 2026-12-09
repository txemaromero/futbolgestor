import { useCallback, useEffect, useState } from 'react';

import type { TranslationKey } from '../../i18n/types';
import { errorMessageKey } from './useSubmit';

interface Snapshot<T> {
  key: string;
  data?: T;
  error?: TranslationKey;
}

/**
 * Carga puntual identificada por una clave (como `useSubscription`, pero con una promesa):
 * se repite al cambiar la clave o al llamar a `reload`. El resultado se guarda junto a su clave,
 * sin reiniciar estado dentro del efecto.
 */
export function useAsyncData<T>(key: string | null, load: (key: string) => Promise<T>) {
  const [nonce, setNonce] = useState(0);
  const fullKey = key === null ? null : `${key}#${nonce}`;
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null);

  useEffect(() => {
    if (!fullKey || key === null) return undefined;
    let vigente = true;
    load(key).then(
      (data) => {
        if (vigente) setSnapshot({ key: fullKey, data });
      },
      (error: unknown) => {
        if (vigente) setSnapshot({ key: fullKey, error: errorMessageKey(error) });
      },
    );
    return () => {
      vigente = false;
    };
    // La carga depende solo de la clave; `load` se redefine en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullKey]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const current = snapshot && snapshot.key === fullKey ? snapshot : null;
  return {
    data: current?.data,
    error: current?.error ?? null,
    loading: fullKey !== null && current === null,
    reload,
  };
}
