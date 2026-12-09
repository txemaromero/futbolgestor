import { useCallback, useState } from 'react';

import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import {
  hasErrors,
  validateCreateClub,
  type CreateClubInput,
  type FieldErrors,
} from '../domain/auth/validation';
import type { TranslationKey } from '../i18n/types';
import { createClub } from '../services/club.service';
import { useSubmit } from '../shared/hooks/useSubmit';

type Field = keyof CreateClubInput;

export interface CreateClubViewModel {
  state: CreateClubInput & {
    errors: FieldErrors<Field>;
    formError: TranslationKey | null;
    submitting: boolean;
  };
  actions: { setField: (field: Field, value: string) => void; submit: () => Promise<void> };
}

/**
 * Crear club (§7.1 paso 2): el usuario queda como coordinador. Al terminar, el perfil apunta
 * al club nuevo y la navegación pasa sola al panel.
 */
export function useCreateClubViewModel(): CreateClubViewModel {
  const { user, profile } = useAuth();
  const { showProfileNotification } = useNotifications();
  const [form, setForm] = useState<CreateClubInput>({
    clubNombre: '',
    clubNombreCorto: '',
    nombre: profile?.nombre ?? '',
    apellidos: profile?.apellidos ?? '',
  });
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const { submitting, error, run } = useSubmit();

  const setField = useCallback((field: Field, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  }, []);

  const submit = useCallback(async () => {
    const validation = validateCreateClub(form);
    setErrors(validation);
    if (hasErrors(validation) || !user) return;
    const result = await run(() => createClub({ ...form, uid: user.uid, email: user.email ?? '' }));
    if (result.ok)
      showProfileNotification({ kind: 'success', messageKey: 'onboarding.createClub.success' });
  }, [form, run, showProfileNotification, user]);

  return {
    state: { ...form, errors, formError: error, submitting },
    actions: { setField, submit },
  };
}
