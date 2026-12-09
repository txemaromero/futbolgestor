import { useClub } from '../contexts/ClubContext';
import type { Loadable } from '../domain/auth/session';
import { listaTodasLasPersonas } from '../domain/roles';
import type {
  Categoria,
  Division,
  Equipo,
  Persona,
  Recurso,
  RegistroAuditoria,
  SistemaJuego,
  Solicitud,
  Temporada,
} from '../models';
import { subscribeAuditoria } from '../services/auditoria.service';
import { subscribeEquipos } from '../services/equipos.service';
import {
  subscribeCategorias,
  subscribeDivisiones,
  subscribeRecursos,
  subscribeSistemas,
  subscribeTemporadas,
} from '../services/estructura.service';
import { subscribePersonas, subscribePersonasVisibles } from '../services/personas.service';
import { subscribeSolicitudesPendientes } from '../services/solicitudes.service';
import { useSubscription } from '../shared/hooks/useSubscription';

/**
 * Colecciones del club en tiempo real para los ViewModels del coordinador (§5). Cada hook
 * devuelve `undefined` mientras carga y `null` si no hay club o no se puede leer.
 */

type Lista<T> = Loadable<T[]>;

function splitKey(key: string): [string, string] {
  const i = key.indexOf('/');
  return [key.slice(0, i), key.slice(i + 1)];
}

export function useTemporadas(): Lista<Temporada> {
  const { clubId } = useClub();
  return useSubscription<Temporada[]>(clubId, (c, onData, onError) =>
    subscribeTemporadas(c, onData, onError),
  );
}

export function useCategorias(): Lista<Categoria> {
  const { clubId } = useClub();
  return useSubscription<Categoria[]>(clubId, (c, onData, onError) =>
    subscribeCategorias(c, onData, onError),
  );
}

export function useDivisiones(temporadaUid: string | null): Lista<Division> {
  const { clubId } = useClub();
  return useSubscription<Division[]>(
    clubId && temporadaUid ? `${clubId}/${temporadaUid}` : null,
    (key, onData, onError) => {
      const [c, t] = splitKey(key);
      return subscribeDivisiones(c, t, onData, onError);
    },
  );
}

export function useEquipos(temporadaUid: string | null): Lista<Equipo> {
  const { clubId } = useClub();
  return useSubscription<Equipo[]>(
    clubId && temporadaUid ? `${clubId}/${temporadaUid}` : null,
    (key, onData, onError) => {
      const [c, t] = splitKey(key);
      return subscribeEquipos(c, t, onData, onError);
    },
  );
}

/**
 * Personas del club. El staff las ve todas; el jugador y el familiar, solo el staff y los
 * jugadores, que es lo que las reglas les dejan listar (ADR-0094).
 */
export function usePersonas(): Lista<Persona> {
  const { clubId, miembro } = useClub();
  const alcance = miembro && listaTodasLasPersonas(miembro.roles) ? 'todas' : 'visibles';
  return useSubscription<Persona[]>(
    clubId && miembro ? `${clubId}/${alcance}` : null,
    (key, onData, onError) => {
      const [c, a] = splitKey(key);
      return a === 'todas'
        ? subscribePersonas(c, onData, onError)
        : subscribePersonasVisibles(c, onData, onError);
    },
  );
}

export function useSistemas(): Lista<SistemaJuego> {
  const { clubId } = useClub();
  return useSubscription<SistemaJuego[]>(clubId, (c, onData, onError) =>
    subscribeSistemas(c, onData, onError),
  );
}

export function useRecursos(): Lista<Recurso> {
  const { clubId } = useClub();
  return useSubscription<Recurso[]>(clubId, (c, onData, onError) =>
    subscribeRecursos(c, onData, onError),
  );
}

export function useSolicitudesPendientes(): Lista<Solicitud> {
  const { clubId } = useClub();
  return useSubscription<Solicitud[]>(clubId, (c, onData, onError) =>
    subscribeSolicitudesPendientes(c, onData, onError),
  );
}

export function useAuditoria(): Lista<RegistroAuditoria> {
  const { clubId } = useClub();
  return useSubscription<RegistroAuditoria[]>(clubId, (c, onData, onError) =>
    subscribeAuditoria(c, onData, onError),
  );
}
