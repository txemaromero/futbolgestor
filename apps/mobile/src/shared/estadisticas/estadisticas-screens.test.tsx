import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockNavigation } from '../../../test/mocks/libraries';
import {
  clubFixture,
  datos,
  resetDatos,
  screenProps,
} from '../../../test/utils/coordinadorFixtures';
import {
  conTemporadaAnterior,
  resetStats,
  statsDatos,
} from '../../../test/utils/estadisticasDatos';
import { HOY } from '../../../test/utils/eventosDatos';
import { makeMiembro, renderWithProviders } from '../../../test/utils/renderWithProviders';
import { AppError } from '../../domain/errors';
import { EquipoActivoProvider } from '../../entrenador/EquipoActivo';
import type { Rol } from '../../models';
import * as shareService from '../../services/share.service';
import * as statsService from '../../services/stats.service';
import {
  EstadisticasClubScreen,
  EstadisticasEquipoScreen,
  EstadisticasJugadorScreen,
} from './EstadisticasScreens';

vi.mock(
  '../../coordinator/useClubData',
  async () => (await import('../../../test/utils/coordinadorDatos')).useClubDataMock,
);
vi.mock(
  '../../services/stats.service',
  async () => (await import('../../../test/utils/estadisticasDatos')).statsServiceMock,
);
vi.mock(
  '../../services/share.service',
  async () => (await import('../../../test/utils/estadisticasDatos')).shareServiceMock,
);

/**
 * Fase 8 (§8.8, RF-006): pantallas de estadísticas de jugador, equipo y club con los datos de
 * `estadisticasDatos.ts` (ver la tabla de asistencia allí).
 */

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const texto = (id: string) => screen.getByTestId(id);
const temporadaActiva = () => datos.temporadas?.find((t) => t.es_activa) ?? null;

/** Datos que recibe la gráfica (el mock de gifted-charts los deja en `chartData`). */
function datosGrafica(id: string): { label: string; value: number }[] {
  const grafica = texto(id).children[0];
  if (!grafica || typeof grafica === 'string') throw new Error(`sin gráfica en ${id}`);
  return grafica.props.chartData as { label: string; value: number }[];
}

interface Como {
  persona: string;
  equipos?: string[];
  tutelados?: string[];
}

function renderComo(rol: Rol, ui: ReactElement, como: Como) {
  const equipos = como.equipos ?? [];
  return renderWithProviders(<EquipoActivoProvider>{ui}</EquipoActivoProvider>, {
    club: {
      club: clubFixture,
      temporada: temporadaActiva(),
      miembro: makeMiembro({
        roles: [rol],
        persona_uid: como.persona,
        equipos_entrenador: rol === 'entrenador' ? equipos : [],
        equipos_ayudante: rol === 'ayudante' ? equipos : [],
        equipos_jugador: rol === 'jugador' ? equipos : [],
        equipos_familiar: rol === 'familiar' ? equipos : [],
        jugadores_tutelados: como.tutelados ?? [],
      }),
    },
    role: { roles: [rol], activeRole: rol, visibleTeams: rol === 'coordinador' ? 'all' : equipos },
  });
}

const jugadorScreen = (params?: Record<string, unknown>) => (
  <EstadisticasJugadorScreen {...screenProps('EstadisticasJugador', params)} />
);
const equipoScreen = (params?: Record<string, unknown>) => (
  <EstadisticasEquipoScreen {...screenProps('EstadisticasEquipo', params)} />
);

async function abrirComoAna() {
  const r = await renderComo('jugador', jugadorScreen(), { persona: 'p-ana', equipos: ['eq-1'] });
  await waitFor(() => expect(texto('seccion-asistencia')).toBeOnTheScreen());
  return r;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HOY);
  resetDatos();
  resetStats();
  vi.clearAllMocks();
  datos.equipos = datos.equipos?.map((e) =>
    e.uid === 'eq-1' ? { ...e, jugadores_uids: ['p-ana', 'p-luis', 'p-marta'] } : e,
  );
  datos.personas = datos.personas?.map((p) =>
    ['p-ana', 'p-luis', 'p-marta'].includes(p.uid) ? { ...p, equipo_uid: 'eq-1' } : p,
  );
});

describe('Estadísticas del jugador', () => {
  it('asistencia de la temporada, media del equipo, comparativa y puesto en el ranking', async () => {
    await abrirComoAna();
    expect(texto('estadisticas-jugador')).toHaveTextContent('Ana López');
    expect(texto('dato-convocado-valor')).toHaveTextContent('8');
    expect(texto('dato-presente-valor')).toHaveTextContent('6');
    expect(texto('dato-ausente-valor')).toHaveTextContent('1');
    expect(texto('dato-justificado-valor')).toHaveTextContent('1');
    expect(texto('dato-tasa-valor')).toHaveTextContent('75 %');
    // Media = (75 % + 75 % + 5/7) / 3 ≈ 74 %; Ana empata con Luis en el primer puesto.
    expect(texto('asistencia-media')).toHaveTextContent('Media del equipo: 74 %');
    expect(texto('asistencia-comparativa')).toHaveTextContent('Por encima de la media');
    expect(texto('asistencia-ranking')).toHaveTextContent('Puesto en el equipo: 1.º de 3');
    expect(screen.queryByTestId('aviso-fin-temporada')).toBeNull();
    // Cargas: la temporada entera de su equipo, sus estadísticas de partido y su bienestar.
    expect(statsService.cargarEventosEstadisticas).toHaveBeenCalledWith(
      'club-a',
      ['eq-1'],
      expect.any(Date),
      expect.any(Date),
    );
    expect(statsService.cargarEstadisticasJugador).toHaveBeenCalledWith(
      'club-a',
      ['par-0214', 'par-0307'],
      'p-ana',
    );
  });

  it('el filtro de rango recalcula sin volver a cargar (último mes)', async () => {
    await abrirComoAna();
    await press('chip-rango-mes');
    expect(texto('dato-convocado-valor')).toHaveTextContent('7');
    expect(texto('dato-tasa-valor')).toHaveTextContent('86 %');
    expect(texto('asistencia-ranking')).toHaveTextContent('Puesto en el equipo: 1.º de 3');
    expect(statsService.cargarEventosEstadisticas).toHaveBeenCalledTimes(1);
  });

  it('competitivas, análisis deportivo (ACWR fuera de rango) y alertas', async () => {
    await abrirComoAna();
    expect(texto('dato-partidos-convocado-valor')).toHaveTextContent('2');
    expect(texto('dato-titular-valor')).toHaveTextContent('2');
    expect(texto('dato-minutos-valor')).toHaveTextContent('160');
    expect(texto('dato-goles-valor')).toHaveTextContent('1');
    expect(texto('dato-amarillas-valor')).toHaveTextContent('1');
    expect(texto('dato-rojas-valor')).toHaveTextContent('0');
    // Hooper del último pre: (10 − 8) + 2 + 3 + 2 = 9 → bien.
    expect(texto('analisis-hooper-valor')).toHaveTextContent('9/40');
    expect(texto('analisis-hooper-nivel')).toHaveTextContent('Bien');
    // ACWR: aguda 1080 / crónica 2700 ÷ 4 = 1,6 → riesgo alto y fuera de rango.
    expect(texto('analisis-acwr-valor')).toHaveTextContent('1,6');
    expect(texto('analisis-acwr-nivel')).toHaveTextContent('Riesgo alto · Fuera de rango');
    expect(texto('analisis-carga-valor')).toHaveTextContent('3/10');
    expect(texto('analisis-riesgo-nivel')).toHaveTextContent('Riesgo alto');
    // Alertas: riesgo de lesión y los 2 formularios del partido del 7-mar sin rellenar.
    expect(texto('alerta-riesgo_lesion')).toBeOnTheScreen();
    expect(texto('alerta-formularios_pendientes')).toBeOnTheScreen();
    expect(screen.queryByTestId('alerta-asistencia_baja')).toBeNull();
  });

  it('estado de forma, gráficas y últimos eventos', async () => {
    await abrirComoAna();
    expect(texto('forma-sueno-valor')).toHaveTextContent('8');
    expect(texto('forma-fatiga-valor')).toHaveTextContent('3');
    expect(texto('forma-rpe-valor')).toHaveTextContent('6');
    // Barras: enero (sin eventos), febrero (3 de 4) y marzo (4 de 4).
    expect(datosGrafica('grafica-asistencia-mensual').map((b) => b.value)).toEqual([0, 75, 100]);
    expect(texto('grafica-asistencia-mensual').props.accessibilityLabel).toContain(
      'Asistencia mensual',
    );
    expect(datosGrafica('grafica-minutos').map((p) => p.value)).toEqual([90, 70]);
    expect(datosGrafica('grafica-rpe')).toHaveLength(5);
    expect(texto('grafica-donut').props.accessibilityLabel).toContain('Asistidos: 6');
    // Últimos 5 eventos con lista, el más reciente primero.
    const ultimos = within(texto('seccion-ultimos-eventos'));
    expect(ultimos.getByTestId('ultimo-evento-par-0307')).toHaveTextContent('SD Puerto', {
      exact: false,
    });
    expect(ultimos.getByTestId('ultimo-evento-e-0224')).toHaveTextContent('Justificado', {
      exact: false,
    });
    expect(ultimos.queryByTestId('ultimo-evento-e-0210')).toBeNull();
  });

  it('compartir como imagen (captura de la vista) y como PDF (informe HTML)', async () => {
    await abrirComoAna();
    await press('btn-compartir-imagen');
    expect(shareService.compartirImagen).toHaveBeenCalledWith(
      expect.objectContaining({ current: expect.anything() }),
      'Estadísticas · Ana López',
    );
    await press('btn-compartir-pdf');
    const [crudo, titulo] = vi.mocked(shareService.compartirPdf).mock.calls[0] ?? [];
    const html = (crudo ?? '').replace(/ /g, ' ');
    expect(titulo).toBe('Estadísticas · Ana López');
    expect(html).toContain('<h1>Estadísticas · Ana López</h1>');
    expect(html).toContain('<tr><th>Asistencia</th><td>75 %</td></tr>');
    expect(html).toContain('Riesgo alto');
  });

  it('temporada terminada: datos hasta su último día, con aviso en la vista y en el PDF', async () => {
    vi.setSystemTime(new Date(2026, 11, 3, 10));
    await abrirComoAna();
    expect(texto('aviso-fin-temporada')).toHaveTextContent(
      'La temporada ha terminado: datos hasta el 30 jun 2026',
    );
    expect(texto('dato-convocado-valor')).toHaveTextContent('8');
    expect(texto('dato-tasa-valor')).toHaveTextContent('75 %');
    // Carga hasta el día siguiente al final de la temporada, no hasta diciembre.
    const hasta = vi.mocked(statsService.cargarEventosEstadisticas).mock.calls[0]?.[3];
    expect(hasta).toEqual(new Date(2026, 6, 1, 23, 59, 59, 999));
    await press('btn-compartir-pdf');
    const crudo = vi.mocked(shareService.compartirPdf).mock.calls[0]?.[0] ?? '';
    const html = crudo.replace(/ /g, ' ');
    expect(html).toContain(
      'Temporada 2025/26 · La temporada ha terminado: datos hasta el 30 jun 2026',
    );
    expect(html).toContain('Generado con futbolgestor el 3 dic 2026');
  });

  it('si compartir falla, avisa con un error', async () => {
    vi.mocked(shareService.compartirPdf).mockRejectedValueOnce(new Error('sin espacio'));
    const { contexts } = await abrirComoAna();
    await press('btn-compartir-pdf');
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'error',
      messageKey: 'estadisticas.compartir.error',
    });
  });

  it('sin hoja de compartir en el dispositivo: avisa de que no está disponible', async () => {
    vi.mocked(shareService.compartirImagen).mockRejectedValueOnce(
      new AppError('config', 'estadisticas.compartir.noDisponible'),
    );
    const { contexts } = await abrirComoAna();
    await press('btn-compartir-imagen');
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'error',
      messageKey: 'estadisticas.compartir.noDisponible',
    });
  });

  it('sin datos: estado vacío con mensaje motivador', async () => {
    datos.personas = datos.personas?.map((p) =>
      p.uid === 'p-otro' ? { ...p, equipo_uid: 'eq-2' } : p,
    );
    statsDatos.entrenamientos = [];
    await renderComo('jugador', jugadorScreen(), { persona: 'p-otro', equipos: ['eq-2'] });
    await waitFor(() => expect(texto('estadisticas-vacio')).toBeOnTheScreen());
    expect(texto('estadisticas-vacio')).toHaveTextContent('¡Cada entrenamiento cuenta!', {
      exact: false,
    });
    expect(screen.queryByTestId('btn-compartir-pdf')).toBeNull();
  });

  it('sin equipo en la temporada activa', async () => {
    await renderComo('jugador', jugadorScreen(), { persona: 'p-bloq' });
    expect(texto('estadisticas-sin-equipo')).toBeOnTheScreen();
    expect(statsService.cargarEventosEstadisticas).not.toHaveBeenCalled();
  });

  it('error de carga con reintento', async () => {
    vi.mocked(statsService.cargarEventosEstadisticas).mockRejectedValueOnce(new Error('red'));
    await renderComo('jugador', jugadorScreen(), { persona: 'p-ana', equipos: ['eq-1'] });
    await waitFor(() => expect(texto('estadisticas-error')).toBeOnTheScreen());
    await press('btn-reintentar');
    await waitFor(() => expect(texto('seccion-asistencia')).toBeOnTheScreen());
    expect(statsService.cargarEventosEstadisticas).toHaveBeenCalledTimes(2);
  });

  it('familiar: elige entre sus tutelados y nunca ve a otros jugadores', async () => {
    await renderComo('familiar', jugadorScreen({ jugadorUid: 'p-marta' }), {
      persona: 'p-fam',
      tutelados: ['p-ana', 'p-luis'],
    });
    // Marta no es tutelada: se muestra el primer tutelado.
    await waitFor(() => expect(texto('estadisticas-jugador')).toHaveTextContent('Ana López'));
    await press('chip-tutelado-p-luis');
    await waitFor(() => expect(texto('estadisticas-jugador')).toHaveTextContent('Luis Pérez'));
    expect(statsService.cargarBienestarJugador).toHaveBeenLastCalledWith(
      'club-a',
      'eq-1',
      'p-luis',
      expect.any(Date),
    );
    expect(statsService.cargarBienestarJugador).not.toHaveBeenCalledWith(
      'club-a',
      'eq-1',
      'p-marta',
      expect.any(Date),
    );
  });

  it('staff: las de un jugador del equipo por parámetro', async () => {
    await renderComo('entrenador', jugadorScreen({ jugadorUid: 'p-luis', equipoUid: 'eq-1' }), {
      persona: 'p-coach',
      equipos: ['eq-1'],
    });
    await waitFor(() => expect(texto('estadisticas-jugador')).toHaveTextContent('Luis Pérez'));
    // Luis: 2 amarillas y 1 roja (doble amarilla del 7-mar).
    expect(texto('dato-amarillas-valor')).toHaveTextContent('2');
    expect(texto('dato-rojas-valor')).toHaveTextContent('1');
    expect(screen.queryByTestId('chip-tutelado')).toBeNull();
  });
});

describe('Estadísticas del equipo', () => {
  async function abrirEntrenador(params?: Record<string, unknown>) {
    const r = await renderComo('entrenador', equipoScreen(params), {
      persona: 'p-coach',
      equipos: ['eq-1'],
    });
    await waitFor(() => expect(texto('seccion-resumen')).toBeOnTheScreen());
    return r;
  }

  it('resumen con valoración, ranking (mejor y peor) y apertura del jugador', async () => {
    await abrirEntrenador();
    expect(texto('estadisticas-equipo')).toHaveTextContent('Infantil A');
    expect(texto('dato-jugadores-valor')).toHaveTextContent('3');
    expect(texto('dato-entrenamientos-valor')).toHaveTextContent('6');
    expect(texto('dato-asistencia-media-valor')).toHaveTextContent('74 %');
    expect(texto('valoracion-equipo')).toHaveTextContent('Asistencia mejorable');
    expect(texto('mejor-p-ana')).toHaveTextContent('1. Ana López', { exact: false });
    expect(texto('mejor-p-luis')).toHaveTextContent('1. Luis Pérez', { exact: false });
    expect(texto('fila-ranking-p-marta')).toHaveTextContent('3. Marta Gil', { exact: false });
    expect(texto('fila-ranking-p-marta')).toHaveTextContent('5 de 7', { exact: false });
    await press('fila-ranking-p-marta');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EstadisticasJugador', {
      jugadorUid: 'p-marta',
      equipoUid: 'eq-1',
      temporadaUid: '2025-26',
    });
  });

  it('competitivas (PJ, G, E, P, GF, GC, TA, TR) y estado de forma del grupo', async () => {
    await abrirEntrenador();
    const valores = (['pj', 'g', 'e', 'p', 'gf', 'gc', 'ta', 'tr'] as const).map(
      (k) => texto(`dato-${k}-valor`).props.children as string,
    );
    expect(valores).toEqual(['2', '1', '1', '0', '3', '2', '3', '1']);
    expect(texto('seccion-forma-grupo')).toHaveTextContent('3 jugadores con registros', {
      exact: false,
    });
    expect(texto('forma-riesgo')).toHaveTextContent(
      'Riesgo de lesión: 0 bajo · 0 moderado · 3 alto',
    );
  });

  it('último mes: valoración buena y PDF con el ranking', async () => {
    await abrirEntrenador();
    await press('chip-rango-mes');
    expect(texto('dato-asistencia-media-valor')).toHaveTextContent('76 %');
    await press('btn-compartir-pdf');
    const html = (vi.mocked(shareService.compartirPdf).mock.calls[0]?.[0] ?? '').replace(/ /g, ' ');
    expect(html).toContain('Último mes');
    expect(html).toContain('<tr><th>1. Ana López</th><td>86 %</td></tr>');
  });

  it('ayudante: su equipo; coordinador: el equipo por parámetro', async () => {
    await renderComo('ayudante', equipoScreen(), { persona: 'p-asist', equipos: ['eq-1'] });
    await waitFor(() => expect(texto('estadisticas-equipo')).toHaveTextContent('Infantil A'));
    expect(statsService.cargarEstadisticasPartidos).toHaveBeenCalledWith('club-a', [
      'par-0214',
      'par-0307',
    ]);
  });

  it('sin equipo asignado', async () => {
    await renderComo('ayudante', equipoScreen(), { persona: 'p-asist' });
    expect(texto('estadisticas-sin-equipo')).toBeOnTheScreen();
  });
});

describe('Estadísticas del club', () => {
  async function abrirClub() {
    const r = await renderComo('coordinador', <EstadisticasClubScreen />, { persona: 'p-coord' });
    await waitFor(() => expect(texto('tabla-club')).toBeOnTheScreen());
    return r;
  }

  it('tabla por categoría y equipo con asistencia, PJ/G/E/P, lesiones y bienestar', async () => {
    await abrirClub();
    expect(texto('celda-eq-1-asistencia')).toHaveTextContent('74 %');
    expect(texto('celda-eq-1-pj')).toHaveTextContent('2');
    expect(texto('celda-eq-1-g')).toHaveTextContent('1');
    expect(texto('celda-eq-1-e')).toHaveTextContent('1');
    expect(texto('celda-eq-1-lesiones')).toHaveTextContent('1');
    // 10 formularios enviados de 34 esperados (17 presencias × 2).
    expect(texto('celda-eq-1-bienestar')).toHaveTextContent('29 %');
    expect(texto('celda-eq-2-asistencia')).toHaveTextContent('100 %');
    expect(texto('fila-club-total')).toHaveTextContent('Total del club', { exact: false });
    expect(statsService.contarBienestarEquipos).toHaveBeenCalledWith(
      'club-a',
      ['eq-1', 'eq-2'],
      expect.any(Date),
      expect.any(Date),
    );
    await press('fila-club-eq-1');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EstadisticasEquipo', {
      equipoUid: 'eq-1',
      temporadaUid: '2025-26',
    });
  });

  it('el cambio de rango vuelve a cargar el periodo', async () => {
    await abrirClub();
    await press('chip-rango-mes');
    await waitFor(() => expect(statsService.cargarEventosEstadisticas).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(texto('celda-eq-1-asistencia')).toHaveTextContent('76 %'));
  });
});

describe('otra temporada (BL-19)', () => {
  /** `eq-old` (2024/25) con Luis y su staff; `eq-old2`, otro equipo del mismo entrenador. */
  beforeEach(() => {
    conTemporadaAnterior();
    datos.equipos = [
      ...(datos.equipos ?? []).map((e) =>
        e.uid === 'eq-old'
          ? { ...e, entrenadores_uids: ['p-coach'], ayudantes_uids: ['p-asist'] }
          : e,
      ),
      {
        ...(datos.equipos ?? []).find((e) => e.uid === 'eq-old')!,
        uid: 'eq-old2',
        nombre: 'Infantil 24/25',
        entrenadores_uids: ['p-coach'],
        ayudantes_uids: [],
        jugadores_uids: ['p-marta'],
      },
    ];
  });

  const html = () =>
    (vi.mocked(shareService.compartirPdf).mock.calls.at(-1)?.[0] ?? '').replace(/\u00a0/g, ' ');

  it('jugador: elige la temporada 2024/25 y ve su equipo de entonces hasta el último día', async () => {
    await renderComo('jugador', jugadorScreen(), { persona: 'p-luis', equipos: ['eq-1'] });
    await waitFor(() => expect(texto('seccion-asistencia')).toBeOnTheScreen());
    expect(texto('chip-temporada-2025-26').props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(texto('estadisticas-temporada')).toHaveTextContent('Temporada 2025/26');
    expect(texto('dato-convocado-valor')).toHaveTextContent('8');

    await press('chip-temporada-2024-25');
    await waitFor(() =>
      expect(texto('estadisticas-temporada')).toHaveTextContent('Temporada 2024/25'),
    );
    expect(texto('estadisticas-jugador')).toHaveTextContent('Luis Pérez');
    expect(screen.getByText('Equipo: Alevín 24/25')).toBeOnTheScreen();
    expect(texto('aviso-fin-temporada')).toHaveTextContent(
      'La temporada ha terminado: datos hasta el 30 jun 2025',
    );
    // Del 1-jul-2024 al final del 30-jun-2025 (el 5-jul ya no cuenta).
    expect(statsService.cargarEventosEstadisticas).toHaveBeenLastCalledWith(
      'club-a',
      ['eq-old'],
      new Date(2024, 6, 1, 12),
      new Date(2025, 6, 1, 23, 59, 59, 999),
    );
    expect(texto('dato-convocado-valor')).toHaveTextContent('4');
    expect(texto('dato-presente-valor')).toHaveTextContent('3');
    expect(texto('dato-tasa-valor')).toHaveTextContent('75 %');
    expect(texto('dato-goles-valor')).toHaveTextContent('2');
    // Sus propios datos de salud sí: la lesión seguía abierta al terminar la temporada.
    expect(statsService.cargarBienestarJugador).toHaveBeenLastCalledWith(
      'club-a',
      'eq-old',
      'p-luis',
      expect.any(Date),
    );
    expect(texto('analisis-riesgo-nivel')).toHaveTextContent('Riesgo alto');
    expect(texto('forma-sueno-valor')).toHaveTextContent('7');
    expect(screen.queryByTestId('seccion-sin-salud')).toBeNull();
    // Solo hubo un equipo: no hay selector de equipo.
    expect(screen.queryByTestId('chip-equipo')).toBeNull();

    await press('btn-compartir-pdf');
    expect(html()).toContain(
      'Temporada 2024/25 · La temporada ha terminado: datos hasta el 30 jun 2025 · Alevín 24/25',
    );

    await press('chip-temporada-2025-26');
    await waitFor(() => expect(texto('dato-convocado-valor')).toHaveTextContent('8'));
    expect(screen.queryByTestId('aviso-fin-temporada')).toBeNull();
  });

  it('sin equipo en la temporada elegida: lo dice y deja volver a otra', async () => {
    await abrirComoAna();
    await press('chip-temporada-2024-25');
    await waitFor(() => expect(texto('estadisticas-sin-equipo')).toBeOnTheScreen());
    expect(texto('estadisticas-sin-equipo')).toHaveTextContent(
      'No hay un equipo de la temporada 2024/25 para mostrar estadísticas.',
      { exact: false },
    );
    expect(statsService.cargarEventosEstadisticas).toHaveBeenCalledTimes(1);
    await press('chip-temporada-2025-26');
    await waitFor(() => expect(texto('seccion-asistencia')).toBeOnTheScreen());
  });

  it('entrenador: su equipo de entonces, sin bienestar ni salud, y elige entre los dos que llevaba', async () => {
    await renderComo('entrenador', equipoScreen(), { persona: 'p-coach', equipos: ['eq-1'] });
    await waitFor(() => expect(texto('seccion-resumen')).toBeOnTheScreen());
    expect(texto('seccion-forma-grupo')).toBeOnTheScreen();
    vi.clearAllMocks();

    await press('chip-temporada-2024-25');
    await waitFor(() => expect(texto('estadisticas-equipo')).toHaveTextContent('Alevín 24/25'));
    expect(texto('chip-equipo-eq-old').props.accessibilityState).toMatchObject({ selected: true });
    expect(texto('chip-equipo-eq-old2')).toBeOnTheScreen();
    expect(statsService.cargarEventosEstadisticas).toHaveBeenCalledWith(
      'club-a',
      ['eq-old'],
      expect.any(Date),
      expect.any(Date),
    );
    // Asistencia y partidos, sí (las reglas le dejan leer las estadísticas de aquel partido).
    expect(statsService.cargarEstadisticasPartidos).toHaveBeenCalledWith('club-a', ['par-o1']);
    expect(texto('dato-jugadores-valor')).toHaveTextContent('1');
    expect(texto('dato-pj-valor')).toHaveTextContent('1');
    expect(texto('dato-gf-valor')).toHaveTextContent('3');
    // Bienestar y salud de un equipo de otra temporada, no: ni se piden.
    expect(statsService.cargarBienestarEquipos).not.toHaveBeenCalled();
    expect(statsService.cargarSaludEquipos).not.toHaveBeenCalled();
    expect(texto('seccion-sin-salud')).toBeOnTheScreen();
    expect(screen.queryByTestId('seccion-forma-grupo')).toBeNull();

    await press('fila-ranking-p-luis');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EstadisticasJugador', {
      jugadorUid: 'p-luis',
      equipoUid: 'eq-old',
      temporadaUid: '2024-25',
    });

    await press('chip-equipo-eq-old2');
    await waitFor(() => expect(texto('estadisticas-equipo')).toHaveTextContent('Infantil 24/25'));
    expect(statsService.cargarEventosEstadisticas).toHaveBeenLastCalledWith(
      'club-a',
      ['eq-old2'],
      expect.any(Date),
      expect.any(Date),
    );
  });

  it('staff: un jugador de un equipo de otra temporada, sin su bienestar ni su salud', async () => {
    await renderComo(
      'entrenador',
      jugadorScreen({ jugadorUid: 'p-luis', equipoUid: 'eq-old', temporadaUid: '2024-25' }),
      { persona: 'p-coach', equipos: ['eq-1'] },
    );
    await waitFor(() => expect(texto('seccion-asistencia')).toBeOnTheScreen());
    // El equipo y la temporada vienen dados: no se eligen.
    expect(screen.queryByTestId('chip-temporada')).toBeNull();
    expect(texto('estadisticas-temporada')).toHaveTextContent('Temporada 2024/25');
    expect(texto('dato-goles-valor')).toHaveTextContent('2');
    expect(statsService.cargarBienestarJugador).not.toHaveBeenCalled();
    expect(statsService.cargarSaludJugador).not.toHaveBeenCalled();
    expect(texto('seccion-sin-salud')).toHaveTextContent(
      'solo los ven la coordinación, el propio jugador y su familia',
      { exact: false },
    );
    for (const id of ['seccion-analisis', 'seccion-alertas', 'seccion-forma']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    await press('btn-compartir-pdf');
    expect(html()).not.toContain('Análisis deportivo');
    expect(html()).toContain('Competitivas');
  });

  it('coordinador: la tabla de 2024/25 con las lesiones abiertas al terminar la temporada', async () => {
    await renderComo('coordinador', <EstadisticasClubScreen />, { persona: 'p-coord' });
    await waitFor(() => expect(texto('tabla-club')).toBeOnTheScreen());
    await press('chip-temporada-2024-25');
    await waitFor(() => expect(texto('fila-club-eq-old')).toBeOnTheScreen());
    expect(screen.queryByTestId('fila-club-eq-1')).toBeNull();
    expect(texto('estadisticas-temporada')).toHaveTextContent('Temporada 2024/25');
    expect(statsService.contarBienestarEquipos).toHaveBeenLastCalledWith(
      'club-a',
      ['eq-old', 'eq-old2'],
      new Date(2024, 6, 1, 12),
      new Date(2025, 5, 30, 23, 59, 59, 999),
    );
    expect(texto('celda-eq-old-asistencia')).toHaveTextContent('75 %');
    expect(texto('celda-eq-old-g')).toHaveTextContent('1');
    // Les-o1 tuvo el alta el 10-jul (abierta el 30-jun); les-o2, antes.
    expect(texto('celda-eq-old-lesiones')).toHaveTextContent('1');
    await press('fila-club-eq-old');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EstadisticasEquipo', {
      equipoUid: 'eq-old',
      temporadaUid: '2024-25',
    });
  });

  it('coordinador: el equipo de otra temporada, con el estado de forma a fin de temporada', async () => {
    await renderComo(
      'coordinador',
      equipoScreen({ equipoUid: 'eq-old', temporadaUid: '2024-25' }),
      { persona: 'p-coord' },
    );
    await waitFor(() => expect(texto('seccion-resumen')).toBeOnTheScreen());
    expect(screen.queryByTestId('chip-temporada')).toBeNull();
    expect(texto('estadisticas-equipo')).toHaveTextContent('Alevín 24/25');
    expect(texto('aviso-fin-temporada')).toHaveTextContent('30 jun 2025', { exact: false });
    expect(statsService.cargarBienestarEquipos).toHaveBeenCalledWith(
      'club-a',
      ['eq-old'],
      expect.any(Date),
    );
    // Solo cuenta el pre de antes del final (sueño 7, no el de julio) y Luis estaba lesionado.
    expect(texto('forma-sueno-valor')).toHaveTextContent('7');
    expect(texto('forma-riesgo')).toHaveTextContent(
      'Riesgo de lesión: 0 bajo · 0 moderado · 1 alto',
    );
  });
});
