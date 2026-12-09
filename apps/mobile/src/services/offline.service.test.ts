import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStorage } from '../../test/mocks/libraries';
import { AppError } from '../domain/errors';
import { MARCA_CIFRADO } from '../domain/offline/cifrado';
import { guardarCifrado, olvidarLlave } from './almacen-seguro.service';
import { guardarAsistencia } from './asistencia.service';
import { guardarFormulario } from './bienestar.service';
import {
  cargarConCache,
  guardarCache,
  leerCache,
  limpiarCache,
  suscribirConCache,
  ultimaActualizacion,
  type MetaLectura,
} from './cache.service';
import { responderConvocatoria } from './convocatorias.service';
import {
  crearOperacion,
  ejecutarOperacion,
  guardarCola,
  leerCola,
  sincronizar,
  type NuevaOperacion,
} from './offline-sync.service';
import { reportarIncidencia } from './salud.service';

vi.mock('./convocatorias.service', () => ({ responderConvocatoria: vi.fn(async () => ({})) }));
vi.mock('./asistencia.service', () => ({ guardarAsistencia: vi.fn(async () => ({})) }));
vi.mock('./bienestar.service', () => ({ guardarFormulario: vi.fn(async () => undefined) }));
vi.mock('./salud.service', () => ({ reportarIncidencia: vi.fn(async () => 's1') }));

const t0 = new Date(2026, 2, 10, 18);
const seg = (s: number) => new Date(t0.getTime() + s * 1000);
const tick = () => new Promise((r) => setTimeout(r, 0));
const contexto = { clubId: 'c', actorUid: 'u-ana' };

const respuesta: NuevaOperacion = {
  tipo: 'respuesta_convocatoria',
  datos: {
    convId: 'partido_p1',
    jugadorUid: 'p-ana',
    respondidoPor: 'p-ana',
    respuesta: { estado: 'confirmada' },
    equipoSalud: 'eq-1',
  },
};
const asistencia: NuevaOperacion = {
  tipo: 'asistencia',
  datos: {
    actorPersonaUid: 'p-coach',
    tipo: 'entrenamiento',
    eventoUid: 'e1',
    filas: [{ jugador_uid: 'p-ana', estado: 'presente' }],
  },
};
const bienestar: NuevaOperacion = {
  tipo: 'bienestar',
  datos: {
    evento: { tipo: 'entrenamiento', uid: 'e1', equipo_uid: 'eq-1', inicio: t0 },
    jugadorUid: 'p-ana',
    formulario: {
      fase: 'post',
      datos: { rpe: 6, duracion_min: 90 },
    },
  },
};
const reporte: NuevaOperacion = {
  tipo: 'reporte_salud',
  datos: {
    id: 's-fijo',
    datos: {
      jugador_uid: 'p-ana',
      equipo_uid: 'eq-1',
      tipo: 'molestia',
      zona: 'Rodilla',
      gravedad: 'leve',
      descripcion: undefined,
    },
    reportadoPor: 'p-ana',
    hoy: t0,
  },
};
const errorDe = (code: string) => Object.assign(new Error(code), { code });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('caché de lecturas (AsyncStorage + TTL)', () => {
  it('guarda y lee con fechas; caduca pasado el TTL', async () => {
    await guardarCache('k', { fecha: t0, n: 1 }, t0);
    expect(await leerCache('k', 60_000, seg(30))).toEqual({
      valor: { fecha: t0, n: 1 },
      guardadoEn: t0,
    });
    expect(await leerCache('k', 60_000, seg(61))).toBeUndefined();
    expect(await leerCache('otra')).toBeUndefined();
    expect(await ultimaActualizacion()).toEqual(t0);
  });

  it('se guarda cifrada (BL-22)', async () => {
    await guardarCache('k', { zona: 'Rodilla' }, t0);
    for (const clave of ['futbolgestor:cache:k', 'futbolgestor:cache:__actualizado']) {
      expect(memoryStorage.get(clave)?.startsWith(MARCA_CIFRADO)).toBe(true);
    }
    expect(memoryStorage.get('futbolgestor:cache:k')).not.toContain('Rodilla');
  });

  it('una entrada rota o un fallo del almacenamiento no rompen nada', async () => {
    await guardarCifrado('futbolgestor:cache:rota', '{no es json');
    expect(await leerCache('rota')).toBeUndefined();
    // Sin cifrar (anterior a BL-22): no se lee y se borra.
    memoryStorage.set('futbolgestor:cache:claro', '{"v":1,"t":0}');
    expect(await leerCache('claro')).toBeUndefined();
    expect(memoryStorage.has('futbolgestor:cache:claro')).toBe(false);
    vi.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('lleno'));
    await expect(guardarCache('k', 1)).resolves.toBeUndefined();
    vi.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('x'));
    expect(await ultimaActualizacion()).toBeNull();
  });

  it('al cerrar sesión se borra solo la caché', async () => {
    await guardarCache('a', 1);
    memoryStorage.set('futbolgestor:cola:u-ana', '[]');
    memoryStorage.set('otra-app', 'x');
    await limpiarCache();
    expect([...memoryStorage.keys()].sort()).toEqual(['futbolgestor:cola:u-ana', 'otra-app']);
  });

  describe('suscripción: primero lo guardado, luego el servidor', () => {
    function fuente() {
      const f: {
        entregar?: (v: string[], meta?: MetaLectura) => void;
        fallar?: (e: AppError) => void;
        cancelada: boolean;
      } = { cancelada: false };
      const suscribir = (
        entregar: (v: string[], meta?: MetaLectura) => void,
        fallar: (e: AppError) => void,
      ) => {
        f.entregar = entregar;
        f.fallar = fallar;
        return () => {
          f.cancelada = true;
        };
      };
      return { f, suscribir };
    }

    it('entrega lo guardado y después lo del servidor, que se guarda', async () => {
      await guardarCache('lista', ['guardado']);
      const { f, suscribir } = fuente();
      const onData = vi.fn();
      suscribirConCache('lista', suscribir, onData, vi.fn());
      await tick();
      expect(onData).toHaveBeenLastCalledWith(['guardado']);
      // Sin conexión, la caché en memoria de Firestore no sustituye a lo guardado.
      f.entregar?.([], { fromCache: true });
      expect(onData).toHaveBeenCalledTimes(1);
      f.entregar?.(['servidor'], { fromCache: false });
      expect(onData).toHaveBeenLastCalledWith(['servidor']);
      await tick();
      expect((await leerCache('lista'))?.valor).toEqual(['servidor']);
      // Ya confirmado, los cambios locales posteriores sí se entregan (sin guardarlos).
      f.entregar?.(['local'], { fromCache: true });
      expect(onData).toHaveBeenLastCalledWith(['local']);
      await tick();
      expect((await leerCache('lista'))?.valor).toEqual(['servidor']);
    });

    it('si el servidor responde antes de leer lo guardado, lo guardado no se entrega', async () => {
      await guardarCache('lista', ['guardado']);
      const { f, suscribir } = fuente();
      const onData = vi.fn();
      suscribirConCache('lista', suscribir, onData, vi.fn());
      f.entregar?.(['servidor']);
      await tick();
      expect(onData.mock.calls).toEqual([[['servidor']]]);
    });

    it('un dato sin confirmar espera a leer lo guardado', async () => {
      await guardarCache('lista', ['guardado']);
      const con = fuente();
      const onData = vi.fn();
      suscribirConCache('lista', con.suscribir, onData, vi.fn());
      con.f.entregar?.([], { fromCache: true });
      await tick();
      expect(onData.mock.calls).toEqual([[['guardado']]]);

      // Sin nada guardado, se entrega el de la caché en memoria (y no se guarda).
      const sin = fuente();
      const otro = vi.fn();
      suscribirConCache('vacia', sin.suscribir, otro, vi.fn());
      sin.f.entregar?.(['memoria'], { fromCache: true });
      expect(otro).not.toHaveBeenCalled();
      await tick();
      expect(otro).toHaveBeenLastCalledWith(['memoria']);
      sin.f.entregar?.(['memoria 2'], { fromCache: true });
      expect(otro).toHaveBeenLastCalledWith(['memoria 2']);
      await tick();
      expect(await leerCache('vacia')).toBeUndefined();
    });

    it('cancelar antes de leer lo guardado no entrega nada; los errores pasan', async () => {
      await guardarCache('lista', ['guardado']);
      const { f, suscribir } = fuente();
      const onData = vi.fn();
      const onError = vi.fn();
      const cancelar = suscribirConCache('lista', suscribir, onData, onError);
      f.fallar?.(new AppError('permission-denied', 'errors.permissionDenied'));
      cancelar();
      await tick();
      expect(onData).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'permission-denied' }));
      expect(f.cancelada).toBe(true);
    });
  });

  it('carga puntual: con conexión carga y guarda; sin ella, lo guardado', async () => {
    const cargar = vi.fn(async () => ({ total: 3, en: t0 }));
    expect(await cargarConCache('est', true, cargar)).toEqual({
      valor: { total: 3, en: t0 },
      guardadoEn: null,
    });
    await tick();
    cargar.mockClear();
    const offline = await cargarConCache('est', false, cargar);
    expect(offline.valor).toEqual({ total: 3, en: t0 });
    expect(offline.guardadoEn).toBeInstanceOf(Date);
    expect(cargar).not.toHaveBeenCalled();
    // Si la carga falla, lo guardado; sin nada guardado, el error.
    cargar.mockRejectedValueOnce(new Error('red'));
    expect((await cargarConCache('est', true, cargar)).valor.total).toBe(3);
    cargar.mockRejectedValueOnce(new Error('red'));
    await expect(cargarConCache('nada', true, cargar)).rejects.toThrow('red');
    // Sin conexión y sin nada guardado, se intenta cargar.
    expect((await cargarConCache('nueva', false, cargar)).valor.total).toBe(3);
  });
});

describe('cola offline: operaciones', () => {
  it('cada operación lleva su clave, la fecha de la acción y sin intentos', () => {
    const a = crearOperacion(respuesta, contexto, t0);
    const b = crearOperacion(bienestar, contexto, t0);
    expect(a).toMatchObject({
      tipo: 'respuesta_convocatoria',
      clave: 'respuesta_convocatoria:partido_p1:p-ana',
      clubId: 'c',
      actorUid: 'u-ana',
      accionEn: t0,
      intentos: 0,
      proximoIntento: t0,
    });
    expect(b.clave).toBe('bienestar:e1_p-ana_post');
    expect(crearOperacion(asistencia, contexto, t0).clave).toBe('asistencia:entrenamiento:e1');
    expect(crearOperacion(reporte, contexto, t0).clave).toBe('reporte_salud:s-fijo');
    expect(a.id).not.toBe(b.id);
  });

  it('desde la cola, cada servicio recibe la fecha de la acción', async () => {
    await ejecutarOperacion(crearOperacion(respuesta, contexto, t0));
    expect(responderConvocatoria).toHaveBeenCalledWith('c', {
      ...respuesta.datos,
      actorUid: 'u-ana',
      accionEn: t0,
    });
    await ejecutarOperacion(crearOperacion(asistencia, contexto, t0));
    expect(guardarAsistencia).toHaveBeenCalledWith('c', {
      ...asistencia.datos,
      actorUid: 'u-ana',
      accionEn: t0,
    });
    await ejecutarOperacion(crearOperacion(bienestar, contexto, t0));
    expect(guardarFormulario).toHaveBeenCalledWith('c', {
      ...bienestar.datos,
      actorUid: 'u-ana',
      accionEn: t0,
    });
    await ejecutarOperacion(crearOperacion(reporte, contexto, t0));
    expect(reportarIncidencia).toHaveBeenCalledWith(
      'c',
      'u-ana',
      reporte.tipo === 'reporte_salud' ? reporte.datos.datos : null,
      'p-ana',
      t0,
      's-fijo',
    );
  });

  it('con conexión y al momento, sin fecha de la acción (como antes)', async () => {
    await ejecutarOperacion(crearOperacion(respuesta, contexto, t0), { conflictos: false });
    expect(responderConvocatoria).toHaveBeenCalledWith('c', {
      ...respuesta.datos,
      actorUid: 'u-ana',
    });
  });

  it('la cola se guarda cifrada, por usuario, y se lee con sus fechas', async () => {
    const cola = [crearOperacion(respuesta, contexto, t0), crearOperacion(reporte, contexto, t0)];
    await guardarCola('u-ana', cola);
    const guardada = memoryStorage.get('futbolgestor:cola:u-ana') ?? '';
    expect(guardada.startsWith(MARCA_CIFRADO)).toBe(true);
    expect(guardada).not.toContain('Rodilla');
    expect(await leerCola('u-ana')).toEqual(cola);
    expect(await leerCola('u-otro')).toEqual([]);
    await guardarCola('u-ana', []);
    expect(memoryStorage.has('futbolgestor:cola:u-ana')).toBe(false);
    await guardarCifrado('futbolgestor:cola:u-ana', '"no es una lista"');
    expect(await leerCola('u-ana')).toEqual([]);
  });

  it('sin almacén seguro, la cola no se escribe en claro ni se pierde lo guardado', async () => {
    const cola = [crearOperacion(respuesta, contexto, t0)];
    await guardarCola('u-ana', cola);
    olvidarLlave();
    vi.mocked(SecureStore.getItemAsync)
      .mockRejectedValueOnce(new Error('keystore'))
      .mockRejectedValueOnce(new Error('keystore'));
    const mas = [...cola, crearOperacion(asistencia, contexto, t0)];
    await expect(guardarCola('u-ana', mas)).rejects.toThrow('keystore');
    expect(await leerCola('u-ana')).toEqual([]);
    // Cuando vuelve el almacén seguro, la cola sigue ahí.
    expect(await leerCola('u-ana')).toEqual(cola);
  });
});

describe('cola offline: sincronizar', () => {
  const tres = () => [
    crearOperacion(respuesta, contexto, seg(0)),
    crearOperacion(asistencia, contexto, seg(1)),
    crearOperacion(bienestar, contexto, seg(2)),
  ];

  it('envía en orden y vacía la cola', async () => {
    const r = await sincronizar(tres(), seg(10));
    expect(r.sincronizadas.map((o) => o.tipo)).toEqual([
      'respuesta_convocatoria',
      'asistencia',
      'bienestar',
    ]);
    expect(r.cola).toEqual([]);
    expect(r.rechazadas).toEqual([]);
    expect(vi.mocked(responderConvocatoria).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(guardarAsistencia).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('reintento: sin red se pospone con backoff y no se intentan las siguientes', async () => {
    vi.mocked(responderConvocatoria).mockRejectedValueOnce(errorDe('unavailable'));
    const r = await sincronizar(tres(), seg(10));
    expect(r.sincronizadas).toEqual([]);
    expect(guardarAsistencia).not.toHaveBeenCalled();
    expect(r.cola.map((o) => [o.tipo, o.intentos, o.proximoIntento])).toEqual([
      ['respuesta_convocatoria', 1, seg(15)],
      ['asistencia', 0, seg(1)],
      ['bienestar', 0, seg(2)],
    ]);
    // Más tarde, el segundo fallo espera el doble; lo que aún no toca no se envía.
    vi.mocked(responderConvocatoria).mockRejectedValueOnce(errorDe('unavailable'));
    const r2 = await sincronizar(r.cola, seg(12));
    expect(r2.cola[0]?.intentos).toBe(1);
    expect(r2.sincronizadas.map((o) => o.tipo)).toEqual(['asistencia', 'bienestar']);
    const r3 = await sincronizar(r2.cola, seg(15));
    expect(r3.cola[0]).toMatchObject({ intentos: 2, proximoIntento: seg(25) });
  });

  it('rechazo: lo que el servidor no admite sale de la cola con su motivo', async () => {
    vi.mocked(responderConvocatoria).mockRejectedValueOnce(
      new AppError('conflict', 'convocatorias.respuesta.cerrada'),
    );
    vi.mocked(guardarAsistencia).mockRejectedValueOnce(errorDe('permission-denied'));
    const r = await sincronizar(tres(), seg(10));
    expect(r.rechazadas.map((x) => [x.op.tipo, x.messageKey])).toEqual([
      ['respuesta_convocatoria', 'convocatorias.respuesta.cerrada'],
      ['asistencia', 'errors.permissionDenied'],
    ]);
    expect(r.sincronizadas.map((o) => o.tipo)).toEqual(['bienestar']);
    expect(r.cola).toEqual([]);
  });

  it('un error desconocido se reintenta hasta el máximo y después se descarta', async () => {
    const [op] = tres();
    if (!op) throw new Error('sin operación');
    vi.mocked(responderConvocatoria).mockRejectedValueOnce(new Error('rara'));
    const r = await sincronizar([op], seg(10));
    expect(r.cola[0]?.intentos).toBe(1);
    // Sigue con las demás: no es un fallo de red.
    vi.mocked(responderConvocatoria).mockRejectedValueOnce(new Error('rara'));
    const r2 = await sincronizar([{ ...op, intentos: 7 }], seg(10));
    expect(r2.rechazadas.map((x) => x.messageKey)).toEqual(['errors.unknown']);
    expect(r2.cola).toEqual([]);
  });

  it('idempotencia: reenviar lo ya enviado no duplica (mismo ID o misma clave)', async () => {
    const op = crearOperacion(reporte, contexto, t0);
    await sincronizar([op], seg(1));
    await sincronizar([op], seg(2));
    expect(vi.mocked(reportarIncidencia).mock.calls.map((c) => c[5])).toEqual(['s-fijo', 's-fijo']);
  });
});
