import { useCallback, useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import {
  clubDesdeInput,
  conPrenda,
  EQUIPACIONES_POR_DEFECTO,
  inputDesdeClub,
  validarClub,
  type ClubField,
  type ClubInput,
  type Equipaciones,
  type PrendaEquipacion,
} from '../../domain/coordinador/club';
import { hasErrors, type FieldErrors } from '../../domain/auth/validation';
import type { TranslationKey } from '../../i18n/types';
import { ZONA_HORARIA_POR_DEFECTO, type ZonaHorariaClub } from '../../models';
import {
  actualizarClub,
  actualizarEscudo,
  regenerarCodigo,
} from '../../services/club-admin.service';
import { pickSquareImage } from '../../services/media.service';
import { useDraft } from '../../shared/hooks/useDraft';
import { useSubmit } from '../../shared/hooks/useSubmit';

const VACIO: ClubInput = {
  nombre: '',
  nombre_corto: '',
  nif: '',
  email: '',
  telefono: '',
  direccion: '',
  max_jugadores_equipo: '25',
  amarillas_para_sancion: '5',
  partidos_sancion_roja: '1',
  horas_cierre_convocatoria: '0',
  zona_horaria: ZONA_HORARIA_POR_DEFECTO,
  equipaciones: EQUIPACIONES_POR_DEFECTO,
};

export type CampoTexto = Exclude<keyof ClubInput, 'equipaciones' | 'zona_horaria'>;

export interface ClubViewModel {
  state: {
    loading: boolean;
    form: ClubInput;
    errors: FieldErrors<ClubField>;
    formError: TranslationKey | null;
    submitting: boolean;
    codigo: string;
    logoUrl: string | null;
    confirmarCodigo: boolean;
  };
  actions: {
    setField: (field: CampoTexto, value: string) => void;
    setColor: (equipacion: keyof Equipaciones, prenda: PrendaEquipacion, color: string) => void;
    /** Zona horaria de los avisos push (BL-20). */
    setZonaHoraria: (zona: ZonaHorariaClub) => void;
    save: () => Promise<void>;
    cambiarEscudo: () => Promise<void>;
    pedirRegenerar: () => void;
    cancelarRegenerar: () => void;
    regenerar: () => Promise<void>;
  };
}

/** Club e identidad (§8.2): datos, configuración, equipaciones, escudo y código. */
export function useClubViewModel(): ClubViewModel {
  const { user } = useAuth();
  const { club } = useClub();
  const { showProfileNotification } = useNotifications();
  const base = useMemo(() => (club ? inputDesdeClub(club) : VACIO), [club]);
  const { form, setField: setDraftField, reset } = useDraft<ClubInput>(base);
  const [errors, setErrors] = useState<FieldErrors<ClubField>>({});
  const [confirmarCodigo, setConfirmarCodigo] = useState(false);
  const { submitting, error, run } = useSubmit();
  const actor = user?.uid ?? '';

  const setField = useCallback(
    (field: CampoTexto, value: string) => {
      setDraftField(field, value);
      setErrors((e) => ({ ...e, [field]: undefined }));
    },
    [setDraftField],
  );

  const setColor = useCallback(
    (equipacion: keyof Equipaciones, prenda: PrendaEquipacion, color: string) => {
      setDraftField('equipaciones', conPrenda(form.equipaciones, equipacion, prenda, color));
      setErrors((e) => ({ ...e, equipaciones: undefined }));
    },
    [form.equipaciones, setDraftField],
  );

  const setZonaHoraria = useCallback(
    (zona: ZonaHorariaClub) => setDraftField('zona_horaria', zona),
    [setDraftField],
  );

  const save = useCallback(async () => {
    const validation = validarClub(form);
    setErrors(validation);
    if (hasErrors(validation) || !club) return;
    const result = await run(() =>
      actualizarClub({ club, cambios: clubDesdeInput(form), actorUid: actor }),
    );
    if (result.ok) {
      reset();
      showProfileNotification({ kind: 'success', messageKey: 'coordinador.guardado' });
    }
  }, [actor, club, form, reset, run, showProfileNotification]);

  const cambiarEscudo = useCallback(async () => {
    if (!club) return;
    const picked = await pickSquareImage('library');
    if (picked.status !== 'picked') {
      if (picked.status === 'denied') {
        showProfileNotification({ kind: 'warning', messageKey: 'coordinador.fotoDenegada' });
      }
      return;
    }
    const result = await run(() =>
      actualizarEscudo({ clubId: club.uid, localUri: picked.uri, actorUid: actor }),
    );
    if (result.ok)
      showProfileNotification({ kind: 'success', messageKey: 'coordinador.club.escudoGuardado' });
  }, [actor, club, run, showProfileNotification]);

  const regenerar = useCallback(async () => {
    if (!club) return;
    const result = await run(() => regenerarCodigo({ club, actorUid: actor }));
    setConfirmarCodigo(false);
    if (result.ok) {
      showProfileNotification({
        kind: 'success',
        messageKey: 'coordinador.club.codigoRegenerado',
        params: { codigo: result.value },
      });
    }
  }, [actor, club, run, showProfileNotification]);

  return {
    state: {
      loading: club === undefined,
      form,
      errors,
      formError: error,
      submitting,
      codigo: club?.codigo_invitacion ?? '',
      logoUrl: club?.logo_url ?? null,
      confirmarCodigo,
    },
    actions: {
      setField,
      setColor,
      setZonaHoraria,
      save,
      cambiarEscudo,
      pedirRegenerar: () => setConfirmarCodigo(true),
      cancelarRegenerar: () => setConfirmarCodigo(false),
      regenerar,
    },
  };
}
