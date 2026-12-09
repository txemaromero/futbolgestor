import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import {
  debeBloquear,
  metodoPrincipal,
  type MetodoBiometrico,
  type ResultadoBiometria,
} from '../domain/seguridad/bloqueo';
import { useI18n } from '../i18n';
import {
  autenticarBiometria,
  biometriaActivada,
  disponibilidadBiometria,
  guardarBiometria,
  guardarSalida,
  leerSalida,
  type DisponibilidadBiometria,
} from '../services/biometria.service';
import { useAuth } from './AuthContext';

/**
 * Bloqueo con biometría (§14, ADR-0066). Es opcional y se activa en cada dispositivo:
 * - al volver de segundo plano tras más de 5 minutos, la app se tapa con la pantalla de
 *   bloqueo hasta que el usuario se identifica con su huella o su cara;
 * - al arrancar con la sesión ya iniciada, también, si la última salida a segundo plano fue
 *   hace más de 5 minutos o no consta;
 * - entrar con la contraseña no bloquea, y cerrar sesión siempre está disponible.
 */
export interface BloqueoValue {
  /** El dispositivo tiene sensor y huella o cara registrada. */
  disponible: boolean;
  metodo: MetodoBiometrico;
  activada: boolean;
  bloqueada: boolean;
  autenticando: boolean;
  /** Último intento de desbloqueo fallido (no se muestra si el usuario cancela). */
  error: Exclude<ResultadoBiometria, 'ok' | 'cancelado'> | null;
  desbloquear: () => Promise<void>;
  /** Activa (tras identificarse) o desactiva la biometría en este dispositivo. */
  cambiarBiometria: (activar: boolean) => Promise<ResultadoBiometria>;
}

/** Sin proveedor (tests de pantallas): sin biometría ni bloqueo. */
export const SIN_BLOQUEO: BloqueoValue = {
  disponible: false,
  metodo: 'huella',
  activada: false,
  bloqueada: false,
  autenticando: false,
  error: null,
  desbloquear: async () => undefined,
  cambiarBiometria: async () => 'no_disponible',
};

export const BloqueoContext = createContext<BloqueoValue | null>(null);

interface Ajustes {
  uid: string;
  activada: boolean;
  disponibilidad: DisponibilidadBiometria;
}

export function BloqueoProvider({ children }: { children: ReactNode }) {
  const { user, status } = useAuth();
  const { t } = useI18n();
  const uid = user?.uid ?? null;
  const [ajustes, setAjustes] = useState<Ajustes | null>(null);
  const [bloqueadaPara, setBloqueadaPara] = useState<string | null>(null);
  const [autenticando, setAutenticando] = useState(false);
  const [error, setError] = useState<BloqueoValue['error']>(null);
  /** Si en esta ejecución se ha visto la sesión cerrada: entonces el usuario entró con contraseña. */
  const vistaSinSesion = useRef(false);
  const salida = useRef<number | null>(null);

  useEffect(() => {
    if (status === 'signed_out') vistaSinSesion.current = true;
  }, [status]);

  useEffect(() => {
    if (!uid) return;
    let activo = true;
    const alArrancar = !vistaSinSesion.current;
    void Promise.all([biometriaActivada(uid), disponibilidadBiometria(), leerSalida()]).then(
      ([activada, disponibilidad, ultimaSalida]) => {
        if (!activo) return;
        setAjustes({ uid, activada, disponibilidad });
        const usable = activada && disponibilidad.disponible;
        if (alArrancar && debeBloquear(usable, ultimaSalida, Date.now())) setBloqueadaPara(uid);
      },
    );
    return () => {
      activo = false;
    };
  }, [uid]);

  const propios = ajustes && ajustes.uid === uid ? ajustes : null;
  const disponible = propios?.disponibilidad.disponible ?? false;
  const activada = (propios?.activada ?? false) && disponible;

  useEffect(() => {
    if (!uid || !activada) return;
    const sub = AppState.addEventListener('change', (estado) => {
      const ahora = Date.now();
      if (estado === 'background') {
        salida.current = ahora;
        void guardarSalida(ahora);
      } else if (estado === 'active') {
        // Volver de `inactive` (el propio aviso de la biometría, el centro de control) no cuenta.
        const desde = salida.current ?? ahora;
        salida.current = null;
        if (debeBloquear(true, desde, ahora)) setBloqueadaPara(uid);
      }
    });
    return () => sub.remove();
  }, [activada, uid]);

  const desbloquear = useCallback(async () => {
    setAutenticando(true);
    setError(null);
    const resultado = await autenticarBiometria({
      titulo: t('bloqueo.prompt'),
      cancelar: t('common.cancel'),
    });
    setAutenticando(false);
    if (resultado === 'ok') {
      setBloqueadaPara(null);
      void guardarSalida(null);
    } else if (resultado !== 'cancelado') {
      setError(resultado);
    }
  }, [t]);

  const cambiarBiometria = useCallback(
    async (activar: boolean): Promise<ResultadoBiometria> => {
      if (!uid) return 'fallo';
      if (activar) {
        const resultado = await autenticarBiometria({
          titulo: t('bloqueo.promptActivar'),
          cancelar: t('common.cancel'),
        });
        if (resultado !== 'ok') return resultado;
      }
      await guardarBiometria(uid, activar);
      setAjustes((a) => (a && a.uid === uid ? { ...a, activada: activar } : a));
      return 'ok';
    },
    [t, uid],
  );

  const value = useMemo<BloqueoValue>(
    () => ({
      disponible,
      metodo: metodoPrincipal(propios?.disponibilidad.metodos ?? []),
      activada,
      bloqueada: uid !== null && bloqueadaPara === uid,
      autenticando,
      error,
      desbloquear,
      cambiarBiometria,
    }),
    [
      activada,
      autenticando,
      bloqueadaPara,
      cambiarBiometria,
      desbloquear,
      disponible,
      error,
      propios,
      uid,
    ],
  );

  return <BloqueoContext.Provider value={value}>{children}</BloqueoContext.Provider>;
}

export function useBloqueo(): BloqueoValue {
  return useContext(BloqueoContext) ?? SIN_BLOQUEO;
}
