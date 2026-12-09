import { useCallback, useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useNotifications } from '../../contexts/NotificationContext';
import {
  hasErrors,
  validatePersonalData,
  type FieldErrors,
  type PersonalDataInput,
} from '../../domain/auth/validation';
import { useI18n } from '../../i18n';
import type { Language, TranslationKey } from '../../i18n/types';
import type { PreferenciasNotificacion, Tema } from '../../models';
import { compressAvatar, pickSquareImage, type ImageSource } from '../../services/media.service';
import { uploadUserAvatar } from '../../services/storage.service';
import { DEFAULT_NOTIFICATION_PREFS, updateUserProfile } from '../../services/user.service';
import { errorMessageKey, useSubmit } from '../hooks/useSubmit';

type Field = keyof PersonalDataInput;

export interface ProfileViewModel {
  state: {
    email: string;
    fotoUrl: string | null;
    form: Required<PersonalDataInput>;
    errors: FieldErrors<Field>;
    idioma: Language | null;
    tema: Tema;
    notificaciones: PreferenciasNotificacion;
    formError: TranslationKey | null;
    saving: boolean;
    uploadingPhoto: boolean;
  };
  actions: {
    setField: (field: Field, value: string) => void;
    save: () => Promise<void>;
    setIdioma: (idioma: Language | null) => Promise<void>;
    setTema: (tema: Tema) => Promise<void>;
    setNotificacion: (key: keyof PreferenciasNotificacion, value: boolean) => Promise<void>;
    changePhoto: (source: ImageSource) => Promise<void>;
    signOut: () => Promise<void>;
  };
}

/** Perfil (§8.1). Idioma, tema y notificaciones se guardan al momento; los datos, al pulsar Guardar. */
export function useProfileViewModel(): ProfileViewModel {
  const { user, profile, signOut } = useAuth();
  const { t, setPreference } = useI18n();
  const { showProfileNotification } = useNotifications();
  const uid = user?.uid;
  // Borrador de cambios sobre el perfil guardado: lo no editado refleja siempre el perfil
  // (también si cambia desde otro dispositivo) sin copiarlo con un efecto.
  const [draft, setDraft] = useState<Partial<Required<PersonalDataInput>>>({});
  const form = useMemo<Required<PersonalDataInput>>(
    () => ({
      nombre: draft.nombre ?? profile?.nombre ?? '',
      apellidos: draft.apellidos ?? profile?.apellidos ?? '',
      telefono: draft.telefono ?? profile?.telefono ?? '',
    }),
    [draft, profile],
  );
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const { submitting, error, run } = useSubmit();

  const notify = useCallback(
    (messageKey: TranslationKey, kind: 'success' | 'error' = 'success') =>
      showProfileNotification({ kind, messageKey }),
    [showProfileNotification],
  );

  const patch = useCallback(
    async (data: Parameters<typeof updateUserProfile>[1]) => {
      if (!uid) return;
      try {
        await updateUserProfile(uid, data);
      } catch (e) {
        notify(errorMessageKey(e), 'error');
      }
    },
    [notify, uid],
  );

  const save = useCallback(async () => {
    const validation = validatePersonalData(form);
    setErrors(validation);
    if (hasErrors(validation) || !uid) return;
    const result = await run(() =>
      updateUserProfile(uid, {
        nombre: form.nombre.trim(),
        apellidos: form.apellidos.trim(),
        telefono: form.telefono.trim(),
      }),
    );
    if (result.ok) {
      setDraft({});
      notify('profile.saved');
    }
  }, [form, notify, run, uid]);

  const changePhoto = useCallback(
    async (source: ImageSource) => {
      if (!uid || uploadingPhoto) return;
      const picked = await pickSquareImage(source);
      if (picked.status === 'denied') {
        showProfileNotification({
          kind: 'warning',
          messageKey: 'profile.permissionDenied',
          params: {
            source: t(source === 'camera' ? 'profile.sourceCamera' : 'profile.sourceGallery'),
          },
        });
        return;
      }
      if (picked.status !== 'picked') return;
      setUploadingPhoto(true);
      try {
        const compressed = await compressAvatar(picked.uri);
        const url = await uploadUserAvatar(uid, compressed);
        await updateUserProfile(uid, { foto_url: url });
        notify('profile.photoUpdated');
      } catch (e) {
        notify(errorMessageKey(e), 'error');
      } finally {
        setUploadingPhoto(false);
      }
    },
    [notify, showProfileNotification, t, uid, uploadingPhoto],
  );

  // Los perfiles anteriores a una preferencia nueva la tienen activada por defecto.
  const notificaciones = { ...DEFAULT_NOTIFICATION_PREFS, ...profile?.preferencias_notificacion };

  return {
    state: {
      email: profile?.email ?? user?.email ?? '',
      fotoUrl: profile?.foto_url ?? null,
      form,
      errors,
      idioma: profile?.idioma ?? null,
      tema: profile?.tema ?? 'system',
      notificaciones,
      formError: error,
      saving: submitting,
      uploadingPhoto,
    },
    actions: {
      setField: (field, value) => {
        setDraft((d) => ({ ...d, [field]: value }));
        setErrors((e) => ({ ...e, [field]: undefined }));
      },
      save,
      setIdioma: async (idioma) => {
        setPreference(idioma);
        await patch({ idioma });
      },
      setTema: (tema) => patch({ tema }),
      setNotificacion: (key, value) =>
        patch({ preferencias_notificacion: { ...notificaciones, [key]: value } }),
      changePhoto,
      signOut,
    },
  };
}
