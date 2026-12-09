import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef } from 'react';

import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { usePush } from '../../contexts/PushContext';
import { useRole } from '../../contexts/RoleContext';
import {
  destinoNotificacion,
  rolParaNotificacion,
  type DestinoNotificacion,
} from '../../domain/bandeja';
import type { RootNavigation } from '../../navigation/types';
import { errorMessageKey } from '../hooks/useSubmit';

/** Navegación anidada a la pestaña y pantalla del destino (tipada una vez, como `abrirRutaGestion`). */
function navegar(navigation: RootNavigation, destino: DestinoNotificacion): void {
  const ir = navigation.navigate as (ruta: 'Main', params: object) => void;
  if (destino.tab === 'inicio') {
    ir('Main', { screen: 'inicio' });
    return;
  }
  ir('Main', {
    screen: destino.tab,
    // `initial: false`: debajo queda la pantalla principal de la pestaña (botón «volver»).
    params: {
      screen: destino.screen,
      params: 'params' in destino ? destino.params : undefined,
      initial: false,
    },
  });
}

/**
 * Lleva la notificación o el deep link pendiente (`PushContext`) a su pantalla cuando el panel
 * está montado: primero cambia al club de la notificación (si el usuario pertenece a él) y al
 * rol que puede verla, y después navega (ADR-0062).
 */
export function useDestinoNotificaciones(): void {
  const navigation = useNavigation<RootNavigation>();
  const { destinoPendiente: d, completarDestino } = usePush();
  const { clubId, clubIds, selectClub } = useClub();
  const { roles, activeRole, setActiveRole } = useRole();
  const { showProfileNotification } = useNotifications();
  const intento = useRef<string | null>(null);

  useEffect(() => {
    if (!d) return;
    const clave = `${d.clubUid}/${d.ref.tipo}/${d.ref.uid}`;
    if (d.clubUid !== clubId) {
      // De un club al que ya no pertenece, o el cambio no llegó a aplicarse: se descarta.
      if (!clubIds.includes(d.clubUid) || intento.current === `club|${clave}`) {
        completarDestino();
        return;
      }
      intento.current = `club|${clave}`;
      selectClub(d.clubUid).catch((e: unknown) => {
        showProfileNotification({ kind: 'error', messageKey: errorMessageKey(e) });
        completarDestino();
      });
      return;
    }
    const rol = rolParaNotificacion(d.ref, roles, activeRole);
    if (rol && rol !== activeRole && intento.current !== `rol|${clave}`) {
      intento.current = `rol|${clave}`;
      setActiveRole(rol).catch(() => undefined);
      return;
    }
    intento.current = null;
    navegar(navigation, destinoNotificacion(d.ref, activeRole));
    completarDestino();
  }, [
    d,
    clubId,
    clubIds,
    roles,
    activeRole,
    navigation,
    selectClub,
    setActiveRole,
    completarDestino,
    showProfileNotification,
  ]);
}
