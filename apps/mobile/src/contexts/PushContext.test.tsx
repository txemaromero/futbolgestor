import { act, screen, waitFor } from '@testing-library/react-native';
import { setDoc, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { __setDeviceLocales } from '../../test/mocks/expo-localization';
import type { MockRef } from '../../test/mocks/firebase-firestore';
import { expoConstants, expoNotifications, permisoPush } from '../../test/mocks/libraries';
import {
  makeMiembro,
  makeProfile,
  renderWithProviders,
} from '../../test/utils/renderWithProviders';
import { useI18n, type I18nContextValue } from '../i18n';
import { clavesAjustes, guardarAjuste, leerAjuste } from '../services/ajustes.service';
import { responderConvocatoria } from '../services/convocatorias.service';
import { PushProvider, usePush } from './PushContext';

vi.mock('../services/convocatorias.service', () => ({
  responderConvocatoria: vi.fn(async () => ({ incidencia: false })),
}));

const path = (ref: unknown) => (ref as MockRef).path;

let push: ReturnType<typeof usePush> | null = null;
const guardar = (valor: ReturnType<typeof usePush>) => {
  push = valor;
};
let i18n: I18nContextValue | null = null;
const guardarI18n = (valor: I18nContextValue) => {
  i18n = valor;
};
function Idioma() {
  const valor = useI18n();
  useEffect(() => guardarI18n(valor), [valor]);
  return null;
}

function Sonda() {
  const valor = usePush();
  useEffect(() => guardar(valor), [valor]);
  return <Text testID="sonda">{JSON.stringify(valor.destinoPendiente)}</Text>;
}

const render = (overrides: Parameters<typeof renderWithProviders>[1] = {}) =>
  renderWithProviders(
    <PushProvider>
      <Sonda />
    </PushProvider>,
    overrides,
  );

const respuesta = (accion: string, data: Record<string, unknown>) => ({
  actionIdentifier: accion,
  notification: { request: { identifier: 'not-1', content: { data } } },
});

const conv = {
  club_uid: 'club-a',
  ref_tipo: 'convocatoria',
  ref_uid: 'partido_p1',
  notificacion_uid: 'n-1',
  jugador_uid: 'p-1',
};

/** Listener de respuestas registrado por el proveedor. */
const responder = async (r: unknown) => {
  const calls = expoNotifications.addNotificationResponseReceivedListener.mock.calls;
  const listener = calls[calls.length - 1]![0];
  await act(async () => listener(r));
};

beforeEach(() => {
  vi.clearAllMocks();
  push = null;
  expoConstants.default.expoConfig.extra = { eas: { projectId: 'eas-1' } };
});

describe('PushProvider', () => {
  it('con permiso registra el token del dispositivo y fija el contador de no leídas', async () => {
    await render({ notifications: { unreadCount: 3 } });
    await waitFor(() => expect(setDoc).toHaveBeenCalled());
    const [ref, data] = vi.mocked(setDoc).mock.calls[0]!;
    expect(path(ref)).toBe('users/u-1/dispositivos/ExponentPushToken_test_');
    expect(data).toMatchObject({ expo_push_token: 'ExponentPushToken[test]', plataforma: 'ios' });
    expect(push?.permiso).toBe('concedido');
    await waitFor(() => expect(expoNotifications.setBadgeCountAsync).toHaveBeenCalledWith(3));
    expect(expoNotifications.setNotificationCategoryAsync).toHaveBeenCalled();
  });

  it('registra el idioma del móvil (no el elegido en la app) y lo actualiza si cambia (BL-27)', async () => {
    __setDeviceLocales(['en-GB']);
    await renderWithProviders(
      <PushProvider>
        <Idioma />
      </PushProvider>,
    );
    await waitFor(() => expect(setDoc).toHaveBeenCalledTimes(1));
    expect(vi.mocked(setDoc).mock.calls[0]![1]).toMatchObject({ idioma: 'en' });

    // Elegir el idioma en la app no cambia el del móvil: no se vuelve a registrar.
    await act(async () => i18n?.setPreference('es'));
    expect(setDoc).toHaveBeenCalledTimes(1);

    // El móvil pasa a español: se registra otra vez con su idioma nuevo.
    __setDeviceLocales(['es-ES']);
    await act(async () => i18n?.setPreference('en'));
    await waitFor(() => expect(setDoc).toHaveBeenCalledTimes(2));
    expect(vi.mocked(setDoc).mock.calls[1]![1]).toMatchObject({ idioma: 'es' });
  });

  it('deja en el móvil el idioma elegido en el perfil para responder con la app cerrada (BL-27)', async () => {
    await render({ auth: { profile: makeProfile({ idioma: 'en' }) } });
    await waitFor(async () => expect(await leerAjuste(clavesAjustes.idiomaPerfil)).toBe('en'));
  });

  it('con el perfil en «Idioma del dispositivo» borra el que hubiera (BL-27)', async () => {
    await guardarAjuste(clavesAjustes.idiomaPerfil, 'en');
    await render({ auth: { profile: makeProfile({ idioma: null }) } });
    await waitFor(async () => expect(await leerAjuste(clavesAjustes.idiomaPerfil)).toBeNull());
  });

  it('mientras el perfil no ha cargado no toca el idioma guardado (BL-27)', async () => {
    await guardarAjuste(clavesAjustes.idiomaPerfil, 'en');
    await render({ auth: { profile: undefined } });
    await waitFor(() => expect(push?.permiso).toBe('concedido'));
    expect(await leerAjuste(clavesAjustes.idiomaPerfil)).toBe('en');
  });

  it('sin permiso no registra nada hasta que el usuario lo concede', async () => {
    expoNotifications.getPermissionsAsync.mockResolvedValue(permisoPush('undetermined'));
    await render();
    await waitFor(() => expect(push?.permiso).toBe('pendiente'));
    expect(setDoc).not.toHaveBeenCalled();

    await act(async () => push?.posponer());
    expect(push?.pospuesto).toBe(true);

    await act(async () => push?.pedirPermiso());
    expect(push?.permiso).toBe('concedido');
    await waitFor(() => expect(setDoc).toHaveBeenCalledTimes(1));
  });

  it('tocar una notificación la marca como leída y deja pendiente su entidad', async () => {
    await render();
    await responder(respuesta('expo.modules.notifications.actions.DEFAULT', conv));
    expect(path(vi.mocked(updateDoc).mock.calls[0]![0])).toBe('users/u-1/notificaciones/n-1');
    expect(push?.destinoPendiente).toEqual({
      clubUid: 'club-a',
      ref: { tipo: 'convocatoria', uid: 'partido_p1' },
    });
    await act(async () => push?.completarDestino());
    expect(push?.destinoPendiente).toBeNull();
    await act(async () =>
      push?.abrirEnlace({ clubUid: 'club-a', ref: { tipo: 'partido', uid: 'p1' } }),
    );
    expect(screen.getByTestId('sonda')).toHaveTextContent(/"p1"/);
    // Sin datos reconocibles: nada.
    await responder(respuesta('expo.modules.notifications.actions.DEFAULT', { x: 1 }));
  });

  it('acción rápida del club activo: escribe con las credenciales del usuario', async () => {
    const { contexts } = await render({
      club: { miembro: makeMiembro({ persona_uid: 'p-madre' }) },
    });
    await responder(respuesta('no_puedo', conv));
    await waitFor(() =>
      expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
        kind: 'success',
        messageKey: 'avisosPush.acciones.rechazada',
      }),
    );
    expect(responderConvocatoria).toHaveBeenCalledWith('club-a', {
      actorUid: 'u-1',
      convId: 'partido_p1',
      jugadorUid: 'p-1',
      respondidoPor: 'p-madre',
      respuesta: { estado: 'rechazada' },
      equipoSalud: null,
    });
    expect(expoNotifications.dismissNotificationAsync).toHaveBeenCalledWith('not-1');
    expect(httpsCallable).not.toHaveBeenCalled();
  });

  it('«No puedo (motivo)» con la app abierta: el motivo «Otro» y lo escrito (BL-21)', async () => {
    await render({ club: { miembro: makeMiembro({ persona_uid: 'p-madre' }) } });
    await responder({ ...respuesta('no_puedo_motivo', conv), userText: 'Cumpleaños de su abuela' });
    await waitFor(() => expect(responderConvocatoria).toHaveBeenCalled());
    expect(vi.mocked(responderConvocatoria).mock.calls[0]?.[1]).toMatchObject({
      respuesta: { estado: 'rechazada', motivo: 'otro', comentario: 'Cumpleaños de su abuela' },
    });
  });

  it('si la respuesta falla avisa del error y abre el evento para responder', async () => {
    vi.mocked(responderConvocatoria).mockRejectedValueOnce(new Error('cerrada'));
    const { contexts } = await render();
    await responder(respuesta('confirmar', conv));
    await waitFor(() =>
      expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
        kind: 'error',
        messageKey: 'errors.unknown',
      }),
    );
    expect(push?.destinoPendiente).toEqual({
      clubUid: 'club-a',
      ref: { tipo: 'partido', uid: 'p1' },
    });
  });

  it('acción de otro club: usa la callable', async () => {
    const llamar = vi.fn(async () => ({ data: { estado: 'confirmada', cambiada: true } }));
    vi.mocked(httpsCallable).mockReturnValue(llamar as never);
    const { contexts } = await render();
    await responder(respuesta('confirmar', { ...conv, club_uid: 'club-b' }));
    await waitFor(() =>
      expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
        kind: 'success',
        messageKey: 'avisosPush.acciones.confirmada',
      }),
    );
    expect(llamar).toHaveBeenCalledWith(expect.objectContaining({ clubUid: 'club-b' }));
    expect(responderConvocatoria).not.toHaveBeenCalled();

    // Una acción que no es de convocatoria se ignora.
    await responder(respuesta('confirmar', { ...conv, ref_tipo: 'partido', ref_uid: 'p1' }));
    expect(llamar).toHaveBeenCalledTimes(1);
  });

  it('atiende la notificación con la que se abrió la app', async () => {
    expoNotifications.getLastNotificationResponse.mockReturnValueOnce(
      respuesta('expo.modules.notifications.actions.DEFAULT', {
        url: 'futbolgestor://n/club-a/salud/s1',
      }),
    );
    await render();
    await waitFor(() =>
      expect(push?.destinoPendiente).toEqual({
        clubUid: 'club-a',
        ref: { tipo: 'salud', uid: 's1' },
      }),
    );
  });
});
