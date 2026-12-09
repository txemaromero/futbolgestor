import { useNavigation } from '@react-navigation/native';
import { useCallback, useState } from 'react';

import { useAuth } from '../contexts/AuthContext';
import {
  hasErrors,
  validatePersonalData,
  type FieldErrors,
  type PersonalDataInput,
} from '../domain/auth/validation';
import type { TranslationKey } from '../i18n/types';
import type { RootNavigation, TipoLegal } from '../navigation/types';
import { updateUserProfile } from '../services/user.service';
import { useSubmit } from '../shared/hooks/useSubmit';

type Field = keyof PersonalDataInput;

export interface ProfileCompletionViewModel {
  state: Required<PersonalDataInput> & {
    accepted: boolean;
    errors: FieldErrors<Field | 'accepted'>;
    formError: TranslationKey | null;
    submitting: boolean;
  };
  actions: {
    setField: (field: Field, value: string) => void;
    toggleAccepted: () => void;
    submit: () => Promise<void>;
    /** Abre la política de privacidad o los términos (§14). */
    abrirLegal: (tipo: TipoLegal) => void;
  };
}

/**
 * Completar perfil (§8.1 `ProfileCompletion`): datos básicos y aceptación de la política de
 * privacidad y los términos (§14 RGPD). Marca `perfil_completo`.
 */
export function useProfileCompletionViewModel(): ProfileCompletionViewModel {
  const { user, profile } = useAuth();
  const navigation = useNavigation<RootNavigation>();
  const [form, setForm] = useState<Required<PersonalDataInput>>({
    nombre: profile?.nombre ?? '',
    apellidos: profile?.apellidos ?? '',
    telefono: profile?.telefono ?? '',
  });
  const [accepted, setAccepted] = useState(false);
  const [errors, setErrors] = useState<FieldErrors<Field | 'accepted'>>({});
  const { submitting, error, run } = useSubmit();

  const setField = useCallback((field: Field, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  }, []);

  const submit = useCallback(async () => {
    const validation: FieldErrors<Field | 'accepted'> = validatePersonalData(form);
    if (!accepted) validation.accepted = 'validation.acceptRequired';
    setErrors(validation);
    if (hasErrors(validation) || !user) return;
    const telefono = form.telefono.trim();
    await run(() =>
      updateUserProfile(user.uid, {
        nombre: form.nombre.trim(),
        apellidos: form.apellidos.trim(),
        ...(telefono ? { telefono } : {}),
        perfil_completo: true,
      }),
    );
  }, [accepted, form, run, user]);

  return {
    state: { ...form, accepted, errors, formError: error, submitting },
    actions: {
      setField,
      toggleAccepted: () => {
        setAccepted((a) => !a);
        setErrors((e) => ({ ...e, accepted: undefined }));
      },
      submit,
      abrirLegal: (tipo) => navigation.navigate('Legal', { tipo }),
    },
  };
}
