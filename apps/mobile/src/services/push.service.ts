import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { getLocales } from 'expo-localization';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';

import {
  ACCION_CONFIRMAR,
  ACCION_NO_PUEDO,
  ACCION_NO_PUEDO_MOTIVO,
  CANAL_NORMAL,
  CANAL_URGENTE,
  CATEGORIA_CONVOCATORIA,
  SONIDO_URGENTE,
  TIPOS_URGENTES,
  datosPush,
  eventoDeConvocatoria,
  respuestaDeAccion,
  urlNotificacion,
  type DatosPush,
} from '../domain/bandeja';
import { getAuthInstance } from '../firebase';
import { createTranslator, isLanguage, resolveLanguage } from '../i18n/translate';
import type { TranslateFn } from '../i18n/types';
import { clavesAjustes, leerAjuste } from './ajustes.service';
import { marcarLeida, responderConvocatoriaRemota } from './notifications.service';

/**
 * Push con `expo-notifications` (§12, Fase 9; ADR-0062): permisos, token de Expo, canales de
 * Android, categoría con las acciones rápidas y respuestas a las notificaciones.
 *
 * En Expo Go no hay push remoto (Android, SDK 53+): todo devuelve «no disponible» y la app
 * sigue funcionando con la bandeja y los avisos inline.
 */

export type EstadoPermiso = 'concedido' | 'pendiente' | 'denegado' | 'no_disponible';

/** Respuesta a una notificación (toque o acción), sin depender de los tipos nativos. */
export interface RespuestaPush {
  accion: string;
  /** Identificador de la notificación mostrada (para quitarla del centro de notificaciones). */
  notificacionId: string;
  datos: DatosPush | null;
  /** Lo escrito en la acción con texto («No puedo (motivo)», BL-21). */
  texto?: string;
}

export function pushDisponible(): boolean {
  return (Platform.OS === 'ios' || Platform.OS === 'android') && !isRunningInExpoGo();
}

function estadoDe(p: Notifications.NotificationPermissionsStatus): EstadoPermiso {
  if (p.granted || p.ios?.status === IosAuthorizationStatus.PROVISIONAL) {
    return 'concedido';
  }
  return p.status === 'denied' && !p.canAskAgain ? 'denegado' : 'pendiente';
}

export async function estadoPermiso(): Promise<EstadoPermiso> {
  if (!pushDisponible()) return 'no_disponible';
  try {
    return estadoDe(await Notifications.getPermissionsAsync());
  } catch {
    return 'no_disponible';
  }
}

/**
 * Pide el permiso del sistema (después de la explicación de la app). En Android 13+ el diálogo
 * no aparece si no hay ningún canal: se crean antes.
 */
export async function pedirPermiso(t: TranslateFn): Promise<EstadoPermiso> {
  if (!pushDisponible()) return 'no_disponible';
  await configurarNotificaciones(t);
  return estadoDe(
    await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    }),
  );
}

/** ID del proyecto de EAS: lo exige el token de Expo (`EXPO_PUBLIC_EAS_PROJECT_ID`). */
export function projectIdEas(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined;
  const id = extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

/** Token de Expo del dispositivo o `null` (sin permiso, sin proyecto de EAS o sin red). */
export async function obtenerToken(): Promise<string | null> {
  const projectId = projectIdEas();
  if (!pushDisponible() || !projectId) return null;
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch {
    // Sin conexión con los servidores de Expo: se reintenta en el siguiente arranque.
    return null;
  }
}

/** El sistema puede renovar el token nativo: hay que volver a registrar el de Expo. */
export function escucharCambiosDeToken(alCambiar: () => void): () => void {
  if (!pushDisponible()) return () => undefined;
  const sub = Notifications.addPushTokenListener(() => alCambiar());
  return () => sub.remove();
}

let configurado: string | null = null;

/**
 * Canales (normal y urgente, con su sonido) y la categoría de la convocatoria con «Confirmar»,
 * «No puedo» y «No puedo (motivo)», que pide escribirlo en la notificación (BL-21), en el
 * idioma de la app. En Android las acciones no abren la app: las atiende la tarea en segundo
 * plano con la callable (ADR-0062); en iOS la abren para poder escribirla.
 */
export async function configurarNotificaciones(t: TranslateFn): Promise<void> {
  if (!pushDisponible()) return;
  const clave = t('avisosPush.acciones.confirmar');
  if (configurado === clave) return;
  configurado = clave;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CANAL_NORMAL, {
        name: t('avisosPush.canales.normal'),
        importance: AndroidImportance.DEFAULT,
      });
      await Notifications.setNotificationChannelAsync(CANAL_URGENTE, {
        name: t('avisosPush.canales.urgente'),
        description: t('avisosPush.canales.urgenteDescripcion'),
        importance: AndroidImportance.MAX,
        sound: SONIDO_URGENTE,
        vibrationPattern: [0, 400, 200, 400],
      });
    }
    const abreLaApp = Platform.OS !== 'android';
    await Notifications.setNotificationCategoryAsync(CATEGORIA_CONVOCATORIA, [
      {
        identifier: ACCION_CONFIRMAR,
        buttonTitle: t('avisosPush.acciones.confirmar'),
        options: { opensAppToForeground: abreLaApp },
      },
      {
        identifier: ACCION_NO_PUEDO,
        buttonTitle: t('avisosPush.acciones.noPuedo'),
        options: { opensAppToForeground: abreLaApp, isDestructive: true },
      },
      {
        identifier: ACCION_NO_PUEDO_MOTIVO,
        buttonTitle: t('avisosPush.acciones.noPuedoMotivo'),
        textInput: {
          submitButtonTitle: t('avisosPush.acciones.enviar'),
          placeholder: t('avisosPush.acciones.motivoPlaceholder'),
        },
        options: { opensAppToForeground: abreLaApp, isDestructive: true },
      },
    ]);
  } catch {
    configurado = null;
  }
}

/**
 * Con la app abierta, el aviso llega por el canal inline y la bandeja: el push no muestra
 * banner, solo queda en el centro de notificaciones (y suena si es urgente).
 */
export function configurarPrimerPlano(): void {
  if (!pushDisponible()) return;
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const tipo = (n.request.content.data as { tipo?: unknown } | undefined)?.tipo;
      return {
        shouldShowBanner: false,
        shouldShowList: true,
        shouldPlaySound: TIPOS_URGENTES.includes(tipo as never),
        shouldSetBadge: true,
      };
    },
  });
}

function respuestaDe(r: Notifications.NotificationResponse): RespuestaPush {
  return {
    accion: r.actionIdentifier,
    notificacionId: r.notification.request.identifier,
    datos: datosPush(r.notification.request.content.data),
    ...(r.userText ? { texto: r.userText } : {}),
  };
}

/**
 * Respuestas (toques y acciones) con la app en marcha. En Android, con la app en segundo
 * plano, las acciones las atiende la tarea (`registrarTareaAcciones`): aquí se ignoran para no
 * responder dos veces.
 */
export function escucharRespuestas(alResponder: (r: RespuestaPush) => void): () => void {
  if (!pushDisponible()) return () => undefined;
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    const respuesta = respuestaDe(r);
    const esAccion = respuestaDeAccion(respuesta.accion) !== null;
    if (esAccion && Platform.OS === 'android' && AppState.currentState !== 'active') return;
    alResponder(respuesta);
    Notifications.clearLastNotificationResponse();
  });
  return () => sub.remove();
}

/** Notificación con la que se abrió la app (arranque en frío), una sola vez. */
export function respuestaInicial(): RespuestaPush | null {
  if (!pushDisponible()) return null;
  const r = Notifications.getLastNotificationResponse();
  if (!r) return null;
  Notifications.clearLastNotificationResponse();
  return respuestaDe(r);
}

export async function quitarDelCentro(notificacionId: string): Promise<void> {
  if (!pushDisponible()) return;
  await Notifications.dismissNotificationAsync(notificacionId).catch(() => undefined);
}

export async function fijarContador(n: number): Promise<void> {
  if (!pushDisponible()) return;
  await Notifications.setBadgeCountAsync(n).catch(() => false);
}

// ---------------------------------------------------------------------------------------
// Acción rápida con la app cerrada (Android): tarea en segundo plano + callable
// ---------------------------------------------------------------------------------------

export const TAREA_ACCIONES = 'futbolgestor-acciones-push';

/**
 * Responde a la convocatoria desde una acción rápida mediante la callable (la app no tiene
 * pantalla ni contexto). Si falla, deja un aviso local que abre el evento para responder.
 */
export async function responderDesdeAccion(
  r: RespuestaPush,
  t: TranslateFn,
): Promise<'ok' | 'error' | 'ignorada'> {
  const respuesta = respuestaDeAccion(r.accion, r.texto);
  const d = r.datos;
  if (!respuesta || !d || d.ref.tipo !== 'convocatoria' || !d.jugadorUid) return 'ignorada';
  try {
    const auth = getAuthInstance();
    await auth.authStateReady();
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('sin sesión');
    await responderConvocatoriaRemota({
      clubUid: d.clubUid,
      convocatoriaUid: d.ref.uid,
      jugadorUid: d.jugadorUid,
      estado: respuesta.estado,
      ...(respuesta.comentario ? { comentario: respuesta.comentario } : {}),
    });
    if (d.notificacionUid) await marcarLeida(uid, d.notificacionUid).catch(() => undefined);
    await quitarDelCentro(r.notificacionId);
    return 'ok';
  } catch {
    const evento = eventoDeConvocatoria(d.ref.uid);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: t('avisosPush.acciones.errorTitulo'),
        body: t('avisosPush.acciones.errorCuerpo'),
        data: {
          url: urlNotificacion(
            evento ? { clubUid: d.clubUid, ref: { tipo: evento.tipo, uid: evento.uid } } : d,
          ),
        },
      },
      trigger: null,
    }).catch(() => undefined);
    return 'error';
  }
}

/**
 * Define y registra la tarea de las acciones (Android). Debe llamarse al cargar el módulo de
 * entrada (`index.ts`), antes de montar la app, para que exista al arrancar sin interfaz.
 */
export function registrarTareaAcciones(): void {
  if (Platform.OS !== 'android' || !pushDisponible()) return;
  try {
    TaskManager.defineTask<Notifications.NotificationTaskPayload>(
      TAREA_ACCIONES,
      async ({ data, error }) => {
        if (error || !data || !('actionIdentifier' in data)) return;
        // Sin interfaz no se puede leer el perfil: el idioma que la app guardó de él o, si sigue
        // al dispositivo, el del móvil (BL-27).
        const elegido = await leerAjuste(clavesAjustes.idiomaPerfil);
        const idiomas = getLocales().map((l) => l.languageCode);
        const t = createTranslator(resolveLanguage(isLanguage(elegido) ? elegido : null, idiomas));
        await responderDesdeAccion(respuestaDe(data), t);
      },
    );
    void Notifications.registerTaskAsync(TAREA_ACCIONES).catch(() => undefined);
  } catch {
    // Sin el módulo nativo (p. ej. un build antiguo): las acciones abrirán la app.
  }
}
