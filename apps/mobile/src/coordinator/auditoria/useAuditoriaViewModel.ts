import { useMemo, useState } from 'react';

import {
  ACCIONES_AUDITORIA,
  filtrarAuditoria,
  FILTROS_AUDITORIA_VACIOS,
  type FiltrosAuditoria,
} from '../../domain/coordinador/auditoria';
import { nombreCompleto } from '../../domain/coordinador/personas';
import { inicioDelDia, sumarDias } from '../../domain/intervalos';
import { useAuditoria, usePersonas } from '../useClubData';

export type Periodo = 'hoy' | '7d' | '30d';

const DIAS: Record<Periodo, number> = { hoy: 0, '7d': 7, '30d': 30 };

/** Auditoría (§8.2, §14): listado filtrable de quién, qué y cuándo. */
export function useAuditoriaViewModel(hoy: Date = new Date()) {
  const registros = useAuditoria();
  const personas = usePersonas();
  const [filtros, setFiltros] = useState<FiltrosAuditoria>(FILTROS_AUDITORIA_VACIOS);
  const [periodo, setPeriodo] = useState<Periodo | null>(null);

  const actores = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const p of personas ?? []) if (p.user_uid) mapa.set(p.user_uid, nombreCompleto(p));
    return mapa;
  }, [personas]);
  const nombreActor = (uid: string) => actores.get(uid) ?? uid.slice(0, 8);

  const lista = useMemo(
    () =>
      filtrarAuditoria(
        registros ?? [],
        { ...filtros, desde: periodo ? sumarDias(inicioDelDia(hoy), -DIAS[periodo]) : null },
        (uid) => actores.get(uid) ?? uid,
      ),
    // `hoy` es estable durante la vida de la pantalla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actores, filtros, periodo, registros],
  );

  return {
    state: {
      registros: lista,
      loading: registros === undefined,
      filtros,
      periodo,
      acciones: ACCIONES_AUDITORIA,
      nombreActor,
    },
    actions: {
      setTexto: (texto: string) => setFiltros((f) => ({ ...f, texto })),
      setAccion: (accion: FiltrosAuditoria['accion']) => setFiltros((f) => ({ ...f, accion })),
      setPeriodo,
    },
  };
}
