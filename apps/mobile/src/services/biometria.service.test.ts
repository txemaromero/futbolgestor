import * as Sharing from 'expo-sharing';
import { describe, expect, it } from 'vitest';

import { fileSystemMock, localAuthMock, memoryStorage } from '../../test/mocks/libraries';
import { clavesAjustes, guardarAjuste, leerAjuste } from './ajustes.service';
import {
  autenticarBiometria,
  biometriaActivada,
  disponibilidadBiometria,
  guardarBiometria,
  guardarSalida,
  leerSalida,
} from './biometria.service';
import { compartirTexto } from './ficheros.service';

describe('biometría (§14, ADR-0066)', () => {
  it('disponible con sensor y huella o cara registrada; los métodos que ofrece', async () => {
    localAuthMock.tipos.mockResolvedValue([2, 1]);
    expect(await disponibilidadBiometria()).toEqual({
      disponible: true,
      metodos: ['cara', 'huella'],
    });
    localAuthMock.enrolled.mockResolvedValue(false);
    expect((await disponibilidadBiometria()).disponible).toBe(false);
    localAuthMock.hasHardware.mockRejectedValue(new Error('nativo'));
    expect(await disponibilidadBiometria()).toEqual({ disponible: false, metodos: [] });
  });

  it('autenticar: ok, cancelado, no disponible o fallo, con los textos de la app', async () => {
    const textos = { titulo: 'Desbloquea', cancelar: 'Cancelar' };
    expect(await autenticarBiometria(textos)).toBe('ok');
    expect(localAuthMock.authenticate).toHaveBeenCalledWith({
      promptMessage: 'Desbloquea',
      cancelLabel: 'Cancelar',
    });
    localAuthMock.authenticate.mockResolvedValueOnce({ success: false, error: 'user_cancel' });
    expect(await autenticarBiometria(textos)).toBe('cancelado');
    localAuthMock.authenticate.mockResolvedValueOnce({ success: false, error: 'not_enrolled' });
    expect(await autenticarBiometria(textos)).toBe('no_disponible');
    localAuthMock.authenticate.mockRejectedValueOnce(new Error('nativo'));
    expect(await autenticarBiometria(textos)).toBe('fallo');
  });

  it('la preferencia es de cada usuario en este dispositivo', async () => {
    expect(await biometriaActivada('u-1')).toBe(false);
    await guardarBiometria('u-1', true);
    expect(await biometriaActivada('u-1')).toBe(true);
    expect(await biometriaActivada('u-2')).toBe(false);
    await guardarBiometria('u-1', false);
    expect(memoryStorage.has('futbolgestor:ajustes:biometria:u-1')).toBe(false);
  });

  it('última salida a segundo plano', async () => {
    expect(await leerSalida()).toBeNull();
    await guardarSalida(1234);
    expect(await leerSalida()).toBe(1234);
    await guardarSalida(null);
    expect(await leerSalida()).toBeNull();
  });
});

describe('ajustes del dispositivo', () => {
  it('se guardan fuera de la caché de datos (no se borran al cerrar sesión)', async () => {
    await guardarAjuste(clavesAjustes.introduccion('u-1', 'jugador'), 'si');
    expect([...memoryStorage.keys()]).toEqual(['futbolgestor:ajustes:introduccion:u-1:jugador']);
    expect(await leerAjuste(clavesAjustes.introduccion('u-1', 'jugador'))).toBe('si');
    expect(await leerAjuste('otra')).toBeNull();
  });
});

describe('compartir un texto como fichero (exportar mis datos)', () => {
  it('lo escribe en la carpeta temporal y abre la hoja de compartir', async () => {
    await compartirTexto('datos.json', '{"a":1}', 'application/json', 'Mis datos');
    expect(fileSystemMock.escritos.get('file:///cache/documentos/datos.json')).toBe('{"a":1}');
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/documentos/datos.json', {
      mimeType: 'application/json',
      dialogTitle: 'Mis datos',
    });
  });
});
