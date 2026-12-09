import { useCallback, useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { nombreCompleto, ordenarPersonas } from '../../domain/coordinador/personas';
import {
  alternarStaff,
  fijarPrincipal,
  hayCambiosStaff,
  solapamientosStaff,
  staffDeEquipo,
  validarStaff,
  type ErrorStaff,
  type EstadoStaff,
  type EventoDeEquipo,
  type RolStaff,
  type SolapamientoStaff,
} from '../../domain/coordinador/staff';
import { intervaloEntrenamiento, intervaloPartido, sumarDias } from '../../domain/intervalos';
import type { TranslationKey } from '../../i18n/types';
import type { Equipo, Persona } from '../../models';
import { eventosEntre } from '../../services/dashboard.service';
import { asignarStaff } from '../../services/equipos.service';
import { useAsyncData } from '../../shared/hooks/useAsyncData';
import { useSubmit } from '../../shared/hooks/useSubmit';
import { useTemporadaSeleccion } from '../TemporadaSeleccion';
import { useEquipos, usePersonas } from '../useClubData';

/** Semanas de eventos futuros en las que se buscan solapamientos del staff. */
export const SEMANAS_SOLAPAMIENTO = 8;

export interface AsignarStaffViewModel {
  state: {
    loading: boolean;
    equipo: Equipo | null;
    staff: EstadoStaff | null;
    candidatos: { entrenador: Persona[]; ayudante: Persona[] };
    solapamientos: SolapamientoStaff[];
    hayCambios: boolean;
    errorStaff: ErrorStaff | null;
    confirmar: boolean;
    submitting: boolean;
    error: TranslationKey | null;
    editable: boolean;
    nombre: (personaUid: string) => string;
    nombreEquipo: (equipoUid: string) => string;
  };
  actions: {
    alternar: (rol: RolStaff, personaUid: string) => void;
    principal: (personaUid: string | null) => void;
    descartar: () => void;
    pedirGuardar: () => void;
    cancelarGuardar: () => void;
    guardar: () => Promise<void>;
  };
}

/**
 * Asignar staff (§8.2): entrenador principal, entrenadores y ayudantes con la misma mecánica de
 * cambios pendientes que la plantilla. Los eventos solapados con otros equipos del mismo
 * miembro del staff son un aviso no bloqueante.
 */
export function useAsignarStaffViewModel(
  equipoUid: string,
  hoy: Date = new Date(),
): AsignarStaffViewModel {
  const { user } = useAuth();
  const { clubId } = useClub();
  const { showProfileNotification } = useNotifications();
  const { temporadaUid, esActiva, editable } = useTemporadaSeleccion();
  const equipos = useEquipos(temporadaUid);
  const personas = usePersonas();
  const equipo = equipos?.find((e) => e.uid === equipoUid) ?? null;
  const original = useMemo(() => (equipo ? staffDeEquipo(equipo) : null), [equipo]);
  const [local, setLocal] = useState<{ equipoUid: string; staff: EstadoStaff } | null>(null);
  const staff = local && local.equipoUid === equipoUid ? local.staff : original;
  const [confirmar, setConfirmar] = useState(false);
  const { submitting, error, setError, run } = useSubmit();

  const eventos = useAsyncData(
    clubId && temporadaUid ? `${clubId}/${temporadaUid}/${hoy.toDateString()}` : null,
    () =>
      eventosEntre(clubId ?? '', temporadaUid ?? '', hoy, sumarDias(hoy, SEMANAS_SOLAPAMIENTO * 7)),
  );
  const listaEventos = useMemo<EventoDeEquipo[]>(() => {
    const data = eventos.data;
    if (!data) return [];
    return [
      ...data.entrenamientos
        .filter((e) => e.estado !== 'cancelado')
        .map((e) => ({
          uid: e.uid,
          equipo_uid: e.equipo_uid,
          titulo: e.titulo ?? '',
          ...intervaloEntrenamiento(e),
        })),
      ...data.partidos
        .filter((p) => p.estado !== 'cancelado')
        .map((p) => ({
          uid: p.uid,
          equipo_uid: p.equipo_uid,
          titulo: p.rival,
          ...intervaloPartido(p),
        })),
    ];
  }, [eventos.data]);

  const solapamientos = useMemo(
    () =>
      staff && equipos
        ? solapamientosStaff({ equipoUid, staff, equipos, eventos: listaEventos })
        : [],
    [equipoUid, equipos, listaEventos, staff],
  );

  const candidatos = useMemo(() => {
    const activas = ordenarPersonas(
      (personas ?? []).filter((p) => p.estado === 'activo' && !p.bloqueado),
    );
    return {
      entrenador: activas.filter((p) => p.roles.includes('entrenador')),
      ayudante: activas.filter((p) => p.roles.includes('ayudante')),
    };
  }, [personas]);
  const nombres = useMemo(
    () => new Map((personas ?? []).map((p) => [p.uid, nombreCompleto(p)])),
    [personas],
  );
  const nombresEquipo = useMemo(
    () => new Map((equipos ?? []).map((e) => [e.uid, e.nombre])),
    [equipos],
  );

  const cambiar = useCallback(
    (f: (s: EstadoStaff) => EstadoStaff) => {
      if (staff) setLocal({ equipoUid, staff: f(staff) });
    },
    [equipoUid, staff],
  );

  const guardar = useCallback(async () => {
    if (!equipo || !original || !staff || !clubId || !user) return;
    const result = await run(() =>
      asignarStaff({
        clubId,
        actorUid: user.uid,
        equipo,
        esTemporadaActiva: esActiva,
        original,
        actual: staff,
        nombres: Object.fromEntries(nombres),
      }),
    );
    setConfirmar(false);
    if (result.ok) {
      setLocal(null);
      showProfileNotification({ kind: 'success', messageKey: 'coordinador.staff.guardado' });
    }
  }, [clubId, equipo, esActiva, nombres, original, run, showProfileNotification, staff, user]);

  return {
    state: {
      loading: equipos === undefined || personas === undefined,
      equipo,
      staff,
      candidatos,
      solapamientos,
      hayCambios: Boolean(original && staff && hayCambiosStaff(original, staff)),
      errorStaff: staff ? validarStaff(staff) : null,
      confirmar,
      submitting,
      error,
      editable,
      nombre: (uid) => nombres.get(uid) ?? uid,
      nombreEquipo: (uid) => nombresEquipo.get(uid) ?? uid,
    },
    actions: {
      alternar: (rol, uid) => cambiar((s) => alternarStaff(s, rol, uid)),
      principal: (uid) => cambiar((s) => fijarPrincipal(s, uid)),
      descartar: () => {
        setLocal(null);
        setError(null);
      },
      pedirGuardar: () => setConfirmar(true),
      cancelarGuardar: () => setConfirmar(false),
      guardar,
    },
  };
}
