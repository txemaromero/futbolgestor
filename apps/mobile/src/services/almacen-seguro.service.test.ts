import AsyncStorage from '@react-native-async-storage/async-storage';
import { AESEncryptionKey } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { memorySecureStore, memoryStorage } from '../../test/mocks/libraries';
import { MARCA_CIFRADO } from '../domain/offline/cifrado';
import { guardarCifrado, leerCifrado, olvidarLlave } from './almacen-seguro.service';

const LLAVE = 'futbolgestor.clave-datos';
const TEXTO = '{"zona":"Rodilla","fase_ciclo":"lútea"}';

// Cada test arranca como una instalación nueva: sin llave guardada ni en memoria (vitest.setup).
beforeEach(() => {
  vi.clearAllMocks();
});

describe('almacén cifrado de la caché y la cola (BL-22)', () => {
  it('guarda cifrado (nada en claro) y lo lee tal cual', async () => {
    await guardarCifrado('futbolgestor:cola:u-1', TEXTO);
    const guardado = memoryStorage.get('futbolgestor:cola:u-1') ?? '';
    expect(guardado.startsWith(MARCA_CIFRADO)).toBe(true);
    expect(guardado).not.toContain('Rodilla');
    expect(Buffer.from(guardado.slice(MARCA_CIFRADO.length), 'base64').toString()).not.toContain(
      'Rodilla',
    );
    expect(await leerCifrado('futbolgestor:cola:u-1')).toBe(TEXTO);
    expect(await leerCifrado('futbolgestor:cola:u-2')).toBeNull();
  });

  it('cada vez con otro nonce: el mismo texto no da el mismo valor', async () => {
    await guardarCifrado('a', TEXTO);
    const antes = memoryStorage.get('a');
    await guardarCifrado('a', TEXTO);
    expect(memoryStorage.get('a')).not.toBe(antes);
    expect(await leerCifrado('a')).toBe(TEXTO);
  });

  it('la llave se crea una vez, va al almacén seguro de este dispositivo y sirve tras reiniciar', async () => {
    await Promise.all([guardarCifrado('a', 'uno'), guardarCifrado('b', 'dos')]);
    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(LLAVE, expect.any(String), {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
    expect(memorySecureStore.get(LLAVE)).toMatch(/^[0-9a-f]{64}$/); // AES-256
    olvidarLlave();
    expect(await leerCifrado('a')).toBe('uno');
    expect(await leerCifrado('b')).toBe('dos');
    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
  });

  it('el valor va ligado a su clave: copiado a otra no se lee y se borra', async () => {
    await guardarCifrado('futbolgestor:cola:u-1', TEXTO);
    memoryStorage.set('futbolgestor:cola:u-2', memoryStorage.get('futbolgestor:cola:u-1') ?? '');
    expect(await leerCifrado('futbolgestor:cola:u-2')).toBeNull();
    expect(memoryStorage.has('futbolgestor:cola:u-2')).toBe(false);
    expect(await leerCifrado('futbolgestor:cola:u-1')).toBe(TEXTO);
  });

  it('lo guardado sin cifrar, dañado o con otra llave no se lee y se borra', async () => {
    memoryStorage.set('claro', '[{"tipo":"asistencia"}]');
    expect(await leerCifrado('claro')).toBeNull();
    expect(memoryStorage.has('claro')).toBe(false);

    await guardarCifrado('dañado', TEXTO);
    memoryStorage.set('dañado', `${memoryStorage.get('dañado')?.slice(0, -4)}AAA=`);
    expect(await leerCifrado('dañado')).toBeNull();
    expect(memoryStorage.has('dañado')).toBe(false);

    await guardarCifrado('viejo', TEXTO);
    // Otro dispositivo, o la llave perdida: se crea una nueva y lo anterior ya no se lee.
    memorySecureStore.clear();
    olvidarLlave();
    expect(await leerCifrado('viejo')).toBeNull();
    expect(memoryStorage.has('viejo')).toBe(false);
  });

  it('una llave guardada dañada se sustituye por otra', async () => {
    memorySecureStore.set(LLAVE, 'no es una llave');
    await guardarCifrado('a', TEXTO);
    expect(memorySecureStore.get(LLAVE)).toMatch(/^[0-9a-f]{64}$/);
    expect(await leerCifrado('a')).toBe(TEXTO);
  });

  it('sin almacén seguro no se escribe nada en claro ni se borra lo guardado; se reintenta después', async () => {
    await guardarCifrado('a', TEXTO);
    olvidarLlave();
    vi.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('keystore'));
    await expect(guardarCifrado('b', TEXTO)).rejects.toThrow('keystore');
    expect(memoryStorage.has('b')).toBe(false);

    vi.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('keystore'));
    await expect(leerCifrado('a')).rejects.toThrow('keystore');
    expect(memoryStorage.has('a')).toBe(true);
    // No se ha creado otra llave encima de la que había.
    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);

    expect(await leerCifrado('a')).toBe(TEXTO);
  });

  it('si no se puede guardar la llave nueva, no se cifra con ella', async () => {
    vi.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('lleno'));
    await expect(guardarCifrado('a', TEXTO)).rejects.toThrow('lleno');
    expect(memoryStorage.has('a')).toBe(false);
    expect(vi.mocked(AsyncStorage.setItem)).not.toHaveBeenCalled();
    await guardarCifrado('a', TEXTO);
    olvidarLlave();
    expect(await leerCifrado('a')).toBe(TEXTO);
  });

  it('usa AES-256 de expo-crypto', async () => {
    const generar = vi.spyOn(AESEncryptionKey, 'generate');
    await guardarCifrado('a', TEXTO);
    expect(generar).toHaveBeenCalledWith(256);
  });
});
