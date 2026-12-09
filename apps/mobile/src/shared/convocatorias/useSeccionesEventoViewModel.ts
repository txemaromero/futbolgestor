import { useClub } from '../../contexts/ClubContext';
import {
  convocadosDe,
  estadoVisible,
  resumenRespuestas,
} from '../../domain/convocatorias/convocatoria';
import { formatPercent, useI18n } from '../../i18n';
import type { Asistencia, Entrenamiento, EventoTipo, Partido } from '../../models';
import { subscribeAsistenciaJugador } from '../../services/asistencia.service';
import { useSubscription } from '../hooks/useSubscription';
import { useEventosNavigation } from '../calendario/navigation';
import {
  useConvocatoria,
  useJugadoresPropios,
  usePermisosEquipo,
  usePersonasPorUid,
  useRespuestas,
} from './useConvocatoriaDatos';

interface EventoSeccion {
  tipo: EventoTipo;
  uid: string;
  equipo_uid: string;
  estado: string;
  convocatoria_uid?: string;
}

/**
 * Sección «Convocatoria» del detalle (§8.4): para el staff, estado y resumen con accesos al
 * formulario y al panel; para el jugador o su familia, sus respuestas (CU-03).
 */
export function useConvocatoriaSeccionViewModel(evento: EventoSeccion, ahora: Date = new Date()) {
  const { language } = useI18n();
  const navigation = useEventosNavigation();
  const permisos = usePermisosEquipo(evento.equipo_uid);
  const conv = useConvocatoria(evento.convocatoria_uid);
  const respuestas = useRespuestas(permisos.staff ? conv?.uid : null);
  const propios = useJugadoresPropios();
  const params = { tipo: evento.tipo, eventoUid: evento.uid };
  const resumen = conv ? resumenRespuestas(convocadosDe(conv), respuestas ?? []) : null;
  const estado = conv ? estadoVisible(conv, ahora) : null;

  return {
    state: {
      staff: permisos.staff,
      cargando: Boolean(evento.convocatoria_uid) && conv === undefined,
      conv: conv ?? null,
      estado,
      resumen,
      porcentaje:
        resumen?.porcentaje === null || resumen?.porcentaje === undefined
          ? '—'
          : formatPercent(language, resumen.porcentaje),
      puedeCrear: permisos.convoca && evento.estado === 'programado' && !evento.convocatoria_uid,
      puedeEditar:
        permisos.convoca &&
        evento.estado === 'programado' &&
        (estado === 'borrador' || estado === 'publicada'),
      /** Jugadores propios (jugador o tutelados) por los que se responde. */
      propios: permisos.staff ? [] : propios,
    },
    actions: {
      crear: () => navigation.navigate('ConvocatoriaForm', params),
      editar: () => navigation.navigate('ConvocatoriaForm', params),
      panel: () => navigation.navigate('ConvocatoriaPanel', params),
    },
  };
}

/** Sección «Asistencia» (§8.5): pasar lista o validar, y lo registrado. */
export function useAsistenciaSeccionViewModel(tipo: EventoTipo, doc: Entrenamiento | Partido) {
  const navigation = useEventosNavigation();
  const permisos = usePermisosEquipo(doc.equipo_uid);
  const personas = usePersonasPorUid();
  const propios = useJugadoresPropios();
  const partido = tipo === 'partido' ? (doc as Partido) : null;
  const entrenamiento = tipo === 'entrenamiento' ? (doc as Entrenamiento) : null;
  const disponible = doc.estado !== 'cancelado' && !partido?.acta_cerrada;
  return {
    state: {
      staff: permisos.staff,
      disponible,
      esPartido: Boolean(partido),
      validada: partido?.asistencia_validada ?? false,
      registradoEn: entrenamiento?.asistencia_registrada_en ?? null,
      registradoPor: entrenamiento?.asistencia_registrada_por
        ? personas.nombre(entrenamiento.asistencia_registrada_por)
        : null,
      propios: permisos.staff ? [] : propios,
    },
    actions: {
      pasarLista: () => navigation.navigate('PaseLista', { tipo, eventoUid: doc.uid }),
    },
  };
}

/** El registro de asistencia de un jugador propio (jugador o tutelado). */
export function useAsistenciaPropiaViewModel(
  tipo: EventoTipo,
  eventoUid: string,
  jugadorUid: string,
) {
  const { clubId } = useClub();
  const personas = usePersonasPorUid();
  const registro = useSubscription<Asistencia>(
    clubId ? `${clubId}|${tipo}|${eventoUid}|${jugadorUid}` : null,
    (_k, onData, onError) =>
      subscribeAsistenciaJugador(clubId ?? '', tipo, eventoUid, jugadorUid, onData, onError),
  );
  return { registro: registro ?? null, nombre: personas.nombre(jugadorUid) };
}
