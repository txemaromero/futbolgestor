import { useNavigation } from '@react-navigation/native';
import { useCallback, useMemo } from 'react';

import { useClub } from '../contexts/ClubContext';
import { EQUIPACIONES_POR_DEFECTO, type Equipaciones } from '../domain/coordinador/club';
import { calcularKpis, type KpisClub } from '../domain/coordinador/kpis';
import type { TranslationKey } from '../i18n/types';
import { cargarDatosDashboard } from '../services/dashboard.service';
import { useAsyncData } from '../shared/hooks/useAsyncData';
import { abrirGestionDesdeTab, type GestionRouteSinParams, type TabNavigation } from './navigation';

export type AccesoRapido = 'equipos' | 'calendario' | 'personas' | 'solicitudes' | 'salud';

export interface DashboardViewModel {
  state: {
    kpis: KpisClub | undefined;
    loading: boolean;
    error: TranslationKey | null;
    club: {
      nombre: string;
      nombreCorto: string;
      logoUrl: string | null;
      equipaciones: Equipaciones;
    };
    temporadaNombre: string | null;
  };
  actions: { reload: () => void; abrir: (acceso: AccesoRapido) => void };
}

const RUTA: Record<Exclude<AccesoRapido, 'calendario'>, GestionRouteSinParams> = {
  equipos: 'Equipos',
  personas: 'Personas',
  solicitudes: 'Solicitudes',
  salud: 'SaludEquipo',
};

/**
 * Dashboard del coordinador (§8.2): KPIs del club, accesos rápidos e identidad (escudo y
 * equipaciones). Los KPIs se calculan en `domain/coordinador/kpis`.
 */
export function useDashboardViewModel(): DashboardViewModel {
  const { clubId, club, temporada } = useClub();
  const navigation = useNavigation<TabNavigation>();
  const temporadaUid = club?.temporada_activa_uid ?? null;
  const key = clubId ? `${clubId}/${temporadaUid ?? ''}` : null;
  const { data, loading, error, reload } = useAsyncData(key, async () =>
    calcularKpis(await cargarDatosDashboard(clubId ?? '', temporadaUid, new Date())),
  );

  const abrir = useCallback(
    (acceso: AccesoRapido) => {
      if (acceso === 'calendario') navigation.navigate('calendario');
      else abrirGestionDesdeTab(navigation, RUTA[acceso]);
    },
    [navigation],
  );

  const identidad = useMemo(
    () => ({
      nombre: club?.nombre ?? '',
      nombreCorto: club?.nombre_corto ?? '',
      logoUrl: club?.logo_url ?? null,
      equipaciones: club?.equipaciones ?? EQUIPACIONES_POR_DEFECTO,
    }),
    [club],
  );

  return {
    state: {
      kpis: data,
      loading,
      error,
      club: identidad,
      temporadaNombre: temporada?.nombre ?? null,
    },
    actions: { reload, abrir },
  };
}
