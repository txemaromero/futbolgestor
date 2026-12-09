import { useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useRole } from '../../contexts/RoleContext';
import { usePersonas, useRecursos } from '../../coordinator/useClubData';
import {
  agruparConflictos,
  desdeAgenda,
  detectarConflictosSerie,
  franjaConsulta,
  type EventoConflictos,
  type ResumenConflictos,
} from '../../domain/eventos/conflictos';
import type { TranslationKey, TranslationParams } from '../../i18n/types';
import { cargarAgenda } from '../../services/eventos.service';
import { useSubmit } from '../hooks/useSubmit';
import { useEventosNavigation } from './navigation';
import { equiposGestionables, useEquiposActivos } from './useEventos';

/** Resultado de guardar: el aviso de éxito que se muestra al volver. */
export interface Exito {
  mensaje: TranslationKey;
  params?: TranslationParams;
}

interface Pendiente {
  resumen: ResumenConflictos;
  guardar: () => Promise<Exito>;
}

/**
 * Lo común a los formularios de entrenamiento y partido (§8.3): equipos que el rol puede
 * gestionar, recursos activos y la detección de conflictos al guardar (§9.4) con el modal
 * «Guardar de todos modos / Revisar» y el indicador de conflictos pendientes.
 */
export function useEventoFormBase() {
  const { user } = useAuth();
  const { clubId, miembro, temporada } = useClub();
  const { activeRole } = useRole();
  const { showProfileNotification } = useNotifications();
  const navigation = useEventosNavigation();
  const equipos = useEquiposActivos();
  const recursos = useRecursos();
  const personas = usePersonas();
  const submit = useSubmit();
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);
  const [aRevisar, setARevisar] = useState(0);

  const gestionables = useMemo(
    () => equiposGestionables(equipos, activeRole, miembro),
    [equipos, activeRole, miembro],
  );
  const recursosActivos = useMemo(() => (recursos ?? []).filter((r) => r.es_activo), [recursos]);

  const nombre = {
    equipo: (uid: string) => equipos?.find((e) => e.uid === uid)?.nombre ?? uid,
    recurso: (uid: string) => recursos?.find((r) => r.uid === uid)?.nombre ?? uid,
    persona: (uid: string) => {
      const p = personas?.find((x) => x.uid === uid);
      return p ? `${p.nombre} ${p.apellidos}`.trim() : uid;
    },
  };

  const terminar = async (guardar: () => Promise<Exito>) => {
    const r = await submit.run(guardar);
    if (!r.ok) return;
    setPendiente(null);
    setARevisar(0);
    showProfileNotification({
      kind: 'success',
      messageKey: r.value.mensaje,
      params: r.value.params,
    });
    navigation.goBack();
  };

  /**
   * Comprueba conflictos con la agenda; si hay, abre el modal; si no, guarda. Los entrenamientos
   * de `excluir` (los de una serie que se mueven juntos) no cuentan con su franja de antes.
   */
  const intentar = async (params: {
    temporadaUid: string;
    ocurrencias: EventoConflictos[];
    excluir?: readonly string[];
    guardar: () => Promise<Exito>;
  }) => {
    const franja = franjaConsulta(params.ocurrencias);
    if (!clubId || !franja) return;
    const excluir = new Set(params.excluir ?? []);
    const r = await submit.run(async () => {
      const agenda = await cargarAgenda(clubId, params.temporadaUid, franja.inicio, franja.fin);
      const existentes = agenda
        .filter((a) => !(a.evento_tipo === 'entrenamiento' && excluir.has(a.evento_uid)))
        .map(desdeAgenda);
      return detectarConflictosSerie(params.ocurrencias, existentes, {
        equipos: equipos ?? [],
      });
    });
    if (!r.ok) return;
    if (r.value.length > 0) {
      setARevisar(r.value.length);
      setPendiente({ resumen: agruparConflictos(r.value), guardar: params.guardar });
      return;
    }
    await terminar(params.guardar);
  };

  return {
    clubId,
    actorUid: user?.uid ?? null,
    temporada,
    equipos,
    gestionables,
    recursosActivos,
    nombre,
    submitting: submit.submitting,
    error: submit.error,
    intentar,
    conflictos: {
      visible: pendiente !== null,
      resumen: pendiente?.resumen ?? null,
      aRevisar,
      guardarIgualmente: () => {
        if (pendiente) void terminar(pendiente.guardar);
      },
      revisar: () => setPendiente(null),
    },
  };
}
