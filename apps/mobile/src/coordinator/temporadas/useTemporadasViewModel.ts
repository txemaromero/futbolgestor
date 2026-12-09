import { useCallback, useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { hasErrors, type FieldErrors } from '../../domain/auth/validation';
import {
  sugerirTemporada,
  temporadaAnterior,
  validarCopia,
  validarTemporada,
  type TemporadaField,
  type TemporadaInput,
} from '../../domain/coordinador/temporadas';
import type { TranslationKey } from '../../i18n/types';
import type { Temporada } from '../../models';
import {
  activarTemporada,
  actualizarTemporada,
  cerrarTemporada,
  copiarEstructura,
  crearTemporada,
} from '../../services/estructura.service';
import { useDraft } from '../../shared/hooks/useDraft';
import { useSubmit } from '../../shared/hooks/useSubmit';
import { useGestionNavigation } from '../navigation';
import { useTemporadaSeleccion } from '../TemporadaSeleccion';

// ---------------------------------------------------------------------------------------
// Lista: activar (transacción) y cerrar (solo lectura)
// ---------------------------------------------------------------------------------------

export type AccionTemporada = { tipo: 'activar' | 'cerrar'; temporada: Temporada };

export function useTemporadasViewModel() {
  const { user } = useAuth();
  const { clubId, club } = useClub();
  const { showProfileNotification } = useNotifications();
  const navigation = useGestionNavigation();
  const { temporadas } = useTemporadaSeleccion();
  const [pendiente, setPendiente] = useState<AccionTemporada | null>(null);
  const { submitting, error, run } = useSubmit();

  const confirmar = useCallback(async () => {
    if (!pendiente || !clubId || !user) return;
    const { tipo, temporada } = pendiente;
    const result = await run(() =>
      tipo === 'activar'
        ? activarTemporada(clubId, temporada.uid, user.uid)
        : cerrarTemporada(clubId, temporada.uid, user.uid),
    );
    setPendiente(null);
    if (result.ok) {
      showProfileNotification({
        kind: 'success',
        messageKey:
          tipo === 'activar' ? 'coordinador.temporadas.activada' : 'coordinador.temporadas.cerrada',
        params: { nombre: temporada.nombre },
      });
    }
  }, [clubId, pendiente, run, showProfileNotification, user]);

  return {
    state: {
      temporadas,
      loading: temporadas === undefined,
      activaUid: club?.temporada_activa_uid ?? null,
      pendiente,
      submitting,
      error,
    },
    actions: {
      nueva: () => navigation.navigate('TemporadaForm', {}),
      editar: (uid: string) => navigation.navigate('TemporadaForm', { temporadaUid: uid }),
      copiar: () => navigation.navigate('CopiarEstructura'),
      pedir: (accion: AccionTemporada) => setPendiente(accion),
      cancelar: () => setPendiente(null),
      confirmar,
    },
  };
}

// ---------------------------------------------------------------------------------------
// Formulario
// ---------------------------------------------------------------------------------------

export function useTemporadaFormViewModel(temporadaUid?: string) {
  const { user } = useAuth();
  const { clubId } = useClub();
  const { showProfileNotification } = useNotifications();
  const navigation = useGestionNavigation();
  const { temporadas } = useTemporadaSeleccion();
  const existente = temporadas?.find((t) => t.uid === temporadaUid) ?? null;
  const base = useMemo<TemporadaInput>(() => {
    if (existente) {
      return {
        nombre: existente.nombre,
        fecha_inicio: existente.fecha_inicio,
        fecha_fin: existente.fecha_fin,
      };
    }
    return sugerirTemporada(temporadas ?? [], new Date());
  }, [existente, temporadas]);
  const { form, setField } = useDraft<TemporadaInput>(base);
  const [errors, setErrors] = useState<FieldErrors<TemporadaField>>({});
  const { submitting, error, run } = useSubmit();

  const set = useCallback(
    <K extends TemporadaField>(field: K, value: TemporadaInput[K]) => {
      setField(field, value);
      setErrors((e) => ({ ...e, [field]: undefined }));
    },
    [setField],
  );

  const save = useCallback(async () => {
    const validation = validarTemporada(form, temporadas ?? [], temporadaUid);
    setErrors(validation);
    if (hasErrors(validation) || !clubId || !user || !form.fecha_inicio || !form.fecha_fin) return;
    const datos = {
      nombre: form.nombre,
      fecha_inicio: form.fecha_inicio,
      fecha_fin: form.fecha_fin,
    };
    const result = await run<unknown>(() =>
      temporadaUid
        ? actualizarTemporada(clubId, temporadaUid, datos, user.uid)
        : crearTemporada(clubId, datos, user.uid),
    );
    if (result.ok) {
      showProfileNotification({ kind: 'success', messageKey: 'coordinador.guardado' });
      navigation.goBack();
    }
  }, [clubId, form, navigation, run, showProfileNotification, temporadaUid, temporadas, user]);

  return {
    state: {
      form,
      errors,
      formError: error as TranslationKey | null,
      submitting,
      editando: Boolean(temporadaUid),
      soloLectura: existente?.estado === 'cerrada',
    },
    actions: { set, save },
  };
}

// ---------------------------------------------------------------------------------------
// Asistente «Copiar estructura a nueva temporada»
// ---------------------------------------------------------------------------------------

export function useCopiarEstructuraViewModel() {
  const { user } = useAuth();
  const { clubId, club } = useClub();
  const { showProfileNotification } = useNotifications();
  const navigation = useGestionNavigation();
  const { temporadas } = useTemporadaSeleccion();
  const lista = useMemo(() => temporadas ?? [], [temporadas]);

  // Propuesta: de la más reciente con estructura (anterior a la destino) a la más nueva abierta.
  const propuesta = useMemo(() => {
    const destino = lista.find((t) => t.estado === 'abierta') ?? null;
    const origen = destino ? temporadaAnterior(lista, destino) : null;
    return { origen: origen?.uid ?? null, destino: destino?.uid ?? null };
  }, [lista]);
  const { form, setField } = useDraft<{
    origen: string | null;
    destino: string | null;
    incluirStaff: boolean;
  }>(useMemo(() => ({ ...propuesta, incluirStaff: true }), [propuesta]));
  const { submitting, error, run } = useSubmit();
  const origen = lista.find((t) => t.uid === form.origen) ?? null;
  const destino = lista.find((t) => t.uid === form.destino) ?? null;
  const problema = validarCopia(origen, destino);

  const copiar = useCallback(async () => {
    if (!clubId || !user || !origen || !destino || problema) return;
    const result = await run(() =>
      copiarEstructura({
        clubId,
        origen,
        destino,
        incluirStaff: form.incluirStaff,
        esDestinoActiva: club?.temporada_activa_uid === destino.uid,
        actorUid: user.uid,
      }),
    );
    if (result.ok) {
      showProfileNotification({
        kind: 'success',
        messageKey: 'coordinador.copia.hecha',
        params: { equipos: result.value.equipos, divisiones: result.value.divisiones },
      });
      navigation.goBack();
    }
  }, [
    club,
    clubId,
    destino,
    form.incluirStaff,
    navigation,
    origen,
    problema,
    run,
    showProfileNotification,
    user,
  ]);

  return {
    state: {
      temporadas: lista,
      form,
      problema,
      puedeCopiar: Boolean(origen && destino && !problema),
      submitting,
      error,
    },
    actions: {
      setOrigen: (uid: string | null) => setField('origen', uid),
      setDestino: (uid: string | null) => setField('destino', uid),
      setIncluirStaff: (v: boolean) => setField('incluirStaff', v),
      copiar,
    },
  };
}
