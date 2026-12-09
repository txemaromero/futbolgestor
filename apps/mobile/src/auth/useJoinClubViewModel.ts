import { useCallback, useState } from 'react';

import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import {
  hasErrors,
  normalizeInvitationCode,
  validatePersonalData,
  type FieldErrors,
  type PersonalDataInput,
} from '../domain/auth/validation';
import { isCodigoInvitacion } from '../domain/ids';
import type { TranslationKey } from '../i18n/types';
import {
  findClubByInvitationCode,
  requestToJoinClub,
  type ClubLookup,
} from '../services/club.service';
import { useSubmit } from '../shared/hooks/useSubmit';

export interface JoinClubViewModel {
  state: {
    code: string;
    codeError?: TranslationKey;
    club: ClubLookup | null;
    nombre: string;
    apellidos: string;
    errors: FieldErrors<keyof PersonalDataInput>;
    formError: TranslationKey | null;
    submitting: boolean;
  };
  actions: {
    setCode: (v: string) => void;
    lookup: () => Promise<void>;
    setNombre: (v: string) => void;
    setApellidos: (v: string) => void;
    submit: () => Promise<void>;
  };
}

/** Unirse con código (§7.1 paso 3): buscar el club por su código y enviar la solicitud. */
export function useJoinClubViewModel(): JoinClubViewModel {
  const { user, profile } = useAuth();
  const { showProfileNotification } = useNotifications();
  const [code, setCodeState] = useState('');
  const [codeError, setCodeError] = useState<TranslationKey | undefined>();
  const [club, setClub] = useState<ClubLookup | null>(null);
  const [nombre, setNombre] = useState(profile?.nombre ?? '');
  const [apellidos, setApellidos] = useState(profile?.apellidos ?? '');
  const [errors, setErrors] = useState<FieldErrors<keyof PersonalDataInput>>({});
  const { submitting, error, run } = useSubmit();

  const setCode = useCallback((value: string) => {
    setCodeState(normalizeInvitationCode(value));
    setCodeError(undefined);
    setClub(null);
  }, []);

  const lookup = useCallback(async () => {
    if (!isCodigoInvitacion(code)) {
      setCodeError('validation.codeInvalid');
      return;
    }
    const result = await run(() => findClubByInvitationCode(code));
    if (!result.ok) return;
    if (!result.value) setCodeError('onboarding.joinClub.notFound');
    setClub(result.value);
  }, [code, run]);

  const submit = useCallback(async () => {
    const validation = validatePersonalData({ nombre, apellidos });
    setErrors(validation);
    if (hasErrors(validation) || !club || !user) return;
    const result = await run(() =>
      requestToJoinClub({
        clubId: club.clubId,
        uid: user.uid,
        email: user.email ?? '',
        nombre,
        apellidos,
      }),
    );
    if (result.ok)
      showProfileNotification({ kind: 'success', messageKey: 'onboarding.joinClub.sent' });
  }, [apellidos, club, nombre, run, showProfileNotification, user]);

  return {
    state: { code, codeError, club, nombre, apellidos, errors, formError: error, submitting },
    actions: {
      setCode,
      lookup,
      setNombre: (v) => {
        setNombre(v);
        setErrors((e) => ({ ...e, nombre: undefined }));
      },
      setApellidos: (v) => {
        setApellidos(v);
        setErrors((e) => ({ ...e, apellidos: undefined }));
      },
      submit,
    },
  };
}
