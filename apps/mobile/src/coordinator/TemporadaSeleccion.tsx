import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import { useClub } from '../contexts/ClubContext';
import { esEditable, ordenarTemporadas } from '../domain/coordinador/temporadas';
import type { Temporada } from '../models';
import { useTemporadas } from './useClubData';

/**
 * Temporada con la que trabaja el coordinador en Gestión (por defecto, la activa). Permite
 * preparar la siguiente temporada (equipos y divisiones copiados) sin activarla.
 */
export interface TemporadaSeleccion {
  /** `undefined` mientras cargan. Ordenadas de más reciente a más antigua. */
  temporadas: Temporada[] | undefined;
  temporada: Temporada | null;
  temporadaUid: string | null;
  seleccionar: (uid: string) => void;
  /** Es la temporada activa del club. */
  esActiva: boolean;
  /** Abierta: se puede editar su estructura. */
  editable: boolean;
}

export const TemporadaSeleccionContext = createContext<TemporadaSeleccion | null>(null);

export function TemporadaSeleccionProvider({ children }: { children: ReactNode }) {
  const { club } = useClub();
  const lista = useTemporadas();
  const [elegida, setElegida] = useState<string | null>(null);
  const activaUid = club?.temporada_activa_uid ?? null;

  const value = useMemo<TemporadaSeleccion>(() => {
    const temporadas = lista ? ordenarTemporadas(lista) : lista === null ? [] : undefined;
    const existe = (uid: string | null) => Boolean(uid && temporadas?.some((t) => t.uid === uid));
    const uid = existe(elegida)
      ? elegida
      : existe(activaUid)
        ? activaUid
        : (temporadas?.[0]?.uid ?? null);
    const temporada = temporadas?.find((t) => t.uid === uid) ?? null;
    return {
      temporadas,
      temporada,
      temporadaUid: temporada?.uid ?? null,
      seleccionar: setElegida,
      esActiva: Boolean(temporada && temporada.uid === activaUid),
      editable: esEditable(temporada),
    };
  }, [lista, elegida, activaUid]);

  return (
    <TemporadaSeleccionContext.Provider value={value}>
      {children}
    </TemporadaSeleccionContext.Provider>
  );
}

export function useTemporadaSeleccion(): TemporadaSeleccion {
  const context = useContext(TemporadaSeleccionContext);
  if (!context) {
    throw new Error('useTemporadaSeleccion debe usarse dentro de <TemporadaSeleccionProvider>');
  }
  return context;
}
