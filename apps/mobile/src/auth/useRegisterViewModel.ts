import { useNavigation } from '@react-navigation/native';
import { useCallback, useMemo, useState } from 'react';

import { useAuth } from '../contexts/AuthContext';
import {
  hasErrors,
  passwordIssues,
  validateRegister,
  type FieldErrors,
  type PasswordRule,
  type RegisterField,
  type RegisterInput,
} from '../domain/auth/validation';
import type { TranslationKey } from '../i18n/types';
import type { RootNavigation } from '../navigation/types';
import { useSubmit } from '../shared/hooks/useSubmit';

export interface RegisterViewModel {
  state: RegisterInput & {
    errors: FieldErrors<RegisterField>;
    unmetPasswordRules: PasswordRule[];
    formError: TranslationKey | null;
    submitting: boolean;
  };
  actions: {
    setField: (field: RegisterField, value: string) => void;
    submit: () => Promise<void>;
    goToLogin: () => void;
  };
}

/** Registro (§8.1): email repetido, contraseña robusta repetida y validación inline. */
export function useRegisterViewModel(): RegisterViewModel {
  const navigation = useNavigation<RootNavigation>();
  const { signUp } = useAuth();
  const [form, setForm] = useState<RegisterInput>({
    email: '',
    emailRepeat: '',
    password: '',
    passwordRepeat: '',
  });
  const [errors, setErrors] = useState<FieldErrors<RegisterField>>({});
  const { submitting, error, run } = useSubmit();

  const setField = useCallback((field: RegisterField, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  }, []);

  const unmetPasswordRules = useMemo(() => passwordIssues(form.password), [form.password]);

  const submit = useCallback(async () => {
    const validation = validateRegister(form);
    setErrors(validation);
    if (hasErrors(validation)) return;
    await run(() => signUp(form.email, form.password));
  }, [form, run, signUp]);

  return {
    state: { ...form, errors, unmetPasswordRules, formError: error, submitting },
    actions: { setField, submit, goToLogin: () => navigation.navigate('Login') },
  };
}
