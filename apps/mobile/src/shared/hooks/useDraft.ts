import { useCallback, useMemo, useState } from 'react';

/**
 * Formulario como «borrador» sobre unos valores base (la entidad cargada o los valores por
 * defecto): los cambios del usuario se guardan aparte y se superponen. Así no hace falta
 * copiar la entidad al estado dentro de un efecto cuando llega de Firestore (react-hooks 7).
 * `base` debe estar memorizado.
 */
export function useDraft<T extends object>(base: T) {
  const [draft, setDraft] = useState<Partial<T>>({});
  const form = useMemo<T>(() => ({ ...base, ...draft }), [base, draft]);
  const setField = useCallback(<K extends keyof T>(field: K, value: T[K]) => {
    setDraft((d) => ({ ...d, [field]: value }));
  }, []);
  const reset = useCallback(() => setDraft({}), []);
  return { form, setField, reset, dirty: Object.keys(draft).length > 0 };
}
