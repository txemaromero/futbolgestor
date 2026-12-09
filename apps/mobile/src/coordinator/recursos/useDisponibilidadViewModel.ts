import { useMemo, useState } from 'react';

import { useClub } from '../../contexts/ClubContext';
import {
  ocupacionDelDia,
  ocupaciones,
  ocupacionSemanal,
  solapamientosRecurso,
  type DiaOcupacion,
} from '../../domain/coordinador/recursos';
import { inicioDeSemana, sumarDias } from '../../domain/intervalos';
import type { TranslationKey } from '../../i18n/types';
import type { Recurso } from '../../models';
import { eventosEntre } from '../../services/dashboard.service';
import { useAsyncData } from '../../shared/hooks/useAsyncData';
import { useEquipos, useRecursos } from '../useClubData';

export interface DiaDisponibilidad extends DiaOcupacion {
  /** 0..1 del horario útil ocupado. */
  ocupado: number;
}

export interface DisponibilidadViewModel {
  state: {
    recursos: Recurso[];
    recursoUid: string | null;
    semana: Date;
    dias: DiaDisponibilidad[];
    /** Eventos del recurso seleccionado que se solapan (doble reserva). */
    conflictos: number;
    nombreEquipo: (uid: string) => string;
    loading: boolean;
    error: TranslationKey | null;
  };
  actions: {
    seleccionar: (uid: string) => void;
    semanaAnterior: () => void;
    semanaSiguiente: () => void;
  };
}

/**
 * Disponibilidad de recursos (RF-008): ocupación por día y franja de la semana, a partir de
 * los entrenamientos y partidos de la temporada activa que usan cada recurso.
 */
export function useDisponibilidadViewModel(hoy: Date = new Date()): DisponibilidadViewModel {
  const { clubId, club } = useClub();
  const temporadaUid = club?.temporada_activa_uid ?? null;
  const recursos = useRecursos();
  const equipos = useEquipos(temporadaUid);
  const activos = useMemo(() => (recursos ?? []).filter((r) => r.es_activo), [recursos]);
  const [elegido, setElegido] = useState<string | null>(null);
  const [semana, setSemana] = useState(() => inicioDeSemana(hoy));
  const recursoUid = elegido ?? activos[0]?.uid ?? null;

  const key = clubId && temporadaUid ? `${clubId}/${temporadaUid}/${semana.getTime()}` : null;
  const { data, loading, error } = useAsyncData(key, () =>
    eventosEntre(clubId ?? '', temporadaUid ?? '', semana, sumarDias(semana, 7)),
  );

  const todas = useMemo(
    () => (data ? ocupaciones(data.entrenamientos, data.partidos) : []),
    [data],
  );
  const dias = useMemo<DiaDisponibilidad[]>(
    () =>
      recursoUid
        ? ocupacionSemanal(recursoUid, todas, semana).map((d) => ({
            ...d,
            ocupado: ocupacionDelDia(d),
          }))
        : [],
    [recursoUid, semana, todas],
  );
  const conflictos = useMemo(
    () => solapamientosRecurso(todas.filter((o) => o.recurso_uid === recursoUid)).length,
    [recursoUid, todas],
  );
  const nombres = useMemo(() => new Map((equipos ?? []).map((e) => [e.uid, e.nombre])), [equipos]);

  return {
    state: {
      recursos: activos,
      recursoUid,
      semana,
      dias,
      conflictos,
      nombreEquipo: (uid) => nombres.get(uid) ?? '',
      loading: recursos === undefined || loading,
      error,
    },
    actions: {
      seleccionar: setElegido,
      semanaAnterior: () => setSemana((s) => sumarDias(s, -7)),
      semanaSiguiente: () => setSemana((s) => sumarDias(s, 7)),
    },
  };
}
