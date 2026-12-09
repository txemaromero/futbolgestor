import { useCallback, useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import {
  alternarRol,
  nombreCompleto,
  ordenarPersonas,
  separarNombre,
  sugerirPersona,
} from '../../domain/coordinador/personas';
import type { TranslationKey } from '../../i18n/types';
import type { Persona, Rol, Solicitud } from '../../models';
import { aprobarSolicitud, rechazarSolicitud } from '../../services/solicitudes.service';
import { useSubmit } from '../../shared/hooks/useSubmit';
import { useEquipos, usePersonas, useSolicitudesPendientes } from '../useClubData';

export interface Aprobando {
  solicitud: Solicitud;
  modo: 'existente' | 'nueva';
  personaUid: string | null;
  nombre: string;
  apellidos: string;
  roles: Rol[];
}

export interface SolicitudConPropuesta {
  solicitud: Solicitud;
  sugerida: Persona | null;
}

/**
 * Solicitudes de acceso (§7.1, §8.2): propuesta automática de persona por email; aprobar
 * vinculándola (o creando una nueva) o rechazar.
 */
export function useSolicitudesViewModel() {
  const { user } = useAuth();
  const { clubId, club } = useClub();
  const { showProfileNotification } = useNotifications();
  const solicitudes = useSolicitudesPendientes();
  const personas = usePersonas();
  const equiposActivos = useEquipos(club?.temporada_activa_uid ?? null);
  const [aprobando, setAprobando] = useState<Aprobando | null>(null);
  const [rechazando, setRechazando] = useState<Solicitud | null>(null);
  const [validacion, setValidacion] = useState<TranslationKey | null>(null);
  const { submitting, error, run } = useSubmit();

  const lista = useMemo<SolicitudConPropuesta[]>(
    () =>
      [...(solicitudes ?? [])]
        .sort((a, b) => (a.creado_en?.getTime() ?? 0) - (b.creado_en?.getTime() ?? 0))
        .map((s) => ({ solicitud: s, sugerida: sugerirPersona(s.email, personas ?? []) })),
    [personas, solicitudes],
  );
  const candidatas = useMemo(
    () =>
      ordenarPersonas((personas ?? []).filter((p) => !p.user_uid && p.estado !== 'baja')).map(
        (p) => ({
          value: p.uid,
          label: nombreCompleto(p),
          sublabel: p.email,
        }),
      ),
    [personas],
  );

  const abrirAprobar = useCallback(({ solicitud, sugerida }: SolicitudConPropuesta) => {
    const { nombre, apellidos } = separarNombre(solicitud.nombre);
    setValidacion(null);
    setAprobando({
      solicitud,
      modo: sugerida ? 'existente' : 'nueva',
      personaUid: sugerida?.uid ?? null,
      nombre,
      apellidos,
      roles: ['jugador'],
    });
  }, []);

  const editar = (cambios: Partial<Aprobando>) => {
    setValidacion(null);
    setAprobando((a) => (a ? { ...a, ...cambios } : a));
  };

  const aprobar = useCallback(async () => {
    if (!aprobando || !clubId || !user) return;
    const persona = (personas ?? []).find((p) => p.uid === aprobando.personaUid) ?? null;
    if (aprobando.modo === 'existente' && !persona) {
      setValidacion('coordinador.solicitudes.eligePersona');
      return;
    }
    if (aprobando.modo === 'nueva' && (!aprobando.nombre.trim() || !aprobando.apellidos.trim())) {
      setValidacion('coordinador.solicitudes.faltanDatos');
      return;
    }
    if (aprobando.modo === 'nueva' && aprobando.roles.length === 0) {
      setValidacion('coordinador.personas.errors.roles');
      return;
    }
    const result = await run(() =>
      aprobarSolicitud({
        clubId,
        actorUid: user.uid,
        solicitud: aprobando.solicitud,
        aprobacion:
          aprobando.modo === 'existente' && persona
            ? { tipo: 'existente', persona }
            : {
                tipo: 'nueva',
                nombre: aprobando.nombre,
                apellidos: aprobando.apellidos,
                roles: aprobando.roles,
              },
        equiposActivos: equiposActivos ?? [],
      }),
    );
    if (result.ok) {
      setAprobando(null);
      showProfileNotification({
        kind: 'success',
        messageKey: 'coordinador.solicitudes.aprobada',
        params: { email: aprobando.solicitud.email },
      });
    }
  }, [aprobando, clubId, equiposActivos, personas, run, showProfileNotification, user]);

  const rechazar = useCallback(async () => {
    if (!rechazando || !clubId || !user) return;
    const result = await run(() =>
      rechazarSolicitud({ clubId, actorUid: user.uid, solicitud: rechazando }),
    );
    const email = rechazando.email;
    setRechazando(null);
    if (result.ok) {
      showProfileNotification({
        kind: 'info',
        messageKey: 'coordinador.solicitudes.rechazadaOk',
        params: { email },
      });
    }
  }, [clubId, rechazando, run, showProfileNotification, user]);

  return {
    state: {
      loading: solicitudes === undefined || personas === undefined,
      solicitudes: lista,
      candidatas,
      aprobando,
      rechazando,
      validacion,
      submitting,
      error,
    },
    actions: {
      abrirAprobar,
      cerrarAprobar: () => setAprobando(null),
      setModo: (modo: Aprobando['modo']) => editar({ modo }),
      elegirPersona: (personaUid: string) => editar({ personaUid }),
      setNombre: (nombre: string) => editar({ nombre }),
      setApellidos: (apellidos: string) => editar({ apellidos }),
      toggleRol: (rol: Rol) => {
        if (aprobando) editar({ roles: alternarRol(aprobando.roles, rol) });
      },
      aprobar,
      pedirRechazo: (s: Solicitud) => setRechazando(s),
      cancelarRechazo: () => setRechazando(null),
      rechazar,
    },
  };
}
