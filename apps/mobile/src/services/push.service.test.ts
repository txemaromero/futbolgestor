import {
  deleteDoc,
  limit,
  onSnapshot,
  orderBy,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createMockBatch,
  mockQuerySnapshot,
  SERVER_TIMESTAMP,
  type MockRef,
} from '../../test/mocks/firebase-firestore';
import {
  expoConstants,
  expoNotifications,
  expoRoot,
  mockAuth,
  permisoPush,
  taskManager,
} from '../../test/mocks/libraries';
import { __mockControls } from '../../test/mocks/react-native.mjs';
import { __setDeviceLocales } from '../../test/mocks/expo-localization';
import { createTranslator } from '../i18n';
import { clavesAjustes, guardarAjuste } from './ajustes.service';
import { signOut } from './auth.service';
import { recordarPendientes } from './convocatorias.service';
import {
  __dispositivoRegistrado,
  marcarLeida,
  marcarTodasLeidas,
  olvidarDispositivo,
  registrarDispositivo,
  responderConvocatoriaRemota,
  subscribeBandeja,
} from './notifications.service';
import {
  configurarNotificaciones,
  configurarPrimerPlano,
  escucharCambiosDeToken,
  escucharRespuestas,
  estadoPermiso,
  fijarContador,
  obtenerToken,
  pedirPermiso,
  projectIdEas,
  pushDisponible,
  registrarTareaAcciones,
  respuestaInicial,
  responderDesdeAccion,
  type RespuestaPush,
} from './push.service';

const t = createTranslator('es');
const path = (ref: unknown) => (ref as MockRef).path;

const respuestaNativa = (accion: string, data: Record<string, unknown>) => ({
  actionIdentifier: accion,
  notification: { request: { identifier: 'not-1', content: { data } } },
});

const datosConvocatoria = {
  club_uid: 'club-a',
  ref_tipo: 'convocatoria',
  ref_uid: 'partido_p1',
  notificacion_uid: 'n-1',
  jugador_uid: 'p-ana',
  tipo: 'convocatoria_publicada',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('notifications.service · bandeja y dispositivos', () => {
  it('escucha la bandeja ordenada por fecha y limitada', () => {
    const onData = vi.fn();
    subscribeBandeja('u-1', onData, vi.fn());
    expect(orderBy).toHaveBeenCalledWith('creado_en', 'desc');
    expect(limit).toHaveBeenCalledWith(100);
    const [, next] = vi.mocked(onSnapshot).mock.calls[0]!;
    (next as (s: unknown) => void)(
      mockQuerySnapshot([
        {
          path: 'users/u-1/notificaciones/n-1',
          data: { tipo: 'gol', leida: false, ref: { tipo: 'partido', uid: 'p1' } },
        },
      ]),
    );
    expect(onData).toHaveBeenCalledWith([
      { uid: 'n-1', tipo: 'gol', leida: false, ref: { tipo: 'partido', uid: 'p1' } },
    ]);
  });

  it('la bandeja informa del error de lectura', () => {
    const onError = vi.fn();
    subscribeBandeja('u-1', vi.fn(), onError);
    const [, , fallo] = vi.mocked(onSnapshot).mock.calls[0]!;
    (fallo as (e: unknown) => void)({ code: 'permission-denied' });
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'permission-denied' }));
    expect(where).not.toHaveBeenCalled();
  });

  it('marca como leída solo el campo `leida` (lo único que permiten las reglas)', async () => {
    await marcarLeida('u-1', 'n-1');
    const [ref, data] = vi.mocked(updateDoc).mock.calls[0]!;
    expect(path(ref)).toBe('users/u-1/notificaciones/n-1');
    expect(data).toEqual({ leida: true });

    const batch = createMockBatch();
    vi.mocked(writeBatch).mockReturnValueOnce(batch as never);
    await marcarTodasLeidas('u-1', ['n-1', 'n-2']);
    expect(batch.update.mock.calls.map(([r, d]) => [path(r), d])).toEqual([
      ['users/u-1/notificaciones/n-1', { leida: true }],
      ['users/u-1/notificaciones/n-2', { leida: true }],
    ]);
    expect(batch.commit).toHaveBeenCalled();

    await marcarTodasLeidas('u-1', []);
    expect(writeBatch).toHaveBeenCalledTimes(1);
  });

  it('registra el dispositivo con ID determinista y lo borra al cerrar sesión', async () => {
    await registrarDispositivo('u-1', 'ExponentPushToken[abc]', 'android', 'en');
    const [ref, data] = vi.mocked(setDoc).mock.calls[0]!;
    expect(path(ref)).toBe('users/u-1/dispositivos/ExponentPushToken_abc_');
    expect(data).toEqual({
      expo_push_token: 'ExponentPushToken[abc]',
      plataforma: 'android',
      idioma: 'en',
      actualizado_en: SERVER_TIMESTAMP,
    });
    expect(__dispositivoRegistrado()).toEqual({ uid: 'u-1', token: 'ExponentPushToken[abc]' });

    // Otro usuario: no toca el dispositivo.
    await olvidarDispositivo('u-2');
    expect(deleteDoc).not.toHaveBeenCalled();

    await signOut();
    expect(path(vi.mocked(deleteDoc).mock.calls[0]![0])).toBe(
      'users/u-1/dispositivos/ExponentPushToken_abc_',
    );
    expect(__dispositivoRegistrado()).toBeNull();
  });

  it('un fallo al borrar el dispositivo no impide cerrar sesión', async () => {
    await registrarDispositivo('u-1', 'ExponentPushToken[abc]', 'ios', 'es');
    vi.mocked(deleteDoc).mockRejectedValueOnce(new Error('offline'));
    await expect(olvidarDispositivo('u-1')).resolves.toBeUndefined();
  });

  it('responde por la callable responderConvocatoria', async () => {
    const llamar = vi.fn(async () => ({ data: { estado: 'confirmada', cambiada: true } }));
    vi.mocked(httpsCallable).mockReturnValueOnce(llamar as never);
    const datos = {
      clubUid: 'club-a',
      convocatoriaUid: 'partido_p1',
      jugadorUid: 'p-ana',
      estado: 'confirmada' as const,
    };
    await expect(responderConvocatoriaRemota(datos)).resolves.toEqual({
      estado: 'confirmada',
      cambiada: true,
    });
    expect(vi.mocked(httpsCallable).mock.calls[0]![1]).toBe('responderConvocatoria');
    expect(llamar).toHaveBeenCalledWith(datos);
  });
});

describe('convocatorias.service · recordar a pendientes', () => {
  it('llama a la callable recordarConvocatoria con el club y la convocatoria', async () => {
    const llamar = vi.fn(async () => ({ data: { pendientes: 2, notificados: 1 } }));
    vi.mocked(httpsCallable).mockReturnValueOnce(llamar as never);
    await expect(recordarPendientes('club-a', 'partido_p1')).resolves.toEqual({
      pendientes: 2,
      notificados: 1,
    });
    expect(vi.mocked(httpsCallable).mock.calls[0]![1]).toBe('recordarConvocatoria');
    expect(llamar).toHaveBeenCalledWith({ clubUid: 'club-a', convocatoriaUid: 'partido_p1' });
  });
});

describe('push.service · permisos, token y configuración', () => {
  it('no hay push en Expo Go', async () => {
    expoRoot.isRunningInExpoGo.mockReturnValue(true);
    expect(pushDisponible()).toBe(false);
    expect(await estadoPermiso()).toBe('no_disponible');
    expect(await pedirPermiso(t)).toBe('no_disponible');
    expect(await obtenerToken()).toBeNull();
    expect(respuestaInicial()).toBeNull();
    escucharRespuestas(vi.fn())();
    escucharCambiosDeToken(vi.fn())();
    configurarPrimerPlano();
    registrarTareaAcciones();
    await fijarContador(3);
    expect(expoNotifications.getPermissionsAsync).not.toHaveBeenCalled();
    expect(expoNotifications.setNotificationHandler).not.toHaveBeenCalled();
    expect(expoNotifications.setBadgeCountAsync).not.toHaveBeenCalled();
  });

  it('traduce el permiso del sistema', async () => {
    expect(await estadoPermiso()).toBe('concedido');
    expoNotifications.getPermissionsAsync.mockResolvedValueOnce(permisoPush('undetermined'));
    expect(await estadoPermiso()).toBe('pendiente');
    expoNotifications.getPermissionsAsync.mockResolvedValueOnce(permisoPush('denied', true));
    expect(await estadoPermiso()).toBe('pendiente');
    expoNotifications.getPermissionsAsync.mockResolvedValueOnce(permisoPush('denied', false));
    expect(await estadoPermiso()).toBe('denegado');
    expoNotifications.getPermissionsAsync.mockResolvedValueOnce({
      ...permisoPush('denied', false),
      ios: { status: 3 },
    } as never);
    expect(await estadoPermiso()).toBe('concedido');
    expoNotifications.getPermissionsAsync.mockRejectedValueOnce(new Error('nativo'));
    expect(await estadoPermiso()).toBe('no_disponible');
  });

  it('pedir permiso crea antes los canales (Android 13+) y pide alerta, contador y sonido', async () => {
    __mockControls.setPlatformOS('android');
    expoNotifications.requestPermissionsAsync.mockResolvedValueOnce(permisoPush('denied', false));
    expect(await pedirPermiso(createTranslator('en'))).toBe('denegado');
    expect(expoNotifications.setNotificationChannelAsync).toHaveBeenCalledWith('urgente', {
      name: 'Last-minute changes',
      description: 'Date, time or venue changes and cancelled events.',
      importance: 7,
      sound: 'urgente.wav',
      vibrationPattern: [0, 400, 200, 400],
    });
    expect(expoNotifications.requestPermissionsAsync).toHaveBeenCalledWith({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    });
    // En Android las acciones no abren la app (las atiende la tarea).
    const [id, acciones] = expoNotifications.setNotificationCategoryAsync.mock
      .calls[0] as unknown as [
      string,
      {
        identifier: string;
        buttonTitle: string;
        options: Record<string, unknown>;
        textInput?: unknown;
      }[],
    ];
    expect(id).toBe('convocatoria');
    expect(
      acciones.map((a) => [a.identifier, a.buttonTitle, a.options.opensAppToForeground]),
    ).toEqual([
      ['confirmar', 'Confirm', false],
      ['no_puedo', "Can't make it", false],
      ['no_puedo_motivo', "Can't make it (reason)", false],
    ]);
    // La tercera pide escribir el motivo en la notificación (BL-21).
    expect(acciones[2]?.textInput).toEqual({
      submitButtonTitle: 'Send',
      placeholder: "Why can't you make it?",
    });
    expect(acciones[1]?.textInput).toBeUndefined();
  });

  it('en iOS no hay canales y las acciones abren la app; no repite la configuración', async () => {
    await configurarNotificaciones(t);
    await configurarNotificaciones(t);
    expect(expoNotifications.setNotificationChannelAsync).not.toHaveBeenCalled();
    expect(expoNotifications.setNotificationCategoryAsync).toHaveBeenCalledTimes(1);
    const acciones = expoNotifications.setNotificationCategoryAsync.mock
      .calls[0]![1] as unknown as {
      options: { opensAppToForeground: boolean };
    }[];
    expect(acciones.every((a) => a.options.opensAppToForeground)).toBe(true);

    // Si falla, se reintenta en la siguiente llamada.
    const en = createTranslator('en');
    expoNotifications.setNotificationCategoryAsync.mockRejectedValueOnce(new Error('x'));
    await configurarNotificaciones(en);
    await configurarNotificaciones(en);
    expect(expoNotifications.setNotificationCategoryAsync).toHaveBeenCalledTimes(3);
  });

  it('el token necesita el proyecto de EAS', async () => {
    expect(projectIdEas()).toBeNull();
    expect(await obtenerToken()).toBeNull();
    expoConstants.default.easConfig = { projectId: 'eas-2' };
    expect(projectIdEas()).toBe('eas-2');
    expoConstants.default.expoConfig.extra = { eas: { projectId: 'eas-1' } };
    expect(await obtenerToken()).toBe('ExponentPushToken[test]');
    expect(expoNotifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'eas-1' });
    expoNotifications.getExpoPushTokenAsync.mockRejectedValueOnce(new Error('sin red'));
    expect(await obtenerToken()).toBeNull();
  });

  it('con la app abierta no muestra banner y solo suena lo urgente', async () => {
    configurarPrimerPlano();
    const { handleNotification } = expoNotifications.setNotificationHandler.mock.calls[0]![0] as {
      handleNotification: (n: unknown) => Promise<Record<string, boolean>>;
    };
    const aviso = (tipo: string) => ({ request: { content: { data: { tipo } } } });
    expect(await handleNotification(aviso('cambio_evento'))).toEqual({
      shouldShowBanner: false,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    });
    expect((await handleNotification(aviso('gol'))).shouldPlaySound).toBe(false);
  });

  it('avisa de la renovación del token y fija el contador', async () => {
    const alCambiar = vi.fn();
    escucharCambiosDeToken(alCambiar);
    const listener = expoNotifications.addPushTokenListener.mock.calls[0]![0] as () => void;
    listener();
    expect(alCambiar).toHaveBeenCalled();
    await fijarContador(4);
    expect(expoNotifications.setBadgeCountAsync).toHaveBeenCalledWith(4);
  });
});

describe('push.service · respuestas', () => {
  it('entrega toques y acciones y limpia la última respuesta', () => {
    const alResponder = vi.fn();
    escucharRespuestas(alResponder);
    const listener = expoNotifications.addNotificationResponseReceivedListener.mock.calls[0]![0];
    listener(respuestaNativa('expo.modules.notifications.actions.DEFAULT', datosConvocatoria));
    expect(alResponder).toHaveBeenCalledWith({
      accion: 'expo.modules.notifications.actions.DEFAULT',
      notificacionId: 'not-1',
      datos: expect.objectContaining({ clubUid: 'club-a', jugadorUid: 'p-ana' }),
    });
    expect(expoNotifications.clearLastNotificationResponse).toHaveBeenCalled();
  });

  it('en Android con la app en segundo plano, las acciones son de la tarea', async () => {
    __mockControls.setPlatformOS('android');
    const { AppState } = await import('react-native');
    AppState.currentState = 'background';
    const alResponder = vi.fn();
    escucharRespuestas(alResponder);
    const listener = expoNotifications.addNotificationResponseReceivedListener.mock.calls[0]![0];
    listener(respuestaNativa('confirmar', datosConvocatoria));
    expect(alResponder).not.toHaveBeenCalled();
    listener(respuestaNativa('expo.modules.notifications.actions.DEFAULT', datosConvocatoria));
    expect(alResponder).toHaveBeenCalledTimes(1);
    AppState.currentState = 'active';
  });

  it('respuesta inicial (arranque en frío) una sola vez', () => {
    expect(respuestaInicial()).toBeNull();
    expoNotifications.getLastNotificationResponse.mockReturnValueOnce(
      respuestaNativa('confirmar', datosConvocatoria),
    );
    expect(respuestaInicial()?.accion).toBe('confirmar');
    expect(expoNotifications.clearLastNotificationResponse).toHaveBeenCalled();
  });

  const accion = (a: string, data: Record<string, unknown> = datosConvocatoria): RespuestaPush => ({
    accion: a,
    notificacionId: 'not-1',
    datos: {
      clubUid: String(data.club_uid),
      ref: { tipo: data.ref_tipo as 'convocatoria', uid: String(data.ref_uid) },
      tipo: null,
      notificacionUid: (data.notificacion_uid as string) ?? null,
      jugadorUid: (data.jugador_uid as string) ?? null,
    },
  });

  it('acción con la app cerrada: callable, marca leída y quita la notificación', async () => {
    const llamar = vi.fn(async () => ({ data: { estado: 'rechazada', cambiada: true } }));
    vi.mocked(httpsCallable).mockReturnValueOnce(llamar as never);
    expect(await responderDesdeAccion(accion('no_puedo'), t)).toBe('ok');
    expect(llamar).toHaveBeenCalledWith({
      clubUid: 'club-a',
      convocatoriaUid: 'partido_p1',
      jugadorUid: 'p-ana',
      estado: 'rechazada',
    });
    expect(path(vi.mocked(updateDoc).mock.calls[0]![0])).toBe('users/u-1/notificaciones/n-1');
    expect(expoNotifications.dismissNotificationAsync).toHaveBeenCalledWith('not-1');
  });

  it('«No puedo (motivo)» con la app cerrada: la callable recibe lo escrito (BL-21)', async () => {
    const llamar = vi.fn(async () => ({ data: { estado: 'rechazada', cambiada: true } }));
    vi.mocked(httpsCallable).mockReturnValueOnce(llamar as never);
    const r = { ...accion('no_puedo_motivo'), texto: ' Tengo un examen ' };
    expect(await responderDesdeAccion(r, t)).toBe('ok');
    expect(llamar).toHaveBeenCalledWith({
      clubUid: 'club-a',
      convocatoriaUid: 'partido_p1',
      jugadorUid: 'p-ana',
      estado: 'rechazada',
      comentario: 'Tengo un examen',
    });
  });

  it('si falla deja un aviso local que abre el evento', async () => {
    const llamar = vi.fn(async () => {
      throw { code: 'functions/failed-precondition' };
    });
    vi.mocked(httpsCallable).mockReturnValueOnce(llamar as never);
    expect(await responderDesdeAccion(accion('confirmar'), t)).toBe('error');
    expect(expoNotifications.scheduleNotificationAsync).toHaveBeenCalledWith({
      content: {
        title: 'No se pudo guardar tu respuesta',
        body: 'Abre la convocatoria para responder.',
        data: { url: 'futbolgestor://n/club-a/partido/p1' },
      },
      trigger: null,
    });
  });

  it('sin sesión también falla; toques y datos incompletos se ignoran', async () => {
    mockAuth.currentUser = null;
    expect(await responderDesdeAccion(accion('confirmar'), t)).toBe('error');
    expect(
      await responderDesdeAccion(accion('expo.modules.notifications.actions.DEFAULT'), t),
    ).toBe('ignorada');
    expect(
      await responderDesdeAccion(
        accion('confirmar', { ...datosConvocatoria, jugador_uid: null }),
        t,
      ),
    ).toBe('ignorada');
    expect(
      await responderDesdeAccion(
        accion('confirmar', { ...datosConvocatoria, ref_tipo: 'partido', ref_uid: 'p1' }),
        t,
      ),
    ).toBe('ignorada');
  });

  it('la tarea de las acciones solo existe en Android y responde con la callable', async () => {
    registrarTareaAcciones();
    expect(taskManager.defineTask).not.toHaveBeenCalled();

    __mockControls.setPlatformOS('android');
    registrarTareaAcciones();
    expect(expoNotifications.registerTaskAsync).toHaveBeenCalledWith('futbolgestor-acciones-push');
    const [nombre, tarea] = taskManager.defineTask.mock.calls[0] as unknown as [
      string,
      (p: { data: unknown; error: unknown }) => Promise<void>,
    ];
    expect(nombre).toBe('futbolgestor-acciones-push');

    const llamar = vi.fn(async () => ({ data: { estado: 'confirmada', cambiada: true } }));
    vi.mocked(httpsCallable).mockReturnValueOnce(llamar as never);
    await tarea({ data: respuestaNativa('confirmar', datosConvocatoria), error: null });
    expect(llamar).toHaveBeenCalledTimes(1);
    // En segundo plano, Android entrega lo escrito en `userText` (BL-21).
    const conTexto = vi.fn(async () => ({ data: { estado: 'rechazada', cambiada: true } }));
    vi.mocked(httpsCallable).mockReturnValueOnce(conTexto as never);
    await tarea({
      data: { ...respuestaNativa('no_puedo_motivo', datosConvocatoria), userText: 'Lesión' },
      error: null,
    });
    expect(conTexto).toHaveBeenCalledWith(
      expect.objectContaining({ estado: 'rechazada', comentario: 'Lesión' }),
    );
    // Notificaciones sin acción (push silencioso) o con error: nada.
    await tarea({ data: { data: { dataString: '{}' } }, error: null });
    await tarea({ data: null, error: { message: 'x' } });
    expect(llamar).toHaveBeenCalledTimes(1);

    taskManager.defineTask.mockImplementationOnce(() => {
      throw new Error('sin módulo');
    });
    expect(() => registrarTareaAcciones()).not.toThrow();
  });

  it('con la app cerrada, el aviso de error sale en el idioma del perfil guardado (BL-27)', async () => {
    __mockControls.setPlatformOS('android');
    registrarTareaAcciones();
    const tarea = taskManager.defineTask.mock.calls[0]![1] as unknown as (p: {
      data: unknown;
      error: unknown;
    }) => Promise<void>;
    const falla = () =>
      vi.mocked(httpsCallable).mockReturnValueOnce(
        vi.fn(async () => {
          throw { code: 'functions/unavailable' };
        }) as never,
      );
    const titulo = () =>
      (
        expoNotifications.scheduleNotificationAsync.mock.calls.at(-1)?.[0] as {
          content: { title: string };
        }
      ).content.title;

    // Perfil en inglés con el móvil en español: manda el perfil.
    await guardarAjuste(clavesAjustes.idiomaPerfil, 'en');
    falla();
    await tarea({ data: respuestaNativa('confirmar', datosConvocatoria), error: null });
    expect(titulo()).toBe("Your response couldn't be saved");

    // Perfil en «Idioma del dispositivo» (o nada guardado): el del móvil.
    await guardarAjuste(clavesAjustes.idiomaPerfil, null);
    falla();
    await tarea({ data: respuestaNativa('confirmar', datosConvocatoria), error: null });
    expect(titulo()).toBe('No se pudo guardar tu respuesta');
    __setDeviceLocales(['en-GB']);
    falla();
    await tarea({ data: respuestaNativa('confirmar', datosConvocatoria), error: null });
    expect(titulo()).toBe("Your response couldn't be saved");
  });
});
