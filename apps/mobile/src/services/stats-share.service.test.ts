import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { getCountFromServer, getDocs, where } from 'firebase/firestore';
import { captureRef } from 'react-native-view-shot';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { seeded, useStore, type Store } from '../../test/utils/firestoreStore';
import { AppError } from '../domain/errors';
import { compartirImagen, compartirPdf } from './share.service';
import {
  cargarBienestarEquipos,
  cargarBienestarJugador,
  cargarEstadisticasJugador,
  cargarEstadisticasPartidos,
  cargarEventosEstadisticas,
  cargarSaludEquipos,
  cargarSaludJugador,
  contarBienestarEquipos,
} from './stats.service';

/**
 * Fase 8 (§8.8): lecturas de `stats.service` (filtradas por lo que autorizan las reglas,
 * ADR-0055) y compartir como imagen o PDF (`share.service`, ADR-0056).
 */

const C = 'clubs/c';
const DESDE = new Date(2026, 0, 1);
const HASTA = new Date(2026, 2, 10, 23, 59);

const stats = (jugador: string, minutos: number) => ({
  jugador_uid: jugador,
  equipo_uid: 'eq-1',
  convocado: true,
  titular: true,
  minutos,
  goles: 0,
  goles_propia: 0,
  asistencias: 0,
  amarillas: 0,
  rojas: 0,
  ...seeded,
});

let store: Store;
beforeEach(() => {
  vi.clearAllMocks();
  store = {
    [`${C}/entrenamientos/e1`]: {
      equipo_uid: 'eq-1',
      fecha_inicio: new Date(2026, 1, 3, 18),
      estado: 'finalizado',
      asistencia_resumen: { ana: 'presente' },
      ...seeded,
    },
    [`${C}/partidos/p1`]: {
      equipo_uid: 'eq-1',
      rival: 'CD Rival',
      fecha_inicio: new Date(2026, 1, 7, 10),
      estado: 'finalizado',
      ...seeded,
    },
    [`${C}/partidos/p1/estadisticas_jugador/ana`]: stats('ana', 50),
    [`${C}/partidos/p1/estadisticas_jugador/luis`]: stats('luis', 30),
    [`${C}/partidos/p2/estadisticas_jugador/luis`]: stats('luis', 20),
    [`${C}/bienestar/b1`]: { equipo_uid: 'eq-1', jugador_uid: 'ana', ...seeded },
    [`${C}/bienestar/b2`]: { equipo_uid: 'eq-1', jugador_uid: 'luis', ...seeded },
    [`${C}/bienestar/b3`]: { equipo_uid: 'eq-2', jugador_uid: 'marta', ...seeded },
    [`${C}/salud/s1`]: { equipo_uid: 'eq-1', jugador_uid: 'ana', ...seeded },
    [`${C}/salud/s2`]: { equipo_uid: 'eq-2', jugador_uid: 'marta', ...seeded },
  };
  useStore(store);
});

const uids = (lista: readonly { uid: string }[]) => lista.map((x) => x.uid).sort();

describe('stats.service', () => {
  it('eventos del rango de unos equipos, con el resumen de asistencia', async () => {
    const r = await cargarEventosEstadisticas('c', ['eq-1'], DESDE, HASTA);
    expect(uids(r.entrenamientos)).toEqual(['e1']);
    expect(r.entrenamientos[0]?.asistencia_resumen).toEqual({ ana: 'presente' });
    expect(uids(r.partidos)).toEqual(['p1']);
  });

  it('estadísticas de un jugador: solo su documento de cada partido (las reglas no dan más)', async () => {
    const r = await cargarEstadisticasJugador('c', ['p1', 'p2'], 'ana');
    expect([...r.keys()]).toEqual(['p1']);
    expect(r.get('p1')?.minutos).toBe(50);
    // Sin listar la subcolección: lee `estadisticas_jugador/{jugador}` de cada partido.
    expect(getDocs).not.toHaveBeenCalled();
  });

  it('estadísticas de todos los jugadores de unos partidos (staff), agrupadas por partido', async () => {
    const r = await cargarEstadisticasPartidos('c', ['p1', 'p2', 'p3']);
    expect(
      r
        .get('p1')
        ?.map((s) => s.uid)
        .sort(),
    ).toEqual(['ana', 'luis']);
    expect(r.get('p2')?.map((s) => s.minutos)).toEqual([20]);
    expect(r.get('p3')).toEqual([]);
  });

  it('bienestar y salud de un jugador: filtran por equipo y jugador', async () => {
    expect(uids(await cargarBienestarJugador('c', 'eq-1', 'ana', DESDE))).toEqual(['b1']);
    expect(where).toHaveBeenCalledWith('fecha', '>=', DESDE);
    expect(uids(await cargarSaludJugador('c', 'eq-1', 'ana'))).toEqual(['s1']);
  });

  it('salud y bienestar por equipos: una consulta por equipo sin repetir; el club entero', async () => {
    expect(uids(await cargarSaludEquipos('c', ['eq-2', 'eq-2']))).toEqual(['s2']);
    expect(getDocs).toHaveBeenCalledTimes(1);
    expect(uids(await cargarSaludEquipos('c', 'all'))).toEqual(['s1', 's2']);
    expect(uids(await cargarBienestarEquipos('c', ['eq-1', 'eq-2', 'eq-1'], DESDE))).toEqual([
      'b1',
      'b2',
      'b3',
    ]);
  });

  it('formularios del club: un `count` en el servidor por equipo, en el periodo', async () => {
    vi.mocked(getCountFromServer)
      .mockResolvedValueOnce({ data: () => ({ count: 12 }) } as never)
      .mockResolvedValueOnce({ data: () => ({ count: 3 }) } as never);
    const r = await contarBienestarEquipos('c', ['eq-1', 'eq-2', 'eq-1'], DESDE, HASTA);
    expect(r).toEqual(
      new Map([
        ['eq-1', 12],
        ['eq-2', 3],
      ]),
    );
    expect(getCountFromServer).toHaveBeenCalledTimes(2);
    expect(getDocs).not.toHaveBeenCalled();
    expect(where).toHaveBeenCalledWith('fecha', '>=', DESDE);
    expect(where).toHaveBeenCalledWith('fecha', '<=', HASTA);
  });

  it('un error de Firebase al contar llega como AppError', async () => {
    vi.mocked(getCountFromServer).mockRejectedValueOnce(
      Object.assign(new Error('permission-denied'), { code: 'permission-denied' }),
    );
    await expect(contarBienestarEquipos('c', ['eq-1'], DESDE, HASTA)).rejects.toMatchObject({
      code: 'permission-denied',
    });
  });
});

describe('share.service: imagen y PDF', () => {
  const vista = { current: {} } as never;

  it('imagen: captura la vista como PNG y abre la hoja de compartir', async () => {
    await compartirImagen(vista, 'Estadísticas · Ana');
    expect(captureRef).toHaveBeenCalledWith(vista, {
      format: 'png',
      quality: 1,
      result: 'tmpfile',
    });
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/estadisticas.png', {
      mimeType: 'image/png',
      UTI: 'public.png',
      dialogTitle: 'Estadísticas · Ana',
    });
  });

  it('imagen sin vista montada: error sin capturar', async () => {
    await expect(compartirImagen({ current: null }, 'x')).rejects.toBeInstanceOf(AppError);
    expect(captureRef).not.toHaveBeenCalled();
  });

  it('PDF: genera el fichero desde el HTML y lo comparte', async () => {
    await compartirPdf('<h1>Informe</h1>', 'Estadísticas · Equipo');
    expect(Print.printToFileAsync).toHaveBeenCalledWith({ html: '<h1>Informe</h1>' });
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/estadisticas.pdf', {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: 'Estadísticas · Equipo',
    });
  });

  it('sin hoja de compartir en el dispositivo: error «no disponible»', async () => {
    vi.mocked(Sharing.isAvailableAsync).mockResolvedValueOnce(false);
    await expect(compartirPdf('<p/>', 'x')).rejects.toMatchObject({
      messageKey: 'estadisticas.compartir.noDisponible',
    });
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });
});
