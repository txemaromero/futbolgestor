import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Ajustes de este dispositivo (Fase 12) en AsyncStorage, fuera de la caché de datos: no se
 * borran al cerrar sesión. Son la biometría, la última salida a segundo plano, las
 * introducciones ya vistas, el equipo activo del entrenador (BL-12) y el idioma elegido en el
 * perfil, que la tarea de las acciones del push lee con la app cerrada (BL-27). Las claves
 * llevan el `uid` cuando el ajuste es de un usuario.
 */
const PREFIJO = 'futbolgestor:ajustes:';

export const clavesAjustes = {
  biometria: (uid: string) => `biometria:${uid}`,
  salidaSegundoPlano: 'salida-segundo-plano',
  introduccion: (uid: string, rol: string) => `introduccion:${uid}:${rol}`,
  equipoActivo: (uid: string, clubId: string) => `equipo-activo:${uid}:${clubId}`,
  /** `es` o `en`; sin valor, el perfil sigue al idioma del dispositivo. */
  idiomaPerfil: 'idioma-perfil',
} as const;

export async function leerAjuste(clave: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(PREFIJO + clave);
  } catch {
    return null;
  }
}

export async function guardarAjuste(clave: string, valor: string | null): Promise<void> {
  try {
    if (valor === null) await AsyncStorage.removeItem(PREFIJO + clave);
    else await AsyncStorage.setItem(PREFIJO + clave, valor);
  } catch {
    // Un ajuste que no se guarda vuelve a su valor por defecto: no bloquea la app.
  }
}
