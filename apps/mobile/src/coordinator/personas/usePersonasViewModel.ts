import { useCallback, useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { hasErrors, type FieldErrors } from '../../domain/auth/validation';
import { esMenor } from '../../domain/coordinador/edad';
import {
  alternarRol,
  datosBasicos,
  datosPrivados,
  filtrarPersonas,
  FILTROS_PERSONAS_VACIOS,
  inputDesdePersona,
  nombreCompleto,
  ordenarPersonas,
  PERSONA_INPUT_VACIO,
  validarPersona,
  type FiltrosPersonas,
  type PersonaField,
  type PersonaInput,
} from '../../domain/coordinador/personas';
import type { Persona, Rol } from '../../models';
import { pickSquareImage, compressAvatar, type ImageSource } from '../../services/media.service';
import {
  actualizarFotoPersona,
  actualizarPersona,
  bloquearPersona,
  crearPersona,
  getDatosPrivados,
  vincularFamiliar,
} from '../../services/personas.service';
import { useAsyncData } from '../../shared/hooks/useAsyncData';
import { useDraft } from '../../shared/hooks/useDraft';
import { useSubmit } from '../../shared/hooks/useSubmit';
import { useGestionNavigation } from '../navigation';
import { useTemporadaSeleccion } from '../TemporadaSeleccion';
import { useCategorias, useEquipos, usePersonas } from '../useClubData';

/** Personas (§8.2): lista con filtros y ficha (datos, privados, roles, foto, vínculos). */

export function usePersonasViewModel() {
  const personas = usePersonas();
  const { temporadaUid } = useTemporadaSeleccion();
  const equipos = useEquipos(temporadaUid);
  const categorias = useCategorias();
  const navigation = useGestionNavigation();
  const [filtros, setFiltros] = useState<FiltrosPersonas>(FILTROS_PERSONAS_VACIOS);
  const lista = useMemo(
    () => filtrarPersonas(personas ?? [], filtros, equipos ?? []),
    [equipos, filtros, personas],
  );
  return {
    state: {
      personas: lista,
      total: personas?.length ?? 0,
      filtros,
      equipos: equipos ?? [],
      categorias: categorias ?? [],
      loading: personas === undefined,
    },
    actions: {
      setFiltro: <K extends keyof FiltrosPersonas>(k: K, v: FiltrosPersonas[K]) =>
        setFiltros((f) => ({ ...f, [k]: v })),
      nueva: () => navigation.navigate('PersonaForm', {}),
      abrir: (uid: string) => navigation.navigate('PersonaForm', { personaUid: uid }),
    },
  };
}

export type TipoVinculo = 'familiares' | 'tutelados';

export function usePersonaFormViewModel(personaUid?: string, hoy: Date = new Date()) {
  const { user } = useAuth();
  const { clubId, club, miembro } = useClub();
  const { showProfileNotification } = useNotifications();
  const navigation = useGestionNavigation();
  const personas = usePersonas();
  const equiposActivos = useEquipos(club?.temporada_activa_uid ?? null);
  const persona = personas?.find((p) => p.uid === personaUid) ?? null;
  const privado = useAsyncData(clubId && personaUid ? `${clubId}/${personaUid}` : null, () =>
    getDatosPrivados(clubId ?? '', personaUid ?? ''),
  );

  const base = useMemo<PersonaInput>(
    () => (persona ? inputDesdePersona(persona, privado.data ?? null) : PERSONA_INPUT_VACIO),
    [persona, privado.data],
  );
  const { form, setField, reset } = useDraft<PersonaInput>(base);
  const [errors, setErrors] = useState<FieldErrors<PersonaField>>({});
  const [confirmarBloqueo, setConfirmarBloqueo] = useState(false);
  const [selector, setSelector] = useState<TipoVinculo | null>(null);
  const { submitting, error, run } = useSubmit();
  const actor = user?.uid ?? '';
  const equipos = useMemo(() => equiposActivos ?? [], [equiposActivos]);

  const set = useCallback(
    <K extends PersonaField>(k: K, v: PersonaInput[K]) => {
      setField(k, v);
      setErrors((e) => ({ ...e, [k]: undefined }));
    },
    [setField],
  );

  const save = useCallback(async () => {
    const validation = validarPersona(form, hoy);
    setErrors(validation);
    if (hasErrors(validation) || !clubId) return;
    const otorgadoPor = persona?.familiares_uids[0] ?? miembro?.persona_uid ?? actor;
    const privadoDatos = datosPrivados(form, {
      otorgadoPor,
      hoy,
      consentimientoPrevio: privado.data?.consentimiento,
    });
    const basicos = datosBasicos(form);
    const result = await run<unknown>(() =>
      persona
        ? actualizarPersona({
            clubId,
            actorUid: actor,
            persona,
            basicos,
            privado: privadoDatos,
            privadoExiste: Boolean(privado.data),
            equiposActivos: equipos,
          })
        : crearPersona({ clubId, actorUid: actor, basicos, privado: privadoDatos }),
    );
    if (result.ok) {
      reset();
      showProfileNotification({ kind: 'success', messageKey: 'coordinador.guardado' });
      if (!persona) navigation.goBack();
    }
  }, [
    actor,
    clubId,
    equipos,
    form,
    hoy,
    miembro,
    navigation,
    persona,
    privado.data,
    reset,
    run,
    showProfileNotification,
  ]);

  const bloquear = useCallback(async () => {
    setConfirmarBloqueo(false);
    if (!persona || !clubId) return;
    const result = await run(() =>
      bloquearPersona({
        clubId,
        actorUid: actor,
        persona,
        bloqueado: !persona.bloqueado,
        equiposActivos: equipos,
      }),
    );
    if (result.ok) {
      showProfileNotification({
        kind: 'success',
        messageKey: persona.bloqueado
          ? 'coordinador.personas.desbloqueada'
          : 'coordinador.personas.bloqueada',
      });
    }
  }, [actor, clubId, equipos, persona, run, showProfileNotification]);

  const cambiarFoto = useCallback(
    async (source: ImageSource) => {
      if (!persona || !clubId) return;
      const picked = await pickSquareImage(source);
      if (picked.status !== 'picked') {
        if (picked.status === 'denied')
          showProfileNotification({ kind: 'warning', messageKey: 'coordinador.fotoDenegada' });
        return;
      }
      const result = await run(async () =>
        actualizarFotoPersona({
          clubId,
          actorUid: actor,
          personaUid: persona.uid,
          localUri: await compressAvatar(picked.uri),
        }),
      );
      if (result.ok)
        showProfileNotification({ kind: 'success', messageKey: 'profile.photoUpdated' });
    },
    [actor, clubId, persona, run, showProfileNotification],
  );

  const porUid = useMemo(() => new Map((personas ?? []).map((p) => [p.uid, p])), [personas]);
  const vincular = useCallback(
    async (tipo: TipoVinculo, otroUid: string) => {
      const otro = porUid.get(otroUid);
      if (!persona || !otro || !clubId) return;
      const [familiar, jugador] = tipo === 'familiares' ? [otro, persona] : [persona, otro];
      const yaVinculado = familiar.tutelados_uids.includes(jugador.uid);
      const result = await run(() =>
        vincularFamiliar({
          clubId,
          actorUid: actor,
          familiar,
          jugador,
          vincular: !yaVinculado,
          equiposActivos: equipos,
        }),
      );
      if (result.ok) {
        showProfileNotification({
          kind: 'success',
          messageKey: yaVinculado
            ? 'coordinador.personas.desvinculado'
            : 'coordinador.personas.vinculado',
        });
      }
    },
    [actor, clubId, equipos, persona, porUid, run, showProfileNotification],
  );

  const candidatos = (rol: Rol, excluir: readonly string[]) =>
    ordenarPersonas(
      (personas ?? []).filter((p) => p.roles.includes(rol) && p.uid !== personaUid),
    ).map((p) => ({
      value: p.uid,
      label: nombreCompleto(p),
      sublabel: excluir.includes(p.uid) ? undefined : p.email,
    }));

  const listado = (uids: readonly string[]) =>
    uids.map((u) => porUid.get(u)).filter((p): p is Persona => Boolean(p));

  return {
    state: {
      loading: Boolean(personaUid) && (personas === undefined || privado.loading),
      editando: Boolean(persona),
      persona,
      form,
      errors,
      formError: error,
      submitting,
      menor: form.fecha_nacimiento ? esMenor(form.fecha_nacimiento, hoy) : false,
      confirmarBloqueo,
      selector,
      familiares: listado(persona?.familiares_uids ?? []),
      tutelados: listado(persona?.tutelados_uids ?? []),
      candidatosFamiliares: candidatos('familiar', persona?.familiares_uids ?? []),
      candidatosTutelados: candidatos('jugador', persona?.tutelados_uids ?? []),
      tieneCuenta: Boolean(persona?.user_uid),
    },
    actions: {
      set,
      toggleRol: (rol: Rol) => set('roles', alternarRol(form.roles, rol)),
      save,
      pedirBloqueo: () => setConfirmarBloqueo(true),
      cancelarBloqueo: () => setConfirmarBloqueo(false),
      bloquear,
      cambiarFoto,
      abrirSelector: (tipo: TipoVinculo) => setSelector(tipo),
      cerrarSelector: () => setSelector(null),
      vincular,
    },
  };
}
