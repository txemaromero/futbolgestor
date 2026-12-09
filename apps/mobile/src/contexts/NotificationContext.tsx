import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { eventosCalendario } from '../domain/eventos/evento';
import {
  asignacionesDe,
  avisosDeConvocatorias,
  avisosDeEventos,
  cambiosDeAsignacion,
  huellasConvocatorias,
  huellasEventos,
  incidenciasNuevas,
  type Asignaciones,
  type HuellaConvocatoria,
  type HuellaEvento,
} from '../domain/notificaciones';
import { formatDateTime, useI18n } from '../i18n';
import type { TranslationKey, TranslationParams } from '../i18n/types';
import { subscribeMisConvocatorias } from '../services/convocatorias.service';
import { subscribeEventos } from '../services/eventos.service';
import { subscribeSaludSinRevisar } from '../services/salud.service';
import { subscribeUnreadCount } from '../services/notifications.service';
import { useSubscription } from '../shared/hooks/useSubscription';
import type { NotificationKind } from '../ui/components';
import { useAuth } from './AuthContext';
import { ClubContext } from './ClubContext';
import { RoleContext } from './RoleContext';

/**
 * NotificationContext (§12, canal inline): avisos no bloqueantes en el área
 * `activeNotification` mediante `showProfileNotification`, también para el resultado de las
 * operaciones (éxito o error). Escucha la bandeja para avisar de notificaciones nuevas y el
 * miembro del usuario para avisar de sus altas y bajas en equipos (CU-06) y los eventos de sus
 * equipos para avisar, con prioridad alta, de cambios de última hora y cancelaciones (§8.3,
 * Journey 2), las convocatorias del jugador o de sus tutelados (publicada, editada o cancelada)
 * y, para coordinador y entrenador, las lesiones nuevas sin revisar (escalado, §8.5). Con la app
 * abierta, el push no muestra banner: estos avisos y el contador de la bandeja lo sustituyen
 * (`PushContext`, Fase 9).
 */
export interface InlineNotificationData {
  id: number;
  kind: NotificationKind;
  messageKey: TranslationKey;
  params?: TranslationParams;
}

export interface NotificationContextValue {
  activeNotification: InlineNotificationData | null;
  showProfileNotification: (notification: Omit<InlineNotificationData, 'id'>) => void;
  dismissNotification: () => void;
  unreadCount: number;
}

export const NOTIFICATION_DURATION_MS = 4000;

const DIA_MS = 86_400_000;
/** Días hacia delante de los eventos que se vigilan para avisar de cambios. */
export const DIAS_AVISO_EVENTOS = 30;

/** Exportado para montar proveedores controlados en los tests. */
export const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [active, setActive] = useState<InlineNotificationData | null>(null);
  const nextId = useRef(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismissNotification = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setActive(null);
  }, []);

  const showProfileNotification = useCallback(
    (notification: Omit<InlineNotificationData, 'id'>) => {
      if (timer.current) clearTimeout(timer.current);
      setActive({ ...notification, id: nextId.current++ });
      timer.current = setTimeout(() => {
        setActive(null);
        timer.current = null;
      }, NOTIFICATION_DURATION_MS);
    },
    [],
  );

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // Bandeja: avisa cuando aumentan las no leídas (no en la primera lectura).
  const previousUnread = useRef<{ uid: string; count: number } | null>(null);
  const unread = useSubscription<number>(user?.uid ?? null, (uid, onData, onError) =>
    subscribeUnreadCount(
      uid,
      (count) => {
        const previous = previousUnread.current;
        previousUnread.current = { uid, count };
        if (previous?.uid === uid && count > previous.count) {
          showProfileNotification({
            kind: 'info',
            messageKey: 'notifications.unread',
            params: { count },
          });
        }
        onData(count);
      },
      onError,
    ),
  );
  const unreadCount = unread ?? 0;

  // Asignaciones propias: avisa cuando el coordinador añade o quita al usuario de un equipo
  // (no en la primera lectura ni al cambiar de club).
  const club = useContext(ClubContext);
  const miembro = club?.miembro;
  const clave = club?.clubId && user ? `${club.clubId}/${user.uid}` : null;
  const previas = useRef<{ clave: string; asignaciones: Asignaciones } | null>(null);
  useEffect(() => {
    const actuales = asignacionesDe(miembro);
    if (!clave || !actuales) return;
    const anterior = previas.current;
    previas.current = { clave, asignaciones: actuales };
    if (anterior?.clave !== clave) return;
    const { altas, bajas } = cambiosDeAsignacion(anterior.asignaciones, actuales);
    if (altas > 0) {
      showProfileNotification({
        kind: 'info',
        messageKey: 'notifications.asignado',
        params: { count: altas },
      });
    } else if (bajas > 0) {
      showProfileNotification({
        kind: 'info',
        messageKey: 'notifications.desasignado',
        params: { count: bajas },
      });
    }
  }, [clave, miembro, showProfileNotification]);

  // Eventos de los equipos del usuario (no coordinador): cambio de última hora o cancelación.
  const { t, language } = useI18n();
  const role = useContext(RoleContext);
  const equiposEventos =
    role?.activeRole && role.activeRole !== 'coordinador' && role.visibleTeams !== 'all'
      ? role.visibleTeams
      : [];
  const clubEventos = club?.clubId ?? null;
  const claveEventos =
    clubEventos && user && equiposEventos.length > 0
      ? `${clubEventos}|${user.uid}|${[...equiposEventos].sort().join(',')}`
      : null;
  const huellas = useRef<{ clave: string; mapa: Map<string, HuellaEvento> } | null>(null);
  useEffect(() => {
    if (!claveEventos || !clubEventos) return undefined;
    const ahora = Date.now();
    return subscribeEventos(
      clubEventos,
      equiposEventos,
      new Date(ahora - DIA_MS),
      new Date(ahora + DIAS_AVISO_EVENTOS * DIA_MS),
      (datos) => {
        const eventos = eventosCalendario(datos.entrenamientos, datos.partidos);
        const anterior = huellas.current?.clave === claveEventos ? huellas.current.mapa : null;
        huellas.current = { clave: claveEventos, mapa: huellasEventos(eventos) };
        if (!anterior) return;
        const aviso = avisosDeEventos(anterior, eventos, user?.uid ?? null).at(-1);
        if (!aviso) return;
        const e = aviso.evento;
        // Una serie cancelada llega de una vez: un solo aviso con cuántos y desde cuándo.
        const serie = aviso.tipo === 'cancelado' ? e.cancelacion_serie : undefined;
        showProfileNotification({
          kind: 'warning',
          messageKey:
            aviso.tipo === 'cambio'
              ? 'notifications.cambioUltimaHora'
              : serie
                ? 'notifications.serieCancelada'
                : 'notifications.eventoCancelado',
          params: {
            titulo:
              e.tipo === 'partido'
                ? t('eventos.contraRival', { rival: e.titulo })
                : e.titulo || t('eventos.sinTitulo'),
            fecha: formatDateTime(language, serie?.desde ?? e.inicio),
            ...(serie ? { count: serie.total } : {}),
          },
        });
      },
      () => undefined,
    );
    // La suscripción depende solo de la clave (club, usuario y equipos).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveEventos]);

  // Convocatorias del jugador o de sus tutelados (§12).
  const jugadoresConv =
    role?.activeRole === 'jugador' && miembro
      ? [miembro.persona_uid]
      : role?.activeRole === 'familiar' && miembro
        ? miembro.jugadores_tutelados
        : [];
  const claveConv =
    clubEventos && user && jugadoresConv.length > 0
      ? `${clubEventos}|${user.uid}|conv|${[...jugadoresConv].sort().join(',')}`
      : null;
  const huellasConv = useRef<{ clave: string; mapa: Map<string, HuellaConvocatoria> } | null>(null);
  useEffect(() => {
    if (!claveConv || !clubEventos) return undefined;
    return subscribeMisConvocatorias(
      clubEventos,
      jugadoresConv,
      new Date(Date.now() - DIA_MS),
      (convocatorias) => {
        const anterior = huellasConv.current?.clave === claveConv ? huellasConv.current.mapa : null;
        huellasConv.current = { clave: claveConv, mapa: huellasConvocatorias(convocatorias) };
        if (!anterior) return;
        const aviso = avisosDeConvocatorias(anterior, convocatorias, user?.uid ?? null).at(-1);
        if (!aviso) return;
        const c = aviso.convocatoria;
        const messageKey =
          aviso.tipo === 'nueva'
            ? 'notifications.convocatoriaNueva'
            : aviso.tipo === 'cancelada'
              ? 'notifications.convocatoriaCancelada'
              : 'notifications.convocatoriaEditada';
        showProfileNotification({
          kind: aviso.tipo === 'cancelada' ? 'warning' : 'info',
          messageKey,
          params: {
            titulo:
              c.evento_tipo === 'partido'
                ? t('eventos.contraRival', { rival: c.titulo })
                : c.titulo,
            fecha: formatDateTime(language, c.fecha_evento),
          },
        });
      },
      () => undefined,
    );
    // La suscripción depende solo de la clave (club, usuario y jugadores).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveConv]);

  // Lesiones nuevas sin revisar: coordinador (todo el club) y entrenador (sus equipos).
  const alcanceSalud =
    role?.activeRole === 'coordinador'
      ? 'all'
      : role?.activeRole === 'entrenador' && role.visibleTeams !== 'all'
        ? role.visibleTeams
        : null;
  const claveSalud =
    clubEventos && user && alcanceSalud && (alcanceSalud === 'all' || alcanceSalud.length > 0)
      ? `${clubEventos}|${user.uid}|salud|${alcanceSalud === 'all' ? '*' : [...alcanceSalud].sort().join(',')}`
      : null;
  const vistasSalud = useRef<{ clave: string; uids: Set<string> } | null>(null);
  useEffect(() => {
    if (!claveSalud || !clubEventos || !alcanceSalud) return undefined;
    return subscribeSaludSinRevisar(
      clubEventos,
      alcanceSalud,
      (incidencias) => {
        const anterior =
          vistasSalud.current?.clave === claveSalud ? vistasSalud.current.uids : null;
        vistasSalud.current = { clave: claveSalud, uids: new Set(incidencias.map((s) => s.uid)) };
        if (!anterior) return;
        const nuevas = incidenciasNuevas(anterior, incidencias, user?.uid ?? null);
        if (nuevas > 0) {
          showProfileNotification({
            kind: 'warning',
            messageKey: 'notifications.lesionPendiente',
            params: { count: nuevas },
          });
        }
      },
      () => undefined,
    );
    // La suscripción depende solo de la clave (club, usuario y alcance).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveSalud]);

  const value = useMemo<NotificationContextValue>(
    () => ({
      activeNotification: active,
      showProfileNotification,
      dismissNotification,
      unreadCount,
    }),
    [active, showProfileNotification, dismissNotification, unreadCount],
  );
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications(): NotificationContextValue {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('useNotifications debe usarse dentro de <NotificationProvider>');
  return context;
}
