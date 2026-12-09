import { useEffect, useState } from 'react';

import type { Loadable } from '../../domain/auth/session';

/**
 * Suscripción en tiempo real identificada por una clave (§5). Devuelve:
 * - `null` si no hay clave (nada que escuchar);
 * - `undefined` mientras llega el primer valor de esa clave;
 * - el último valor recibido (o `null` si no existe o no es legible).
 *
 * El valor se guarda junto a su clave, así que al cambiar de clave se vuelve a «cargando» sin
 * reiniciar estado dentro del efecto. El efecto cancela la suscripción anterior.
 */
export function useSubscription<T>(
  key: string | null,
  subscribe: (key: string, onData: (value: T | null) => void, onError: () => void) => () => void,
): Loadable<T> {
  const [snapshot, setSnapshot] = useState<{ key: string; value: T | null } | null>(null);

  useEffect(() => {
    if (!key) return undefined;
    return subscribe(
      key,
      (value) => setSnapshot({ key, value }),
      () => setSnapshot({ key, value: null }),
    );
    // La suscripción depende solo de la clave; `subscribe` se redefine en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!key) return null;
  return snapshot && snapshot.key === key ? snapshot.value : undefined;
}
