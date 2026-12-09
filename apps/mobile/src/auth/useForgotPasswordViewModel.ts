import { useNavigation } from '@react-navigation/native';
import { useCallback, useState } from 'react';

import { validateEmailOnly } from '../domain/auth/validation';
import type { TranslationKey } from '../i18n/types';
import type { RootNavigation } from '../navigation/types';
import { requestPasswordReset } from '../services/auth.service';
import { useSubmit } from '../shared/hooks/useSubmit';

export interface ForgotPasswordViewModel {
  state: {
    email: string;
    emailError?: TranslationKey;
    sent: boolean;
    formError: TranslationKey | null;
    submitting: boolean;
  };
  actions: { setEmail: (v: string) => void; submit: () => Promise<void>; goBack: () => void };
}

/** Recuperar contraseña (§8.1) con mensaje neutro: no revela si el email existe. */
export function useForgotPasswordViewModel(): ForgotPasswordViewModel {
  const navigation = useNavigation<RootNavigation>();
  const [email, setEmailState] = useState('');
  const [emailError, setEmailError] = useState<TranslationKey | undefined>();
  const [sent, setSent] = useState(false);
  const { submitting, error, run } = useSubmit();

  const setEmail = useCallback((value: string) => {
    setEmailState(value);
    setEmailError(undefined);
  }, []);

  const submit = useCallback(async () => {
    const validation = validateEmailOnly(email);
    setEmailError(validation.email);
    if (validation.email) return;
    const result = await run(() => requestPasswordReset(email));
    if (result.ok) setSent(true);
  }, [email, run]);

  return {
    state: { email, emailError, sent, formError: error, submitting },
    actions: { setEmail, submit, goBack: () => navigation.goBack() },
  };
}
