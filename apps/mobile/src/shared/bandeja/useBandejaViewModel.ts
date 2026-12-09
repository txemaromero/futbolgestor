import { useCallback, useMemo } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { usePush } from '../../contexts/PushContext';
import { derivarParametros, type ParamsNotificacion } from '../../domain/bandeja';
import { formatDate, formatDateTime, useI18n } from '../../i18n';
import type { TranslationKey } from '../../i18n/types';
import type { Notificacion } from '../../models';
import {
  marcarLeida,
  marcarTodasLeidas,
  subscribeBandeja,
} from '../../services/notifications.service';
import { errorMessageKey } from '../hooks/useSubmit';
import { useSubscription } from '../hooks/useSubscription';

export interface ItemBandeja {
  uid: string;
  titulo: string;
  cuerpo: string;
  fecha: string;
  leida: boolean;
  urgente: boolean;
}

export interface BandejaViewModel {
  state: {
    cargando: boolean;
    items: ItemBandeja[];
    noLeidas: number;
  };
  actions: {
    abrir: (uid: string) => void;
    marcarTodas: () => Promise<void>;
  };
}

/**
 * Bandeja (§12): las notificaciones que generan las Cloud Functions, pintadas en el idioma de
 * la app con las mismas claves y parámetros que el push. Abrir una la marca como leída y lleva
 * a su entidad (deep link, `PushContext`).
 */
export function useBandejaViewModel(): BandejaViewModel {
  const { user } = useAuth();
  const { t, language } = useI18n();
  const { abrirEnlace } = usePush();
  const { showProfileNotification } = useNotifications();
  const uid = user?.uid ?? null;

  const datos = useSubscription<Notificacion[]>(uid, (key, onData, onError) =>
    subscribeBandeja(key, onData, onError),
  );
  const notificaciones = useMemo(() => datos ?? [], [datos]);

  const items = useMemo<ItemBandeja[]>(() => {
    const textos = {
      contraRival: (rival: string) => t('push.comun.contraRival', { rival }),
      entrenamiento: t('push.comun.entrenamiento'),
      salud: (tipo: 'lesion' | 'molestia' | 'enfermedad') => t(`push.comun.salud.${tipo}`),
      fecha: (ms: number) => formatDateTime(language, new Date(ms)),
      dia: (ms: number) => formatDate(language, new Date(ms)),
    };
    const texto = (clave: string, params: ParamsNotificacion) => {
      const valor = t(clave as TranslationKey, params);
      return valor === clave ? '' : valor;
    };
    return notificaciones.map((n) => {
      const params = derivarParametros(n.params ?? {}, textos);
      return {
        uid: n.uid,
        titulo: texto(n.titulo_key, params) || t('bandeja.titulo'),
        cuerpo: texto(n.cuerpo_key, params),
        fecha: n.creado_en ? formatDateTime(language, n.creado_en) : '',
        leida: n.leida,
        urgente: n.prioridad === 'alta',
      };
    });
  }, [notificaciones, t, language]);

  const abrir = useCallback(
    (id: string) => {
      const n = notificaciones.find((x) => x.uid === id);
      if (!n || !uid) return;
      if (!n.leida) void marcarLeida(uid, id).catch(() => undefined);
      abrirEnlace({ clubUid: n.club_uid, ref: n.ref });
    },
    [notificaciones, uid, abrirEnlace],
  );

  const marcarTodas = useCallback(async () => {
    if (!uid) return;
    const pendientes = notificaciones.filter((n) => !n.leida).map((n) => n.uid);
    try {
      await marcarTodasLeidas(uid, pendientes);
    } catch (e) {
      showProfileNotification({ kind: 'error', messageKey: errorMessageKey(e) });
    }
  }, [uid, notificaciones, showProfileNotification]);

  return {
    state: {
      cargando: datos === undefined,
      items,
      noLeidas: notificaciones.filter((n) => !n.leida).length,
    },
    actions: { abrir, marcarTodas },
  };
}
