import { useNavigation } from '@react-navigation/native';
import { useCallback, useState } from 'react';

import { useAuth } from '../contexts/AuthContext';
import {
  hasErrors,
  validateLogin,
  type FieldErrors,
  type LoginInput,
} from '../domain/auth/validation';
import type { TranslationKey } from '../i18n/types';
import type { RootNavigation } from '../navigation/types';
import { isOnline } from '../services/connectivity.service';
import { useSubmit } from '../shared/hooks/useSubmit';

export interface LoginViewModel {
  state: {
    email: string;
    password: string;
    errors: FieldErrors<keyof LoginInput>;
    formError: TranslationKey | null;
    submitting: boolean;
  };
  actions: {
    setEmail: (value: string) => void;
    setPassword: (value: string) => void;
    submit: () => Promise<void>;
    goToRegister: () => void;
    goToForgotPassword: () => void;
  };
}

/** Login (§8.1): validación inline, email normalizado y aviso de primer login sin conexión. */
export function useLoginViewModel(): LoginViewModel {
  const navigation = useNavigation<RootNavigation>();
  const { signIn } = useAuth();
  const [email, setEmailState] = useState('');
  const [password, setPasswordState] = useState('');
  const [errors, setErrors] = useState<FieldErrors<keyof LoginInput>>({});
  const { submitting, error, setError, run } = useSubmit();

  const setEmail = useCallback((value: string) => {
    setEmailState(value);
    setErrors((e) => ({ ...e, email: undefined }));
  }, []);
  const setPassword = useCallback((value: string) => {
    setPasswordState(value);
    setErrors((e) => ({ ...e, password: undefined }));
  }, []);

  const submit = useCallback(async () => {
    const validation = validateLogin({ email, password });
    setErrors(validation);
    if (hasErrors(validation)) return;
    if (!(await isOnline())) {
      setError('auth.errors.offlineFirstLogin');
      return;
    }
    await run(() => signIn(email, password));
  }, [email, password, run, setError, signIn]);

  return {
    state: { email, password, errors, formError: error, submitting },
    actions: {
      setEmail,
      setPassword,
      submit,
      goToRegister: () => navigation.navigate('Register'),
      goToForgotPassword: () => navigation.navigate('ForgotPassword'),
    },
  };
}
