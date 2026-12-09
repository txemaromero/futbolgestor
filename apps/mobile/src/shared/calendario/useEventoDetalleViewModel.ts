import { useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useRole } from '../../contexts/RoleContext';
import { useEquipos, useRecursos, useSistemas } from '../../coordinator/useClubData';
import {
  desdeEntrenamiento,
  desdePartido,
  esGestionable,
  type EventoCalendario,
} from '../../domain/eventos/evento';
import { siguientesDeSerie, type AlcanceSerie } from '../../domain/eventos/serie';
import { validarMotivoCancelacion } from '../../domain/eventos/validacion';
import { enJuego } from '../../domain/partido/stateMachine';
import { isCoachOf, isCoordinator } from '../../domain/permissions';
import type { TranslationKey } from '../../i18n/types';
import type { Entrenamiento, EventoTipo, Partido } from '../../models';
import {
  cancelarEvento,
  cancelarSerie,
  cargarSerie,
  subscribeEvento,
} from '../../services/eventos.service';
import { useAsyncData } from '../hooks/useAsyncData';
import { useSubmit } from '../hooks/useSubmit';
import { permisosPartido } from '../partido/usePartidoEnVivoViewModel';
import { useSubscription } from '../hooks/useSubscription';
import { useEventosNavigation } from './navigation';

/** ¿Puede el rol activo editar y cancelar eventos de este equipo? (§7.2) */
export function puedeGestionarEquipo(
  activeRole: string | null,
  miembro: Parameters<typeof isCoordinator>[0],
  equipoUid: string,
): boolean {
  if (activeRole === 'coordinador') return isCoordinator(miembro);
  if (activeRole === 'entrenador') return isCoachOf(miembro, equipoUid);
  return false;
}

/**
 * Detalle de un entrenamiento o partido (§8.3): datos en tiempo real y, para el coordinador o
 * el entrenador del equipo, editar o cancelar con motivo si sigue programado. Un entrenamiento
 * de una serie se cancela solo o con los siguientes de la serie (BL-11, ADR-0080).
 */
export function useEventoDetalleViewModel(tipo: EventoTipo, uid: string, hoy: Date = new Date()) {
  const { user } = useAuth();
  const { clubId, miembro } = useClub();
  const { activeRole } = useRole();
  const { showProfileNotification } = useNotifications();
  const navigation = useEventosNavigation();

  const doc = useSubscription<Entrenamiento | Partido>(
    clubId ? `${clubId}|${tipo}|${uid}` : null,
    (_k, onData, onError) => subscribeEvento(clubId ?? '', tipo, uid, onData, onError),
  );
  const evento: EventoCalendario | null | undefined = useMemo(() => {
    if (!doc) return doc;
    return tipo === 'partido'
      ? desdePartido(doc as Partido)
      : desdeEntrenamiento(doc as Entrenamiento);
  }, [doc, tipo]);

  const equipos = useEquipos(evento?.temporada_uid ?? null);
  const recursos = useRecursos();
  const sistemas = useSistemas();
  const equipo = equipos?.find((e) => e.uid === evento?.equipo_uid) ?? null;

  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [errorMotivo, setErrorMotivo] = useState<TranslationKey | null>(null);
  const submit = useSubmit();

  const gestionable =
    Boolean(evento) &&
    esGestionable(evento as EventoCalendario) &&
    puedeGestionarEquipo(activeRole, miembro, evento?.equipo_uid ?? '');

  // Los siguientes de su serie, para cancelarlos juntos (BL-11). Solo si se puede gestionar.
  const entrenamientoDoc = tipo === 'entrenamiento' && doc ? (doc as Entrenamiento) : null;
  const serieUid = gestionable ? (entrenamientoDoc?.serie_uid ?? null) : null;
  const equipoSerie = entrenamientoDoc?.equipo_uid ?? '';
  const serieDocs = useAsyncData<Entrenamiento[]>(
    clubId && serieUid && equipoSerie ? `${clubId}|serie|${equipoSerie}|${serieUid}` : null,
    () => cargarSerie(clubId ?? '', equipoSerie, serieUid ?? ''),
  );
  const siguientes =
    serieUid && entrenamientoDoc && serieDocs.data
      ? siguientesDeSerie(serieDocs.data, entrenamientoDoc)
      : null;
  const serie = siguientes && siguientes.length > 1 ? siguientes : null;
  const [alcance, setAlcance] = useState<AlcanceSerie>('este');

  const nombreRecurso = (r: string) => recursos?.find((x) => x.uid === r)?.nombre ?? r;
  const partido = tipo === 'partido' && doc ? (doc as Partido) : null;
  const entrenamiento = entrenamientoDoc;
  const etiqueta = [equipo?.nombre, evento?.titulo].filter(Boolean).join(' · ');
  const lleva = permisosPartido(activeRole, miembro, evento?.equipo_uid ?? '').registra;
  /** Acceso a Partido en vivo (§8.7): preparar (staff), seguir, cerrar el acta o el resumen. */
  const accesoPartido: 'preparar' | 'vivo' | 'acta' | 'resumen' | null =
    !partido || partido.estado === 'cancelado'
      ? null
      : partido.acta_cerrada
        ? 'resumen'
        : partido.estado === 'finalizado'
          ? 'acta'
          : enJuego(partido.estado)
            ? 'vivo'
            : lleva
              ? 'preparar'
              : null;

  const confirmarCancelacion = async () => {
    const error = validarMotivoCancelacion(motivo);
    setErrorMotivo(error);
    if (error || !clubId || !user) return;
    const enSerie = serie !== null && alcance === 'siguientes';
    const r = await submit.run(async () =>
      enSerie
        ? cancelarSerie(
            clubId,
            user.uid,
            serie.map((e) => e.uid),
            motivo,
            equipo?.nombre ?? '',
          )
        : cancelarEvento(clubId, user.uid, tipo, uid, motivo, etiqueta).then(() => 1),
    );
    if (r.ok) {
      setCancelando(false);
      setMotivo('');
      setAlcance('este');
      showProfileNotification(
        enSerie
          ? {
              kind: 'success',
              messageKey: 'eventos.detalle.canceladosSerie',
              params: { count: r.value },
            }
          : { kind: 'success', messageKey: 'eventos.detalle.cancelado' },
      );
    }
  };

  return {
    state: {
      loading: doc === undefined,
      noEncontrado: doc === null,
      evento,
      equipo: equipo?.nombre ?? null,
      recursos: (evento?.recurso_uids ?? []).map(nombreRecurso),
      sistema: partido?.sistema_juego_uid
        ? (sistemas?.find((s) => s.uid === partido.sistema_juego_uid)?.nombre ?? null)
        : null,
      partido,
      entrenamiento,
      gestionable,
      accesoPartido,
      /** Hay rol para gestionar, pero el evento ya no está programado. */
      soloLectura:
        Boolean(evento) &&
        !gestionable &&
        puedeGestionarEquipo(activeRole, miembro, evento?.equipo_uid ?? ''),
      /** Entrenamiento de una serie con otros programados después (BL-11). */
      serie: serie ? { total: serie.length } : null,
      alcance,
      cancelando,
      motivo,
      errorMotivo,
      submitting: submit.submitting,
      error: submit.error,
      hoy,
    },
    actions: {
      editar: () =>
        navigation.navigate(tipo === 'partido' ? 'PartidoForm' : 'EntrenamientoForm', { uid }),
      partidoEnVivo: () => navigation.navigate('PartidoEnVivo', { uid }),
      pedirCancelacion: () => setCancelando(true),
      cerrarCancelacion: () => {
        setCancelando(false);
        setErrorMotivo(null);
        setAlcance('este');
      },
      setAlcance,
      setMotivo: (texto: string) => {
        setMotivo(texto);
        setErrorMotivo(null);
      },
      confirmarCancelacion,
    },
  };
}
