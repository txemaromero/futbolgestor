import { getReactNativePersistence } from 'firebase/auth';
import * as SecureStore from 'expo-secure-store';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStorage } from '../../test/mocks/libraries';
import { MARCA_CIFRADO } from '../domain/offline/cifrado';
import { olvidarLlave } from '../services/almacen-seguro.service';
import { __resetFirebaseForTests, getFirebase } from './index';
import { almacenSesion } from './sesion';

/** Lo que guarda Firebase Auth: el usuario con sus tokens, en JSON. */
const CLAVE = 'firebase:authUser:clave-api:[DEFAULT]';
const USUARIO = JSON.stringify({
  uid: 'u-1',
  email: 'ana@demo.com',
  stsTokenManager: { refreshToken: 'secreto-de-refresco', accessToken: 'token-de-acceso' },
});

// Cada test arranca sin llave ni AsyncStorage (vitest.setup).
beforeEach(() => {
  vi.clearAllMocks();
});

describe('sesión de Firebase Auth cifrada en el dispositivo (BL-26)', () => {
  it('Firebase usa este almacenamiento para la sesión', () => {
    __resetFirebaseForTests();
    getFirebase();
    expect(getReactNativePersistence).toHaveBeenCalledWith(almacenSesion);
    __resetFirebaseForTests();
  });

  it('guarda la sesión cifrada (ni el email ni los tokens en claro) y la lee tal cual', async () => {
    await almacenSesion.setItem(CLAVE, USUARIO);
    const guardado = memoryStorage.get(CLAVE) ?? '';
    expect(guardado.startsWith(MARCA_CIFRADO)).toBe(true);
    for (const secreto of ['ana@demo.com', 'secreto-de-refresco', 'token-de-acceso']) {
      expect(guardado).not.toContain(secreto);
      expect(Buffer.from(guardado.slice(MARCA_CIFRADO.length), 'base64').toString()).not.toContain(
        secreto,
      );
    }
    // Tras reiniciar la app, se sigue leyendo con la llave del almacén seguro.
    olvidarLlave();
    expect(await almacenSesion.getItem(CLAVE)).toBe(USUARIO);
  });

  it('la comprobación de Firebase (escribir y borrar una clave de prueba) funciona', async () => {
    await almacenSesion.setItem('__sak', '1');
    expect(await almacenSesion.getItem('__sak')).toBe('1');
    await almacenSesion.removeItem('__sak');
    expect(memoryStorage.has('__sak')).toBe(false);
    expect(await almacenSesion.getItem('__sak')).toBeNull();
  });

  it('una sesión guardada en claro (antes de BL-26) o copiada a otra clave no se lee y se borra', async () => {
    memoryStorage.set(CLAVE, USUARIO);
    expect(await almacenSesion.getItem(CLAVE)).toBeNull();
    expect(memoryStorage.has(CLAVE)).toBe(false);

    await almacenSesion.setItem(CLAVE, USUARIO);
    const otra = 'firebase:authUser:otra-api:[DEFAULT]';
    memoryStorage.set(otra, memoryStorage.get(CLAVE) ?? '');
    expect(await almacenSesion.getItem(otra)).toBeNull();
    expect(await almacenSesion.getItem(CLAVE)).toBe(USUARIO);
  });

  it('sin llave: leer cuenta como que no hay sesión (sin borrarla) y guardar falla sin escribir', async () => {
    await almacenSesion.setItem(CLAVE, USUARIO);
    const cifrado = memoryStorage.get(CLAVE);
    olvidarLlave();
    vi.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('keystore'));
    await expect(almacenSesion.getItem(CLAVE)).resolves.toBeNull();
    // Un fallo pasajero no la borra: con la llave de nuevo, se lee.
    expect(memoryStorage.get(CLAVE)).toBe(cifrado);
    expect(await almacenSesion.getItem(CLAVE)).toBe(USUARIO);

    olvidarLlave();
    vi.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('keystore'));
    await expect(almacenSesion.setItem('firebase:nueva', USUARIO)).rejects.toThrow('keystore');
    expect(memoryStorage.has('firebase:nueva')).toBe(false);
  });
});
