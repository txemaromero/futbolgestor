import { useCallback, useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { hasErrors, type FieldErrors } from '../../domain/auth/validation';
import { limitePlantilla } from '../../domain/coordinador/asignacion';
import {
  ordenarCategorias,
  ordenarEquipos,
  parseEntero,
  validarEquipo,
  type EquipoField,
  type EquipoInput,
} from '../../domain/coordinador/estructura';
import { nombreCompleto } from '../../domain/coordinador/personas';
import type { Equipo } from '../../models';
import {
  actualizarEquipo,
  crearEquipo,
  eliminarEquipo,
  type EquipoBasico,
} from '../../services/equipos.service';
import { useDraft } from '../../shared/hooks/useDraft';
import { useSubmit } from '../../shared/hooks/useSubmit';
import { useGestionNavigation } from '../navigation';
import { useTemporadaSeleccion } from '../TemporadaSeleccion';
import { useCategorias, useDivisiones, useEquipos, usePersonas, useSistemas } from '../useClubData';

/** Equipos (§8.2): lista por categoría, alta/edición y ficha con plantilla y staff. */

export function useEquiposViewModel() {
  const { temporadaUid, editable } = useTemporadaSeleccion();
  const equipos = useEquipos(temporadaUid);
  const categorias = useCategorias();
  const navigation = useGestionNavigation();
  const grupos = useMemo(() => {
    const cats = ordenarCategorias(categorias ?? []);
    const lista = ordenarEquipos(equipos ?? [], cats);
    return [
      ...cats.map((c) => ({
        categoria: c.nombre,
        uid: c.uid,
        equipos: lista.filter((e) => e.categoria_uid === c.uid),
      })),
      {
        categoria: null,
        uid: '',
        equipos: lista.filter((e) => !cats.some((c) => c.uid === e.categoria_uid)),
      },
    ].filter((g) => g.equipos.length > 0);
  }, [categorias, equipos]);
  return {
    state: { grupos, loading: equipos === undefined || categorias === undefined, editable },
    actions: {
      nuevo: () => navigation.navigate('EquipoForm', {}),
      abrir: (uid: string) => navigation.navigate('EquipoDetalle', { equipoUid: uid }),
    },
  };
}

const VACIO: EquipoInput = {
  nombre: '',
  categoria_uid: null,
  division_uid: null,
  sistema_juego_uid: null,
  max_jugadores: '',
  es_activo: true,
};

export function useEquipoFormViewModel(equipoUid?: string) {
  const { user } = useAuth();
  const { clubId } = useClub();
  const { showProfileNotification } = useNotifications();
  const navigation = useGestionNavigation();
  const { temporadaUid, esActiva, editable } = useTemporadaSeleccion();
  const equipos = useEquipos(temporadaUid);
  const categorias = useCategorias();
  const divisiones = useDivisiones(temporadaUid);
  const sistemas = useSistemas();
  const existente = equipos?.find((e) => e.uid === equipoUid) ?? null;
  const base = useMemo<EquipoInput>(
    () =>
      existente
        ? {
            nombre: existente.nombre,
            categoria_uid: existente.categoria_uid,
            division_uid: existente.division_uid ?? null,
            sistema_juego_uid: existente.sistema_juego_uid ?? null,
            max_jugadores: existente.max_jugadores != null ? String(existente.max_jugadores) : '',
            es_activo: existente.es_activo,
          }
        : VACIO,
    [existente],
  );
  const { form, setField } = useDraft<EquipoInput>(base);
  const [errors, setErrors] = useState<FieldErrors<EquipoField>>({});
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const { submitting, error, run } = useSubmit();

  const set = useCallback(
    <K extends EquipoField>(k: K, v: EquipoInput[K]) => {
      setField(k, v);
      setErrors((e) => ({ ...e, [k]: undefined }));
      // Cambiar de categoría invalida la división elegida.
      if (k === 'categoria_uid') setField('division_uid', null);
    },
    [setField],
  );

  const save = useCallback(async () => {
    const validation = validarEquipo(form, {
      jugadoresActuales: existente?.jugadores_uids.length ?? 0,
    });
    setErrors(validation);
    if (hasErrors(validation) || !clubId || !user || !temporadaUid || !form.categoria_uid) return;
    const datos: EquipoBasico = {
      nombre: form.nombre.trim(),
      categoria_uid: form.categoria_uid,
      division_uid: form.division_uid ?? undefined,
      sistema_juego_uid: form.sistema_juego_uid ?? undefined,
      max_jugadores: parseEntero(form.max_jugadores, 1, 60) ?? undefined,
      es_activo: form.es_activo,
    };
    const result = await run<unknown>(() =>
      existente
        ? actualizarEquipo(
            { clubId, actorUid: user.uid, equipo: existente, esTemporadaActiva: esActiva },
            datos,
          )
        : crearEquipo(clubId, temporadaUid, datos, user.uid),
    );
    if (result.ok) {
      showProfileNotification({ kind: 'success', messageKey: 'coordinador.guardado' });
      navigation.goBack();
    }
  }, [
    clubId,
    esActiva,
    existente,
    form,
    navigation,
    run,
    showProfileNotification,
    temporadaUid,
    user,
  ]);

  const eliminar = useCallback(async () => {
    setConfirmarBorrado(false);
    if (!existente || !clubId || !user) return;
    const result = await run(() =>
      eliminarEquipo({
        clubId,
        actorUid: user.uid,
        equipo: existente,
        esTemporadaActiva: esActiva,
      }),
    );
    if (result.ok) {
      showProfileNotification({ kind: 'success', messageKey: 'coordinador.eliminado' });
      navigation.navigate('Equipos');
    }
  }, [clubId, esActiva, existente, navigation, run, showProfileNotification, user]);

  const modalidad = categorias?.find((c) => c.uid === form.categoria_uid)?.modalidad ?? null;
  return {
    state: {
      form,
      errors,
      formError: error,
      submitting,
      editando: Boolean(equipoUid),
      editable,
      categorias: ordenarCategorias(categorias ?? []),
      divisiones: (divisiones ?? []).filter((d) => d.categoria_uid === form.categoria_uid),
      sistemas: (sistemas ?? []).filter((s) => !modalidad || s.modalidad === modalidad),
      confirmarBorrado,
    },
    actions: {
      set,
      save,
      eliminar,
      pedirBorrado: () => setConfirmarBorrado(true),
      cancelarBorrado: () => setConfirmarBorrado(false),
    },
  };
}

export function useEquipoDetalleViewModel(equipoUid: string) {
  const { club } = useClub();
  const navigation = useGestionNavigation();
  const { temporadaUid, editable, temporada } = useTemporadaSeleccion();
  const equipos = useEquipos(temporadaUid);
  const categorias = useCategorias();
  const divisiones = useDivisiones(temporadaUid);
  const sistemas = useSistemas();
  const personas = usePersonas();
  const equipo: Equipo | null = equipos?.find((e) => e.uid === equipoUid) ?? null;
  const nombres = useMemo(
    () => new Map((personas ?? []).map((p) => [p.uid, nombreCompleto(p)])),
    [personas],
  );
  const nombre = (uid: string) => nombres.get(uid) ?? '—';
  return {
    state: {
      loading: equipos === undefined,
      equipo,
      temporadaNombre: temporada?.nombre ?? '',
      categoria: categorias?.find((c) => c.uid === equipo?.categoria_uid)?.nombre ?? '—',
      division: divisiones?.find((d) => d.uid === equipo?.division_uid)?.nombre ?? null,
      sistema: sistemas?.find((s) => s.uid === equipo?.sistema_juego_uid)?.nombre ?? null,
      limite: equipo ? limitePlantilla(equipo, club?.configuracion) : 0,
      principal: equipo?.entrenador_principal_uid ? nombre(equipo.entrenador_principal_uid) : null,
      entrenadores: (equipo?.entrenadores_uids ?? [])
        .filter((u) => u !== equipo?.entrenador_principal_uid)
        .map(nombre),
      ayudantes: (equipo?.ayudantes_uids ?? []).map(nombre),
      jugadores: (equipo?.jugadores_uids ?? []).map((u) => ({
        uid: u,
        nombre: nombre(u),
        dorsal: personas?.find((p) => p.uid === u)?.numero_camiseta ?? null,
      })),
      editable,
    },
    actions: {
      editar: () => navigation.navigate('EquipoForm', { equipoUid }),
      plantilla: () => navigation.navigate('AsignarJugadores', { equipoUid }),
      staff: () => navigation.navigate('AsignarStaff', { equipoUid }),
    },
  };
}
