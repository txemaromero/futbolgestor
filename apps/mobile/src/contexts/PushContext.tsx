import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useEffectEvent,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';

import {
  eventoDeConvocatoria,
  respuestaDeAccion,
  type EnlaceNotificacion,
} from '../domain/bandeja';
import { useI18n } from '../i18n';
import { clavesAjustes, guardarAjuste } from '../services/ajustes.service';
import { marcarLeida, registrarDispositivo } from '../services/notifications.service';
import {
  configurarNotificaciones,
  escucharCambiosDeToken,
  escucharRespuestas,
  estadoPermiso,
  fijarContador,
  obtenerToken,
  pedirPermiso as pedirPermisoSistema,
  quitarDelCentro,
  responderDesdeAccion,
  respuestaInicial,
  type EstadoPermiso,
  type RespuestaPush,
} from '../services/push.service';
import { errorMessageKey } from '../shared/hooks/useSubmit';
import { useAuth } from './AuthContext';
import { useClub } from './ClubContext';
import { useConnectivity } from './ConnectivityContext';
import { useNotifications } from './NotificationContext';

/**
 * PushContext (§12, Fase 9): permiso de notificaciones, registro del token del dispositivo,
 * respuestas a los push (toques y acciones rápidas) y la entidad pendiente de abrir, que
 * `DestinoNotificaciones` lleva a su pantalla cuando la sesión está lista (cambiando de club o
 * de rol si hace falta). Los deep links `futbolgestor://n/…` usan el mismo camino.
 */
export interface PushContextValue {
  permiso: EstadoPermiso | null;
  /** El usuario pospuso la explicación previa en esta sesión. */
  pospuesto: boolean;
  pedirPermiso: () => Promise<void>;
  posponer: () => void;
  destinoPendiente: EnlaceNotificacion | null;
  abrirEnlace: (enlace: EnlaceNotificacion) => void;
  completarDestino: () => void;
}

export const PushContext = createContext<PushContextValue | null>(null);

export function PushProvider({ children }: { children: ReactNode }) {
  const { t, deviceLanguage } = useI18n();
  const { user, profile } = useAuth();
  const { clubId, miembro } = useClub();
  const { showProfileNotification, unreadCount } = useNotifications();
  const { ejecutar } = useConnectivity();
  const uid = user?.uid ?? null;

  const [permiso, setPermiso] = useState<EstadoPermiso | null>(null);
  const [pospuesto, setPospuesto] = useState(false);
  const [destinoPendiente, setDestino] = useState<EnlaceNotificacion | null>(null);

  // Permiso: al arrancar y al volver a la app (puede cambiarse en los ajustes del sistema).
  useEffect(() => {
    let vivo = true;
    const leer = () =>
      void estadoPermiso().then((e) => {
        if (vivo) setPermiso(e);
      });
    leer();
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') leer();
    });
    return () => {
      vivo = false;
      sub.remove();
    };
  }, []);

  // Canales y categoría en el idioma de la app.
  useEffect(() => {
    if (permiso === 'concedido') void configurarNotificaciones(t);
  }, [permiso, t]);

  // Token: se registra con permiso y sesión, y otra vez si el sistema lo renueva o cambia el
  // idioma del móvil (el de los push si el perfil sigue al dispositivo, BL-27).
  const registrado = useRef<string | null>(null);
  const [renovaciones, setRenovaciones] = useState(0);
  useEffect(() => escucharCambiosDeToken(() => setRenovaciones((n) => n + 1)), []);
  useEffect(() => {
    if (!uid || permiso !== 'concedido') return;
    let vivo = true;
    void obtenerToken().then(async (token) => {
      const clave = token ? `${uid}|${token}|${renovaciones}|${deviceLanguage}` : null;
      if (!vivo || !token || !clave || registrado.current === clave) return;
      const plataforma = Platform.OS === 'ios' ? 'ios' : 'android';
      await registrarDispositivo(uid, token, plataforma, deviceLanguage)
        .then(() => {
          registrado.current = clave;
        })
        .catch(() => undefined);
    });
    return () => {
      vivo = false;
    };
  }, [uid, permiso, renovaciones, deviceLanguage]);

  // El idioma elegido en el perfil queda en el móvil para la tarea de las acciones, que con la
  // app cerrada no puede leer el perfil (BL-27). `null` = sigue al del dispositivo.
  const idiomaPerfil = profile ? profile.idioma : undefined;
  useEffect(() => {
    if (idiomaPerfil !== undefined) void guardarAjuste(clavesAjustes.idiomaPerfil, idiomaPerfil);
  }, [idiomaPerfil]);

  // Contador del icono de la app = no leídas de la bandeja.
  useEffect(() => {
    if (permiso === 'concedido') void fijarContador(uid ? unreadCount : 0);
  }, [permiso, uid, unreadCount]);

  const pedirPermiso = useCallback(async () => {
    setPermiso(await pedirPermisoSistema(t));
  }, [t]);

  const abrirEnlace = useCallback((enlace: EnlaceNotificacion) => setDestino(enlace), []);
  const completarDestino = useCallback(() => setDestino(null), []);

  // Respuestas a los push: con la app abierta se escribe con las credenciales del usuario si
  // la convocatoria es del club activo; si no, con la callable (ADR-0062).
  const atender = useEffectEvent((r: RespuestaPush) => {
    const d = r.datos;
    if (!d) return;
    // «No puedo (motivo)» trae lo escrito en la notificación (BL-21).
    const respuesta = respuestaDeAccion(r.accion, r.texto);
    if (!respuesta) {
      if (uid && d.notificacionUid) void marcarLeida(uid, d.notificacionUid).catch(() => undefined);
      setDestino({ clubUid: d.clubUid, ref: d.ref });
      return;
    }
    if (d.ref.tipo !== 'convocatoria' || !d.jugadorUid) return;
    const jugadorUid = d.jugadorUid;
    const avisar = (ok: boolean, error?: unknown) => {
      if (ok) {
        showProfileNotification({
          kind: 'success',
          messageKey:
            respuesta.estado === 'confirmada'
              ? 'avisosPush.acciones.confirmada'
              : 'avisosPush.acciones.rechazada',
        });
        return;
      }
      showProfileNotification({
        kind: 'error',
        messageKey: error ? errorMessageKey(error) : 'avisosPush.acciones.errorTitulo',
      });
      const evento = eventoDeConvocatoria(d.ref.uid);
      if (evento) setDestino({ clubUid: d.clubUid, ref: evento });
    };
    if (uid && miembro && clubId === d.clubUid) {
      // Sin conexión, la respuesta queda en la cola offline (§13).
      void ejecutar(
        {
          tipo: 'respuesta_convocatoria',
          datos: {
            convId: d.ref.uid,
            jugadorUid,
            respondidoPor: miembro.persona_uid,
            respuesta,
            equipoSalud: null,
          },
        },
        { clubId, actorUid: uid },
      )
        .then(async (resultado) => {
          if (resultado.estado === 'pendiente') {
            await quitarDelCentro(r.notificacionId);
            showProfileNotification({ kind: 'info', messageKey: 'offline.guardadoSinConexion' });
            return;
          }
          if (d.notificacionUid) await marcarLeida(uid, d.notificacionUid).catch(() => undefined);
          await quitarDelCentro(r.notificacionId);
          avisar(true);
        })
        .catch((e: unknown) => avisar(false, e));
      return;
    }
    void responderDesdeAccion(r, t).then((res) => {
      if (res !== 'ignorada') avisar(res === 'ok');
    });
  });

  useEffect(() => {
    // La app se abrió desde una notificación: se atiende en cuanto termina el montaje.
    const inicial = respuestaInicial();
    if (inicial) void Promise.resolve().then(() => atender(inicial));
    return escucharRespuestas((r) => atender(r));
  }, []);

  const posponer = useCallback(() => setPospuesto(true), []);

  const value = useMemo<PushContextValue>(
    () => ({
      permiso,
      pospuesto,
      pedirPermiso,
      posponer,
      destinoPendiente,
      abrirEnlace,
      completarDestino,
    }),
    [permiso, pospuesto, pedirPermiso, posponer, destinoPendiente, abrirEnlace, completarDestino],
  );
  return <PushContext.Provider value={value}>{children}</PushContext.Provider>;
}

export function usePush(): PushContextValue {
  const context = useContext(PushContext);
  if (!context) throw new Error('usePush debe usarse dentro de <PushProvider>');
  return context;
}
