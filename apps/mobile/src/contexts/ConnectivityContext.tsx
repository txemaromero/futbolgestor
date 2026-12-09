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

import { conReintento, encolar, proximoVencimiento, quitar } from '../domain/offline/cola';
import { useI18n } from '../i18n';
import { ultimaActualizacion } from '../services/cache.service';
import { escucharConexion, isOnline } from '../services/connectivity.service';
import { mapFirebaseError } from '../services/errors';
import {
  crearOperacion,
  ejecutarOperacion,
  guardarCola,
  leerCola,
  sincronizar,
  type NuevaOperacion,
  type Operacion,
  type ResultadoSincronizacion,
} from '../services/offline-sync.service';
import { useAuth } from './AuthContext';
import { useNotifications } from './NotificationContext';

/**
 * Conectividad y cola offline (§5, §13, ADR-0064 y ADR-0065):
 * - `online` sale de NetInfo; sin conexión, el banner muestra la fecha de los datos guardados;
 * - `ejecutar` envía una de las operaciones que admiten el modo offline: con conexión, al
 *   momento (como antes); sin ella, o si la red falla, la guarda en la cola del usuario;
 * - la cola se envía al recuperar la conexión y, si falla la red, con backoff exponencial
 *   (también lo que falló al enviarlo al momento: el primer reintento, a los 5 s);
 *   lo que el servidor rechaza sale de la cola con un aviso;
 * - los cambios de la cola van en serie, empezando por su carga al iniciar sesión: lo que se
 *   encola mientras se lee la cola guardada no se pierde.
 */
export type ResultadoEjecucion = { estado: 'hecho'; valor: unknown } | { estado: 'pendiente' };

export interface ContextoOperacion {
  clubId: string;
  /** UID de Auth de quien la hace. */
  actorUid: string;
}

/** Con conexión: la operación se envía al momento, como cualquier otra escritura. */
async function enviarYa(nueva: NuevaOperacion, contexto: ContextoOperacion) {
  const op = crearOperacion(nueva, contexto);
  return { estado: 'hecho', valor: await ejecutarOperacion(op, { conflictos: false }) } as const;
}

export interface ConnectivityContextValue {
  online: boolean;
  /** Fecha de los datos guardados que se ven sin conexión. */
  actualizadoEn: Date | null;
  pendientes: readonly Operacion[];
  sincronizando: boolean;
  ejecutar: (nueva: NuevaOperacion, contexto: ContextoOperacion) => Promise<ResultadoEjecucion>;
  /** La operación pendiente para un objetivo (`claveRespuesta`, `claveAsistencia`…). */
  pendienteDe: (clave: string) => Operacion | null;
}

/** Sin proveedor (pantallas aisladas): con conexión, sin cola y enviando al momento. */
export const SIN_PROVEEDOR: ConnectivityContextValue = {
  online: true,
  actualizadoEn: null,
  pendientes: [],
  sincronizando: false,
  ejecutar: enviarYa,
  pendienteDe: () => null,
};

export const ConnectivityContext = createContext<ConnectivityContextValue | null>(null);

export function useConnectivity(): ConnectivityContextValue {
  return useContext(ConnectivityContext) ?? SIN_PROVEEDOR;
}

interface ColaDe {
  uid: string | null;
  ops: Operacion[];
}

export function ConnectivityProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { showProfileNotification } = useNotifications();
  const uid = user?.uid ?? null;

  /** `null` mientras NetInfo no ha respondido: no se sincroniza hasta saberlo. */
  const [red, setRed] = useState<boolean | null>(null);
  const online = red !== false;
  const [actualizadoEn, setActualizadoEn] = useState<Date | null>(null);
  const [cola, setCola] = useState<ColaDe>({ uid: null, ops: [] });
  const [sincronizando, setSincronizando] = useState(false);
  const colaRef = useRef<ColaDe>(cola);
  const enCurso = useRef(false);
  /** Cambios de la cola en serie (encolar y sincronizar no se pisan). */
  const turno = useRef<Promise<unknown>>(Promise.resolve());

  const aplicarCola = useCallback(async (siguiente: ColaDe) => {
    colaRef.current = siguiente;
    setCola(siguiente);
    if (siguiente.uid) await guardarCola(siguiente.uid, siguiente.ops).catch(() => undefined);
  }, []);

  // Conexión: estado inicial y cambios. Sin conexión se lee la fecha de los datos guardados.
  useEffect(() => {
    let vigente = true;
    const cambiar = (valor: boolean) => {
      if (!vigente) return;
      setRed(valor);
      if (!valor) {
        void ultimaActualizacion().then((fecha) => {
          if (vigente) setActualizadoEn(fecha);
        });
      }
    };
    void isOnline().then(cambiar);
    const dejar = escucharConexion(cambiar);
    return () => {
      vigente = false;
      dejar();
    };
  }, []);

  // La cola es de cada usuario: se carga al iniciar sesión (o al cambiar de cuenta), en su
  // turno, para que lo que se encole mientras tanto vaya detrás y no se pise.
  useEffect(() => {
    if (!uid) return undefined;
    let vigente = true;
    turno.current = turno.current
      .then(async () => {
        const ops = await leerCola(uid);
        if (!vigente) return;
        colaRef.current = { uid, ops };
        setCola({ uid, ops });
      })
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [uid]);

  const pendientes = useMemo(() => (cola.uid === uid ? cola.ops : []), [cola, uid]);

  const avisarResultado = useCallback(
    (r: ResultadoSincronizacion) => {
      if (r.rechazadas.length === 1) {
        const [{ op, messageKey }] = r.rechazadas as [ResultadoSincronizacion['rechazadas'][0]];
        showProfileNotification({
          kind: 'error',
          messageKey: 'offline.rechazada',
          params: { operacion: t(`offline.operaciones.${op.tipo}`), motivo: t(messageKey) },
        });
      } else if (r.rechazadas.length > 1) {
        showProfileNotification({
          kind: 'error',
          messageKey: 'offline.rechazadas',
          params: { count: r.rechazadas.length },
        });
      } else if (r.sincronizadas.length > 0) {
        showProfileNotification({
          kind: 'success',
          messageKey: 'offline.sincronizadas',
          params: { count: r.sincronizadas.length },
        });
      }
    },
    [showProfileNotification, t],
  );

  /** Envía lo que toca (todo, al recuperar la conexión). */
  const procesar = useCallback(
    (todo: boolean) => {
      if (enCurso.current) return;
      const actual = colaRef.current;
      if (!actual.uid || actual.ops.length === 0) return;
      enCurso.current = true;
      setSincronizando(true);
      turno.current = turno.current
        .then(async () => {
          const ahora = new Date();
          const enviadas = colaRef.current;
          const r = await sincronizar(
            todo ? enviadas.ops.map((o) => ({ ...o, proximoIntento: ahora })) : enviadas.ops,
            ahora,
          );
          // Lo encolado mientras tanto se conserva.
          const nuevas = colaRef.current.ops.filter(
            (o) => !enviadas.ops.some((e) => e.id === o.id),
          );
          await aplicarCola({ uid: enviadas.uid, ops: [...r.cola, ...nuevas] });
          avisarResultado(r);
        })
        .catch(() => undefined)
        .finally(() => {
          enCurso.current = false;
          setSincronizando(false);
        });
    },
    [aplicarCola, avisarResultado],
  );

  // Al recuperar la conexión, se envía todo; después, cada reintento cuando le toca.
  const anterior = useRef(red);
  useEffect(() => {
    const reconecta = red === true && anterior.current === false;
    anterior.current = red;
    if (red !== true || pendientes.length === 0) return undefined;
    const vence = reconecta
      ? Date.now()
      : (proximoVencimiento(pendientes)?.getTime() ?? Date.now());
    const timer = setTimeout(() => procesar(reconecta), Math.max(0, vence - Date.now()));
    return () => clearTimeout(timer);
  }, [red, pendientes, procesar]);

  const ejecutar = useCallback(
    async (nueva: NuevaOperacion, contexto: ContextoOperacion): Promise<ResultadoEjecucion> => {
      const op = crearOperacion(nueva, contexto);
      const delUsuario = () =>
        colaRef.current.uid === contexto.actorUid ? colaRef.current.ops : [];
      if (online) {
        try {
          const valor = await ejecutarOperacion(op, { conflictos: false });
          // Lo que quedara en la cola para el mismo objetivo ya no hace falta.
          turno.current = turno.current.then(async () => {
            const viejas = delUsuario().filter((o) => o.clave === op.clave);
            if (viejas.length === 0) return;
            await aplicarCola({
              uid: contexto.actorUid,
              ops: quitar(
                delUsuario(),
                viejas.map((o) => o.id),
              ),
            });
          });
          return { estado: 'hecho', valor };
        } catch (e) {
          const error = mapFirebaseError(e);
          if (error.code !== 'network') throw error;
        }
      }
      // Si acaba de fallar la red, el primer reintento espera (backoff); sin conexión, se envía
      // al recuperarla.
      const enCola = online ? conReintento(op, new Date()) : op;
      turno.current = turno.current.then(() =>
        aplicarCola({ uid: contexto.actorUid, ops: encolar(delUsuario(), enCola) }),
      );
      await turno.current;
      return { estado: 'pendiente' };
    },
    [aplicarCola, online],
  );

  const pendienteDe = useCallback(
    (clave: string) => pendientes.find((o) => o.clave === clave) ?? null,
    [pendientes],
  );

  const value = useMemo<ConnectivityContextValue>(
    () => ({ online, actualizadoEn, pendientes, sincronizando, ejecutar, pendienteDe }),
    [online, actualizadoEn, pendientes, sincronizando, ejecutar, pendienteDe],
  );

  return <ConnectivityContext.Provider value={value}>{children}</ConnectivityContext.Provider>;
}
