import * as LocalAuthentication from 'expo-local-authentication';

import {
  resultadoDeError,
  type MetodoBiometrico,
  type ResultadoBiometria,
} from '../domain/seguridad/bloqueo';
import { clavesAjustes, guardarAjuste, leerAjuste } from './ajustes.service';

/**
 * Biometría (§14, ADR-0066) con `expo-local-authentication`: huella o cara del dispositivo,
 * con el código del dispositivo como alternativa del sistema. La preferencia y la última
 * salida a segundo plano son ajustes de este dispositivo (`ajustes.service`).
 */

export interface DisponibilidadBiometria {
  /** Hay sensor y el usuario tiene huella o cara registrada. */
  disponible: boolean;
  metodos: MetodoBiometrico[];
}

const METODOS: Record<LocalAuthentication.AuthenticationType, MetodoBiometrico> = {
  [LocalAuthentication.AuthenticationType.FINGERPRINT]: 'huella',
  [LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION]: 'cara',
  [LocalAuthentication.AuthenticationType.IRIS]: 'iris',
};

export async function disponibilidadBiometria(): Promise<DisponibilidadBiometria> {
  try {
    const [hardware, registrada, tipos] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);
    return { disponible: hardware && registrada, metodos: tipos.map((t) => METODOS[t]) };
  } catch {
    return { disponible: false, metodos: [] };
  }
}

export interface TextosBiometria {
  titulo: string;
  cancelar: string;
}

export async function autenticarBiometria(textos: TextosBiometria): Promise<ResultadoBiometria> {
  try {
    const resultado = await LocalAuthentication.authenticateAsync({
      promptMessage: textos.titulo,
      cancelLabel: textos.cancelar,
    });
    return resultado.success ? 'ok' : resultadoDeError(resultado.error);
  } catch {
    return 'fallo';
  }
}

export async function biometriaActivada(uid: string): Promise<boolean> {
  return (await leerAjuste(clavesAjustes.biometria(uid))) === 'si';
}

export function guardarBiometria(uid: string, activada: boolean): Promise<void> {
  return guardarAjuste(clavesAjustes.biometria(uid), activada ? 'si' : null);
}

/** Cuándo pasó la app a segundo plano por última vez (ms), o `null`. */
export async function leerSalida(): Promise<number | null> {
  const valor = Number(await leerAjuste(clavesAjustes.salidaSegundoPlano));
  return Number.isFinite(valor) && valor > 0 ? valor : null;
}

export function guardarSalida(ms: number | null): Promise<void> {
  return guardarAjuste(clavesAjustes.salidaSegundoPlano, ms === null ? null : String(ms));
}
