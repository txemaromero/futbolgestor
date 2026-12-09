import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mockNavigation } from '../../../test/mocks/libraries';
import { asistencia, convDatos, resetConvocatorias } from '../../../test/utils/convocatoriasDatos';
import {
  clubFixture,
  datos,
  resetDatos,
  screenProps,
} from '../../../test/utils/coordinadorFixtures';
import { eventosDatos, HOY, resetEventos } from '../../../test/utils/eventosDatos';
import {
  alineacionF7,
  emitirIncidencias,
  incidencia,
  jugadoresF7,
  partDatos,
  PLANTILLA,
  resetPartido,
  SISTEMA_F7,
} from '../../../test/utils/partidoDatos';
import {
  makeMiembro,
  makeProfile,
  renderWithProviders,
} from '../../../test/utils/renderWithProviders';
import type { Incidencia, Partido, Rol } from '../../models';
import * as partidoService from '../../services/partido.service';
import { EventoDetalleScreen } from '../calendario/EventoDetalleScreen';
import { InicioEventos } from '../calendario/InicioEventos';
import { LineupEditor } from './LineupEditor';
import { PartidoEnCurso } from './PartidoEnCurso';
import { PartidoEnVivoScreen } from './PartidoEnVivoScreen';

vi.mock(
  '../../coordinator/useClubData',
  async () => (await import('../../../test/utils/coordinadorDatos')).useClubDataMock,
);
vi.mock(
  '../../services/eventos.service',
  async () => (await import('../../../test/utils/eventosDatos')).eventosServiceMock,
);
vi.mock(
  '../../services/convocatorias.service',
  async () => (await import('../../../test/utils/convocatoriasDatos')).convocatoriasServiceMock,
);
vi.mock(
  '../../services/asistencia.service',
  async () => (await import('../../../test/utils/convocatoriasDatos')).asistenciaServiceMock,
);
vi.mock(
  '../../services/bienestar.service',
  async () => (await import('../../../test/utils/bienestarDatos')).bienestarServiceMock,
);
vi.mock(
  '../../services/salud.service',
  async () => (await import('../../../test/utils/bienestarDatos')).saludServiceMock,
);
vi.mock(
  '../../services/partido.service',
  async () => (await import('../../../test/utils/partidoDatos')).partidoServiceMock,
);
vi.mock(
  '../../services/reloj.service',
  async () => (await import('../../../test/utils/partidoDatos')).relojServiceMock,
);

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const temporadaActiva = () => datos.temporadas?.find((t) => t.es_activa) ?? null;
const avisar = vi.fn();

function renderComo(
  rol: Rol,
  persona: string,
  ui: ReactElement,
  extra: { partidos?: boolean; tutelados?: string[] } = {},
) {
  const equipos = ['eq-1'];
  return renderWithProviders(ui, {
    auth: {
      profile: makeProfile({
        preferencias_notificacion: {
          convocatorias: true,
          cambios_evento: true,
          respuestas: true,
          salud: true,
          recordatorios: true,
          partidos: extra.partidos ?? true,
        },
      }),
    },
    club: {
      club: clubFixture,
      temporada: temporadaActiva(),
      miembro: makeMiembro({
        roles: [rol],
        persona_uid: persona,
        equipos_entrenador: rol === 'entrenador' ? equipos : [],
        equipos_ayudante: rol === 'ayudante' ? equipos : [],
        equipos_jugador: rol === 'jugador' ? equipos : [],
        equipos_familiar: rol === 'familiar' ? equipos : [],
        jugadores_tutelados: extra.tutelados ?? [],
      }),
    },
    role: { roles: [rol], activeRole: rol, visibleTeams: equipos },
    notifications: { showProfileNotification: avisar },
  });
}

const entrenador = (ui: ReactElement) => renderComo('entrenador', 'p-coach', ui);
const ayudante = (ui: ReactElement) => renderComo('ayudante', 'p-asist', ui);
const vivo = (uid: string) => <PartidoEnVivoScreen {...screenProps('PartidoEnVivo', { uid })} />;

function partido(uid: string, cambios: Partial<Partido>) {
  eventosDatos.partidos = eventosDatos.partidos.map((p) =>
    p.uid === uid ? { ...p, ...cambios } : p,
  );
}

/** `p-vivo` en la 1.ª parte, empezada a las 8:45 (minuto 16 a las 9:00), con la alineación F7. */
function enJuego(cambios: Partial<Partido> = {}) {
  partido('p-vivo', {
    parte_actual: 1,
    asistencia_validada: true,
    alineacion: alineacionF7(),
    sistema_juego_uid: 's-f7',
    reloj: { parte_iniciada_en: new Date(2026, 2, 10, 8, 45), segundos_pausados: 0 },
    ...cambios,
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HOY);
  resetDatos();
  resetEventos();
  resetConvocatorias();
  resetPartido();
  vi.clearAllMocks();
  datos.personas = [...(datos.personas ?? []), ...jugadoresF7()];
  datos.sistemas = [SISTEMA_F7];
  datos.equipos = datos.equipos?.map((e) =>
    e.uid === 'eq-1'
      ? { ...e, categoria_uid: 'cat-ale', jugadores_uids: PLANTILLA, sistema_juego_uid: 's-f7' }
      : e,
  );
  const conv = convDatos.convocatorias['partido_p-1'];
  if (conv) {
    convDatos.convocatorias['partido_p-1'] = {
      ...conv,
      jugadores_uids: PLANTILLA,
      jugadores_externos_uids: [],
    };
  }
  partido('p-1', { convocatoria_uid: 'partido_p-1', sistema_juego_uid: 's-f7' });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('LineupEditor', () => {
  const candidatos = PLANTILLA.map((uid, i) => ({
    jugador_uid: uid,
    nombre: `Jugador${i + 1} Prueba`,
    dorsal: i + 1,
  }));
  const editor = (alineacion: Partido['alineacion'] = [], onCerrar = vi.fn()) =>
    entrenador(
      <LineupEditor
        partidoUid="p-1"
        alineacion={alineacion}
        sistemaUid="s-f7"
        sistemas={[SISTEMA_F7]}
        candidatos={candidatos}
        ausentes={new Set(['j6'])}
        requeridos={7}
        onCerrar={onCerrar}
      />,
    );
  const orden = (s: string) =>
    within(screen.getByTestId(`lineup-seccion-${s}`))
      .getAllByTestId(/^lineup-fila-/)
      .map((e) => (e.props as { testID: string }).testID.replace('lineup-fila-', ''));

  it('ordena titulares y reservas por dorsal', async () => {
    await editor([
      { jugador_uid: 'j9', numero_camiseta: 9, posicion: 'portero', es_titular: true, orden: 0 },
      {
        jugador_uid: 'j2',
        numero_camiseta: 2,
        posicion: 'lateral_derecho',
        es_titular: true,
        orden: 1,
      },
      {
        jugador_uid: 'j5',
        numero_camiseta: 5,
        posicion: 'mediocentro',
        es_titular: true,
        orden: 4,
      },
      {
        jugador_uid: 'j8',
        numero_camiseta: 8,
        posicion: 'mediocentro',
        es_titular: false,
        orden: 0,
      },
      {
        jugador_uid: 'j3',
        numero_camiseta: 3,
        posicion: 'mediocentro',
        es_titular: false,
        orden: 1,
      },
    ]);
    expect(screen.getByTestId('lineup-editor-modal')).toBeTruthy();
    expect(orden('titulares')).toEqual(['j2', 'j5', 'j9']);
    expect(orden('reservas')).toEqual(['j3', 'j8']);
    // Disponibles: los convocados presentes que no están en la alineación (j6, ausente, no).
    expect(orden('disponibles')).toEqual(['j1', 'j4', 'j7']);
    expect(screen.getByTestId('lineup-contador')).toHaveTextContent('Titulares (3/7)');
  });

  it('asignar con botones, intercambiar puestos y dorsales repetidos', async () => {
    const onCerrar = vi.fn();
    await editor([], onCerrar);
    await press('btn-titular-j1');
    expect(screen.getByTestId('lineup-campo-marker-0')).toHaveTextContent('1');
    expect(screen.getByTestId('lineup-contador')).toHaveTextContent('Titulares (1/7)');
    // Puesto elegido en el campo y luego «Titular»: sustituye al que estaba.
    await press('lineup-campo-marker-0');
    await press('btn-titular-j4');
    expect(screen.getByTestId('lineup-campo-marker-0')).toHaveTextContent('4');
    expect(orden('disponibles')).toContain('j1');
    // Tocar dos puestos los intercambia.
    await press('btn-titular-j7');
    await press('lineup-campo-marker-1');
    await press('lineup-campo-marker-0');
    expect(screen.getByTestId('lineup-campo-marker-0')).toHaveTextContent('7');
    expect(screen.getByTestId('lineup-campo-marker-1')).toHaveTextContent('4');
    await press('btn-reserva-j2');
    expect(orden('reservas')).toEqual(['j2']);
    // Dorsal del partido repetido: no se guarda.
    await fireEvent.changeText(screen.getByTestId('input-dorsal-j2'), '4');
    await press('btn-guardar-alineacion');
    expect(screen.getByTestId('lineup-error')).toHaveTextContent(/dorsales repetidos/);
    expect(partidoService.guardarPreparacion).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('input-dorsal-j2'), '12');
    await press('btn-quitar-j7');
    await press('btn-guardar-alineacion');
    expect(partidoService.guardarPreparacion).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'p-1',
      {
        sistema_juego_uid: 's-f7',
        alineacion: expect.arrayContaining([
          expect.objectContaining({ jugador_uid: 'j4', es_titular: true, orden: 1 }),
          expect.objectContaining({ jugador_uid: 'j2', es_titular: false, numero_camiseta: 12 }),
        ]),
      },
    );
    expect(onCerrar).toHaveBeenCalled();
  });

  /**
   * Arrastra el marcador del puesto `i` del campo (300 × 435 por defecto): el dedo se mueve
   * `dx`, `dy` píxeles (BL-18).
   */
  const arrastrarPuesto = async (i: number, dx: number, dy: number) => {
    const id = `lineup-campo-arrastre-${i}`;
    const inicio = { nativeEvent: { pageX: 100, pageY: 100 } };
    await fireEvent(screen.getByTestId(id), 'startShouldSetResponderCapture', inicio);
    await fireEvent(screen.getByTestId(id), 'responderGrant', inicio);
    await fireEvent(screen.getByTestId(id), 'responderMove', {
      nativeEvent: { pageX: 100 + dx / 2, pageY: 100 + dy / 2 },
    });
    await fireEvent(screen.getByTestId(id), 'responderRelease', {
      nativeEvent: { pageX: 100 + dx, pageY: 100 + dy },
    });
  };
  const entre = (de: number, a: number) => {
    const p = SISTEMA_F7.posiciones;
    return [((p[a]!.x - p[de]!.x) * 300) as number, ((p[a]!.y - p[de]!.y) * 435) as number];
  };

  it('arrastrar un titular a otro puesto los intercambia; al banquillo, a reservas (BL-18)', async () => {
    await editor();
    await press('btn-titular-j1');
    await press('btn-titular-j4');
    expect(screen.getByTestId('lineup-campo-marker-0')).toHaveTextContent('1');
    expect(screen.getByTestId('lineup-campo-marker-1')).toHaveTextContent('4');
    // Mientras se arrastra, la pantalla no se desplaza.
    const inicio = { nativeEvent: { pageX: 100, pageY: 100 } };
    await fireEvent(
      screen.getByTestId('lineup-campo-arrastre-0'),
      'startShouldSetResponderCapture',
      inicio,
    );
    await fireEvent(screen.getByTestId('lineup-campo-arrastre-0'), 'responderGrant', inicio);
    expect(screen.getByTestId('lineup-scroll')).toHaveProp('scrollEnabled', false);
    await fireEvent(screen.getByTestId('lineup-campo-arrastre-0'), 'responderTerminate', inicio);
    expect(screen.getByTestId('lineup-scroll')).toHaveProp('scrollEnabled', true);

    const [dx, dy] = entre(0, 1);
    await arrastrarPuesto(0, dx!, dy!);
    expect(screen.getByTestId('lineup-campo-marker-0')).toHaveTextContent('4');
    expect(screen.getByTestId('lineup-campo-marker-1')).toHaveTextContent('1');
    // A un puesto libre: lo ocupa y deja el suyo libre.
    const [lx, ly] = entre(1, 3);
    await arrastrarPuesto(1, lx!, ly!);
    expect(screen.getByTestId('lineup-campo-marker-3')).toHaveTextContent('1');
    expect(screen.getByTestId('lineup-campo-marker-1')).not.toHaveTextContent('1');
    // Un arrastre largo, de un extremo del campo al otro, cae en su puesto.
    const ultimo = SISTEMA_F7.posiciones.length - 1;
    const [fx, fy] = entre(3, ultimo);
    await arrastrarPuesto(3, fx!, fy!);
    expect(screen.getByTestId(`lineup-campo-marker-${ultimo}`)).toHaveTextContent('1');
    const [vx, vy] = entre(ultimo, 3);
    await arrastrarPuesto(ultimo, vx!, vy!);
    expect(screen.getByTestId('lineup-campo-marker-3')).toHaveTextContent('1');
    // Debajo del campo (el banquillo): pasa a reservas.
    const portero = SISTEMA_F7.posiciones[0]!;
    await arrastrarPuesto(0, 0, (1.1 - portero.y) * 435);
    expect(orden('titulares')).toEqual(['j1']);
    expect(orden('reservas')).toEqual(['j4']);
    expect(screen.getByTestId('lineup-contador')).toHaveTextContent('Titulares (1/7)');
  });

  it('un toque no arrastra; un puesto libre no se arrastra; soltar lejos no cambia nada (BL-18)', async () => {
    await editor();
    await press('btn-titular-j1');
    const ocupado = screen.getByTestId('lineup-campo-arrastre-0');
    const libre = screen.getByTestId('lineup-campo-arrastre-1');
    const toque = { nativeEvent: { pageX: 100, pageY: 100 } };
    const capta = (el: typeof ocupado, x: number, y: number) =>
      (
        el.props as { onMoveShouldSetResponderCapture: (e: unknown) => boolean }
      ).onMoveShouldSetResponderCapture({ nativeEvent: { pageX: x, pageY: y } });
    await fireEvent(ocupado, 'startShouldSetResponderCapture', toque);
    // Moverse menos que el umbral es un toque (para seleccionar o intercambiar).
    expect(capta(ocupado, 104, 103)).toBe(false);
    expect(capta(ocupado, 100, 130)).toBe(true);
    await fireEvent(libre, 'startShouldSetResponderCapture', toque);
    expect(capta(libre, 100, 130)).toBe(false);
    // Soltarlo lejos de cualquier puesto (o en el suyo): sigue donde estaba.
    await arrastrarPuesto(0, 2, 3);
    expect(screen.getByTestId('lineup-campo-marker-0')).toHaveTextContent('1');
    const portero = SISTEMA_F7.posiciones[0]!;
    await arrastrarPuesto(0, (0.98 - portero.x) * 300, (0.5 - portero.y) * 435);
    expect(screen.getByTestId('lineup-campo-marker-0')).toHaveTextContent('1');
    expect(orden('titulares')).toEqual(['j1']);
  });

  it('arrastrar del banquillo a un puesto del campo', async () => {
    await editor();
    const portero = SISTEMA_F7.posiciones[0]!;
    await fireEvent(screen.getByTestId('lineup-banquillo'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 450, width: 300, height: 100 } },
    });
    const ficha = screen.getByTestId('ficha-j3');
    await fireEvent(ficha, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 60, height: 44 } },
    });
    // Centro de la ficha: (30, 472). Destino: el portero en un campo de 300 × 435.
    const dx = portero.x * 300 - 30;
    const dy = portero.y * 435 - 472;
    await fireEvent(ficha, 'responderGrant', { nativeEvent: { pageX: 100, pageY: 600 } });
    await fireEvent(screen.getByTestId('ficha-j3'), 'responderMove', {
      nativeEvent: { pageX: 100 + dx / 2, pageY: 600 + dy / 2 },
    });
    await fireEvent(screen.getByTestId('ficha-j3'), 'responderRelease', {
      nativeEvent: { pageX: 100 + dx, pageY: 600 + dy },
    });
    expect(screen.getByTestId('lineup-campo-marker-0')).toHaveTextContent('3');
    expect(orden('titulares')).toEqual(['j3']);
    // Soltar fuera del campo no cambia nada.
    await fireEvent(screen.getByTestId('ficha-j4'), 'layout', {
      nativeEvent: { layout: { x: 70, y: 0, width: 60, height: 44 } },
    });
    await fireEvent(screen.getByTestId('ficha-j4'), 'responderGrant', {
      nativeEvent: { pageX: 0, pageY: 0 },
    });
    await fireEvent(screen.getByTestId('ficha-j4'), 'responderRelease', {
      nativeEvent: { pageX: 5, pageY: 40 },
    });
    expect(orden('titulares')).toEqual(['j3']);
  });
});

describe('PartidoEnVivoScreen: preparación y gating', () => {
  it('sin asistencia validada ni alineación no se puede iniciar; los avisos enlazan a la acción', async () => {
    await entrenador(vivo('p-1'));
    expect(await screen.findByTestId('bloqueo-asistencia')).toHaveTextContent(
      /Valida la asistencia/,
    );
    expect(screen.getByTestId('bloqueo-titulares')).toHaveTextContent(/7 titulares/);
    expect(screen.getByTestId('btn-iniciar-partido')).toBeDisabled();
    expect(screen.getByTestId('marcador-nombre-local')).toHaveTextContent('Demo Infantil A');
    expect(screen.getByTestId('marcador-nombre-visitante')).toHaveTextContent('CD Rival');
    await press('btn-validar-asistencia');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('PaseLista', {
      tipo: 'partido',
      eventoUid: 'p-1',
    });
    await press('btn-configure-lineup');
    expect(await screen.findByTestId('lineup-editor-modal')).toBeTruthy();
  });

  it('un ausente en la alineación bloquea el inicio', async () => {
    partido('p-1', { asistencia_validada: true, alineacion: alineacionF7() });
    convDatos.asistencias['p-1'] = [asistencia('j3', 'ausente')];
    await entrenador(vivo('p-1'));
    expect(await screen.findByTestId('bloqueo-ausentes')).toBeTruthy();
    expect(screen.queryByTestId('bloqueo-asistencia')).toBeNull();
    expect(screen.getByTestId('btn-edit-lineup')).toBeTruthy();
    expect(screen.getByTestId('btn-iniciar-partido')).toBeDisabled();
  });

  it('con la asistencia validada y 7 titulares presentes se inicia', async () => {
    partido('p-1', { asistencia_validada: true, alineacion: alineacionF7() });
    convDatos.asistencias['p-1'] = [asistencia('j3', 'presente')];
    await entrenador(vivo('p-1'));
    await waitFor(() => expect(screen.getByTestId('btn-iniciar-partido')).toBeEnabled());
    expect(screen.queryByTestId(/^bloqueo-/)).toBeNull();
    await press('btn-iniciar-partido');
    expect(partidoService.aplicarAccion).toHaveBeenCalledWith(
      expect.anything(),
      { actorUid: expect.any(String), personaUid: 'p-coach' },
      'p-1',
      'iniciar',
      expect.any(Date),
    );
  });

  it('el entrenador configura partes y minutos', async () => {
    await entrenador(vivo('p-1'));
    await screen.findByTestId('seccion-configuracion');
    await press('input-partes-mas');
    expect(screen.getByTestId('input-partes-valor')).toHaveTextContent('3');
    await press('btn-guardar-configuracion');
    expect(partidoService.guardarConfiguracion).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'p-1',
      { partes: 3, minutos_por_parte: 45 },
    );
  });

  it('el ayudante no configura ni edita la alineación, pero puede iniciar', async () => {
    await ayudante(vivo('p-1'));
    expect(await screen.findByTestId('seccion-inicio')).toBeTruthy();
    expect(screen.queryByTestId('seccion-configuracion')).toBeNull();
    expect(screen.queryByTestId('btn-configure-lineup')).toBeNull();
  });

  it('el jugador ve que aún no ha empezado, sin preparación', async () => {
    await renderComo('jugador', 'j1', vivo('p-1'));
    expect(await screen.findByTestId('partido-sin-empezar')).toBeTruthy();
    expect(screen.queryByTestId('seccion-inicio')).toBeNull();
    expect(screen.queryByTestId('seccion-configuracion')).toBeNull();
  });
});

describe('PartidoEnVivoScreen: en juego', () => {
  it('marcador derivado de las incidencias, reloj y parte', async () => {
    enJuego();
    partDatos.incidencias['p-vivo'] = [
      incidencia({ tipo: 'gol', jugador_uid: 'j1', minuto: 5 }),
      incidencia({ tipo: 'gol_propia', equipo: 'rival', minuto: 9 }),
      incidencia({ tipo: 'gol', equipo: 'rival', minuto: 12, anulada: true }),
    ];
    await entrenador(vivo('p-vivo'));
    await waitFor(() => expect(screen.getByTestId('marcador-local')).toHaveTextContent('2'));
    expect(screen.getByTestId('marcador-visitante')).toHaveTextContent('0');
    expect(screen.getByTestId('partido-reloj')).toHaveTextContent("16'");
    expect(screen.getByTestId('partido-parte')).toHaveTextContent('1.ª parte de 2');
    expect(screen.getByTestId('partido-estado')).toHaveTextContent('En curso');
    expect(screen.getByTestId('timeline')).toHaveTextContent(/Gol de 1 · Jugador1 Prueba/);
    expect(screen.getByTestId('timeline')).toHaveTextContent(/anulada/);
    expect(screen.getByTestId('plantilla-enCampo')).toHaveTextContent(/En el campo \(7\)/);
  });

  it('gol en tres toques: tipo → jugador → confirmar (con el minuto del reloj)', async () => {
    enJuego();
    await entrenador(vivo('p-vivo'));
    await screen.findByTestId('seccion-controles');
    await press('btn-inc-propio-gol');
    expect(screen.getByTestId('incidencia-titulo')).toHaveTextContent('Gol · Demo Infantil A');
    // Solo los que están en el campo.
    expect(screen.queryByTestId('opcion-jugador-j8')).toBeNull();
    await press('opcion-jugador-j7');
    await press('opcion-asistencia-j6');
    await press('btn-confirmar-incidencia');
    expect(partidoService.registrarIncidencia).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ personaUid: 'p-coach' }),
      expect.objectContaining({ uid: 'p-vivo' }),
      expect.objectContaining({
        tipo: 'gol',
        equipo: 'propio',
        jugador_uid: 'j7',
        asistencia_uid: 'j6',
        parte: 1,
        minuto: 16,
        minuto_anadido: 0,
      }),
      [],
    );
    expect(avisar).toHaveBeenCalledWith(
      expect.objectContaining({ messageKey: 'partido.registrada.gol' }),
    );
    expect(screen.queryByTestId('modal-incidencia')).toBeNull();
  });

  it('minuto editable con añadido', async () => {
    enJuego({ reloj: { parte_iniciada_en: new Date(2026, 2, 10, 8, 15), segundos_pausados: 0 } });
    await entrenador(vivo('p-vivo'));
    await screen.findByTestId('seccion-controles');
    expect(screen.getByTestId('partido-reloj')).toHaveTextContent("45'+1'");
    await press('btn-inc-rival-gol');
    expect(screen.getByTestId('input-minuto-valor')).toHaveTextContent("45'+1'");
    await press('input-minuto-mas');
    expect(screen.getByTestId('input-minuto-valor')).toHaveTextContent("45'+2'");
    await press('btn-confirmar-incidencia');
    expect(partidoService.registrarIncidencia).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ tipo: 'gol', equipo: 'rival', minuto: 45, minuto_anadido: 2 }),
      [],
    );
  });

  it('amarilla en dos toques; la segunda del mismo jugador pide confirmación; el expulsado no aparece', async () => {
    enJuego();
    partDatos.incidencias['p-vivo'] = [
      incidencia({ tipo: 'amarilla', jugador_uid: 'j2', minuto: 5 }),
      incidencia({ tipo: 'roja', jugador_uid: 'j3', minuto: 8 }),
    ];
    await entrenador(vivo('p-vivo'));
    await waitFor(() => expect(screen.getByTestId('plantilla-expulsados')).toBeTruthy());
    await press('btn-inc-propio-amarilla');
    expect(screen.queryByTestId('opcion-jugador-j3')).toBeNull();
    expect(screen.getByTestId('opcion-jugador-j8')).toBeTruthy();
    await press('opcion-jugador-j4');
    expect(partidoService.registrarIncidencia).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ tipo: 'amarilla', jugador_uid: 'j4' }),
      expect.any(Array),
    );
    await press('btn-inc-propio-amarilla');
    await press('opcion-jugador-j2');
    expect(screen.getByTestId('incidencia-resumen')).toHaveTextContent(/segunda amarilla/);
    await press('btn-confirmar-incidencia');
    expect(partidoService.registrarIncidencia).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ tipo: 'segunda_amarilla', jugador_uid: 'j2' }),
      expect.any(Array),
    );
    expect(avisar).toHaveBeenLastCalledWith(
      expect.objectContaining({ messageKey: 'partido.registrada.expulsion' }),
    );
  });

  it('sustitución: sale uno del campo y entra uno del banquillo', async () => {
    enJuego();
    await entrenador(vivo('p-vivo'));
    await screen.findByTestId('seccion-controles');
    await press('btn-inc-propio-sustitucion');
    expect(screen.queryByTestId('opcion-jugador-j8')).toBeNull();
    await press('opcion-jugador-j1');
    expect(screen.queryByTestId('opcion-jugador-j2')).toBeNull();
    await press('opcion-jugador-j8');
    expect(partidoService.registrarIncidencia).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ tipo: 'sustitucion', sale_uid: 'j1', entra_uid: 'j8' }),
      [],
    );
  });

  it('amarilla rival con dorsal opcional; visitante: columnas simétricas', async () => {
    enJuego({ condicion: 'visitante' });
    await ayudante(vivo('p-vivo'));
    await screen.findByTestId('seccion-controles');
    expect(screen.getByTestId('marcador-nombre-local')).toHaveTextContent('Vecinos CF');
    expect(
      within(screen.getByTestId('columna-local')).getByTestId('btn-inc-rival-gol'),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('columna-visitante')).getByTestId('btn-inc-propio-gol'),
    ).toBeTruthy();
    await press('btn-inc-rival-amarilla');
    await fireEvent.changeText(screen.getByTestId('input-dorsal-rival'), '9a');
    await press('btn-confirmar-incidencia');
    expect(partidoService.registrarIncidencia).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ personaUid: 'p-asist' }),
      expect.anything(),
      expect.objectContaining({ tipo: 'amarilla', equipo: 'rival', dorsal_rival: 9 }),
      [],
    );
  });

  it('hidratación, fin de parte con confirmación y deshacer la última', async () => {
    enJuego();
    partDatos.incidencias['p-vivo'] = [
      incidencia({ tipo: 'amarilla', jugador_uid: 'j2', minuto: 5 }),
      incidencia({ tipo: 'gol', jugador_uid: 'j1', minuto: 7 }),
      incidencia({ tipo: 'pausa_hidratacion', minuto: 8 }),
    ];
    await entrenador(vivo('p-vivo'));
    await waitFor(() =>
      expect(screen.getByTestId('btn-deshacer')).toHaveTextContent(/Deshacer: Gol de 1 · Jugador1/),
    );
    await press('btn-hidratacion');
    expect(partidoService.aplicarAccion).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      'p-vivo',
      'pausar',
      expect.any(Date),
    );
    await press('btn-fin-parte');
    expect(screen.getByTestId('modal-confirmar-partido')).toHaveTextContent(
      /Terminar la 1.ª parte/,
    );
    await press('modal-confirmar-partido-confirm');
    expect(partidoService.aplicarAccion).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      'p-vivo',
      'fin_parte',
      expect.any(Date),
    );
    await press('btn-deshacer');
    await press('modal-confirmar-partido-confirm');
    expect(partidoService.anularIncidencia).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ uid: 'p-vivo' }),
      partDatos.incidencias['p-vivo']?.[1]?.uid,
      expect.any(Array),
    );
  });

  describe('corregir el minuto de una incidencia (BL-17)', () => {
    it('se toca en el timeline, se cambia el minuto y se guarda; sin cambios no escribe', async () => {
      enJuego();
      const inicio = incidencia({ tipo: 'inicio_parte', minuto: 0 });
      const gol = incidencia({ tipo: 'gol', jugador_uid: 'j1', minuto: 7 });
      partDatos.incidencias['p-vivo'] = [inicio, gol];
      await entrenador(vivo('p-vivo'));
      const fila = await screen.findByTestId(`timeline-${gol.uid}`);
      expect(fila).toHaveProp('accessibilityRole', 'button');
      expect(fila).toHaveProp(
        'accessibilityLabel',
        "7' Gol de 1 · Jugador1 Prueba. Corregir el minuto",
      );
      // El inicio de la parte no se corrige.
      expect(screen.getByTestId(`timeline-${inicio.uid}`)).not.toHaveProp(
        'accessibilityRole',
        'button',
      );
      // Sin cambios: se cierra sin escribir.
      await press(`timeline-${gol.uid}`);
      await press('modal-corregir-minuto-confirm');
      expect(screen.queryByTestId('modal-corregir-minuto')).toBeNull();
      expect(partidoService.corregirMinutoIncidencia).not.toHaveBeenCalled();

      await press(`timeline-${gol.uid}`);
      const modal = screen.getByTestId('modal-corregir-minuto');
      expect(within(modal).getByText("7' Gol de 1 · Jugador1 Prueba")).toBeOnTheScreen();
      await press('input-minuto-correccion-mas');
      await press('input-minuto-correccion-mas');
      expect(screen.getByTestId('input-minuto-correccion')).toHaveTextContent(/9'/);
      await press('modal-corregir-minuto-confirm');
      expect(partidoService.corregirMinutoIncidencia).toHaveBeenCalledWith(
        'club-a',
        'u-1',
        'p-vivo',
        gol.uid,
        { minuto: 9, minuto_anadido: 0 },
      );
      expect(avisar).toHaveBeenCalledWith({
        kind: 'success',
        messageKey: 'partido.corregir.hecho',
        params: { antes: "7'", despues: "9'" },
      });
      await waitFor(() => expect(screen.queryByTestId('modal-corregir-minuto')).toBeNull());
    });

    it('no deja guardar un minuto que hace incoherente el partido', async () => {
      enJuego();
      // j8 entra por j1 en el 10' y marca en el 12'.
      const cambio = incidencia({
        tipo: 'sustitucion',
        sale_uid: 'j1',
        entra_uid: 'j8',
        minuto: 10,
      });
      const gol = incidencia({ tipo: 'gol', jugador_uid: 'j8', minuto: 12 });
      partDatos.incidencias['p-vivo'] = [cambio, gol];
      await entrenador(vivo('p-vivo'));
      await screen.findByTestId(`timeline-${cambio.uid}`);
      await press(`timeline-${cambio.uid}`);
      for (let i = 0; i < 3; i++) await press('input-minuto-correccion-mas');
      await press('modal-corregir-minuto-confirm');
      expect(screen.getByTestId('correccion-incoherente')).toHaveTextContent(
        /no cuadra «12' Gol de 8 · Jugador8 Prueba»/,
      );
      expect(screen.getByTestId('modal-corregir-minuto-confirm')).toBeDisabled();
      expect(partidoService.corregirMinutoIncidencia).not.toHaveBeenCalled();
      // Con otro minuto, se puede.
      await press('input-minuto-correccion-menos');
      await press('input-minuto-correccion-menos');
      expect(screen.queryByTestId('correccion-incoherente')).toBeNull();
      await press('modal-corregir-minuto-confirm');
      expect(partidoService.corregirMinutoIncidencia).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'p-vivo',
        cambio.uid,
        { minuto: 11, minuto_anadido: 0 },
      );
    });

    it('con el partido terminado y el acta abierta, también', async () => {
      partido('p-final', {
        alineacion: alineacionF7(),
        parte_actual: 2,
        asistencia_validada: true,
      });
      // Partes de 45': la 2.ª va del 46' en adelante.
      const gol = incidencia({ tipo: 'gol', jugador_uid: 'j1', parte: 2, minuto: 60 });
      partDatos.incidencias['p-final'] = [gol];
      await entrenador(vivo('p-final'));
      await screen.findByTestId(`timeline-${gol.uid}`);
      await press(`timeline-${gol.uid}`);
      expect(screen.getByTestId('modal-corregir-minuto')).toBeOnTheScreen();
      expect(screen.getByTestId('input-minuto-correccion-valor')).toHaveTextContent("60'");
    });

    it.each([
      ['jugador', 'j1'],
      ['coordinador', 'p-coord'],
    ] as const)('%s: lo sigue sin poder corregir', async (rol, persona) => {
      enJuego();
      const gol = incidencia({ tipo: 'gol', jugador_uid: 'j1', minuto: 7 });
      partDatos.incidencias['p-vivo'] = [gol];
      await renderComo(rol, persona, vivo('p-vivo'));
      const fila = await screen.findByTestId(`timeline-${gol.uid}`);
      expect(fila).not.toHaveProp('accessibilityRole', 'button');
    });
  });

  it('pausado: «Reanudar»', async () => {
    enJuego({ estado: 'descanso' });
    await entrenador(vivo('p-vivo'));
    expect(await screen.findByTestId('btn-hidratacion')).toHaveTextContent('Reanudar');
    await press('btn-hidratacion');
    expect(partidoService.aplicarAccion).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      'p-vivo',
      'reanudar',
      expect.any(Date),
    );
  });

  it('entre partes: empezar la siguiente (y aún se registran cambios)', async () => {
    enJuego({ estado: 'entre_partes' });
    await entrenador(vivo('p-vivo'));
    expect(await screen.findByTestId('btn-iniciar-parte')).toHaveTextContent(
      'Empezar la 2.ª parte',
    );
    expect(screen.getByTestId('btn-inc-propio-sustitucion')).toBeTruthy();
    expect(screen.queryByTestId('btn-hidratacion')).toBeNull();
    expect(screen.queryByTestId('btn-fin-parte')).toBeNull();
    await press('btn-iniciar-parte');
    expect(partidoService.aplicarAccion).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      'p-vivo',
      'iniciar_parte',
      expect.any(Date),
    );
  });
});

describe('PartidoEnVivoScreen: acta y seguimiento', () => {
  it('cierre del acta con doble confirmación', async () => {
    partido('p-final', { alineacion: alineacionF7(), parte_actual: 2, asistencia_validada: true });
    partDatos.incidencias['p-final'] = [incidencia({ tipo: 'gol', jugador_uid: 'j1' })];
    await entrenador(vivo('p-final'));
    expect(await screen.findByTestId('seccion-acta')).toBeTruthy();
    expect(screen.queryByTestId('seccion-controles')).toBeNull();
    await press('btn-cerrar-acta');
    expect(screen.getByTestId('modal-confirmar-partido')).toHaveTextContent(/¿Cerrar el acta\?/);
    await press('modal-confirmar-partido-confirm');
    expect(screen.getByTestId('modal-confirmar-partido')).toHaveTextContent(/irreversible/);
    expect(partidoService.cerrarActa).not.toHaveBeenCalled();
    await press('modal-confirmar-partido-confirm');
    expect(partidoService.cerrarActa).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ personaUid: 'p-coach' }),
      expect.objectContaining({
        partido: expect.objectContaining({ uid: 'p-final' }),
        convocados: PLANTILLA,
        config: clubFixture.configuracion,
        incidencias: partDatos.incidencias['p-final'],
      }),
    );
    expect(avisar).toHaveBeenCalledWith(
      expect.objectContaining({ messageKey: 'partido.acta.cerrada', params: { count: 1 } }),
    );
  });

  it('acta cerrada: resumen con goleadores y minuto, sin acciones', async () => {
    partido('p-final', { acta_cerrada: true, alineacion: alineacionF7(), parte_actual: 2 });
    partDatos.incidencias['p-final'] = [
      incidencia({ tipo: 'inicio_parte', minuto: 0 }),
      incidencia({ tipo: 'gol', jugador_uid: 'j1', minuto: 10 }),
      incidencia({ tipo: 'gol', equipo: 'rival', dorsal_rival: 9, minuto: 50, parte: 2 }),
    ];
    await entrenador(vivo('p-final'));
    expect(await screen.findByTestId('resumen-partido')).toHaveTextContent(/Jornada 20/);
    await waitFor(() =>
      expect(screen.getByTestId('resumen-goles')).toHaveTextContent(/Gol de 1 · Jugador1 Prueba/),
    );
    expect(screen.getByTestId('resumen-goles')).toHaveTextContent(/10'/);
    expect(screen.getByTestId('resumen-goles')).toHaveTextContent(/Atlético Sur \(dorsal 9\)/);
    expect(screen.getByTestId('partido-estado')).toHaveTextContent('Acta cerrada');
    expect(screen.queryByTestId('btn-cerrar-acta')).toBeNull();
    expect(screen.queryByTestId('btn-deshacer')).toBeNull();
  });

  it('seguimiento en solo lectura del jugador, con aviso de gol', async () => {
    enJuego();
    await renderComo('jugador', 'j1', vivo('p-vivo'));
    expect(await screen.findByTestId('banner-seguimiento')).toBeTruthy();
    expect(screen.queryByTestId('seccion-controles')).toBeNull();
    expect(screen.queryByTestId('btn-inc-propio-gol')).toBeNull();
    await screen.findByTestId('timeline-vacio');
    await act(async () =>
      emitirIncidencias('p-vivo', [incidencia({ tipo: 'gol', jugador_uid: 'j1' })]),
    );
    await waitFor(() =>
      expect(avisar).toHaveBeenCalledWith(
        expect.objectContaining({
          messageKey: 'partido.avisos.gol',
          params: expect.objectContaining({ golesLocal: 1, golesVisitante: 0 }),
        }),
      ),
    );
  });

  it('aviso de gol solo con un gol nuevo: no al corregir un minuto ni al deshacer', async () => {
    enJuego();
    const g1 = incidencia({ tipo: 'gol', jugador_uid: 'j1', minuto: 5 });
    const g2 = incidencia({ tipo: 'gol', jugador_uid: 'j2', minuto: 9 });
    partDatos.incidencias['p-vivo'] = [g1, g2];
    await renderComo('jugador', 'j1', vivo('p-vivo'));
    await waitFor(() => expect(screen.getByTestId('marcador-local')).toHaveTextContent('2'));
    // El primero pasa a ser el último en el orden del partido.
    await act(async () => emitirIncidencias('p-vivo', [{ ...g1, minuto: 12 }, g2]));
    // Se deshace el último.
    await act(async () =>
      emitirIncidencias('p-vivo', [
        { ...g1, minuto: 12 },
        { ...g2, anulada: true },
      ]),
    );
    await waitFor(() => expect(screen.getByTestId('marcador-local')).toHaveTextContent('1'));
    expect(avisar).not.toHaveBeenCalledWith(
      expect.objectContaining({ messageKey: 'partido.avisos.gol' }),
    );
    const g3 = incidencia({ tipo: 'gol', jugador_uid: 'j3', minuto: 14 });
    await act(async () =>
      emitirIncidencias('p-vivo', [{ ...g1, minuto: 12 }, { ...g2, anulada: true }, g3]),
    );
    await waitFor(() =>
      expect(avisar).toHaveBeenCalledWith(
        expect.objectContaining({ messageKey: 'partido.avisos.gol' }),
      ),
    );
  });

  it('el coordinador también lo sigue; sin la preferencia, no hay avisos', async () => {
    enJuego();
    await renderComo('coordinador', 'p-coord', vivo('p-vivo'), { partidos: false });
    expect(await screen.findByTestId('banner-seguimiento')).toBeTruthy();
    expect(screen.queryByTestId('seccion-controles')).toBeNull();
    await act(async () =>
      emitirIncidencias('p-vivo', [
        incidencia({ tipo: 'gol', jugador_uid: 'j1' }),
        incidencia({ tipo: 'gol', jugador_uid: 'j2' }),
      ]),
    );
    await waitFor(() => expect(screen.getByTestId('marcador-local')).toHaveTextContent('2'));
    expect(avisar).not.toHaveBeenCalled();
  });

  it('partido cancelado', async () => {
    partido('p-1', { estado: 'cancelado' });
    await entrenador(vivo('p-1'));
    expect(await screen.findByTestId('partido-no-disponible')).toHaveTextContent(/cancelado/);
  });

  it('partido inexistente', async () => {
    await entrenador(vivo('no-existe'));
    expect(await screen.findByTestId('partido-no-disponible')).toBeTruthy();
  });
});

describe('acta cerrada: el coordinador anula una incidencia (BL-16)', () => {
  const coordinador = (ui: ReactElement) => renderComo('coordinador', 'p-coord', ui);
  function actaCerrada(incs: Incidencia[], cambios: Partial<Partido> = {}) {
    partido('p-final', {
      acta_cerrada: true,
      alineacion: alineacionF7(),
      parte_actual: 2,
      ...cambios,
    });
    partDatos.incidencias['p-final'] = incs;
  }

  it('toca una incidencia del resumen, confirma y se recalcula todo', async () => {
    const inicio = incidencia({ tipo: 'inicio_parte', minuto: 0 });
    const gol = incidencia({ tipo: 'gol', jugador_uid: 'j1', minuto: 10 });
    actaCerrada([inicio, gol]);
    await coordinador(vivo('p-final'));
    expect(await screen.findByTestId('resumen-anular-ayuda')).toHaveTextContent(
      /puedes anular una incidencia/,
    );
    await screen.findByTestId(`resumen-timeline-${gol.uid}`);
    // Solo lo que registró el staff: el inicio de la parte, no.
    expect(screen.getAllByLabelText(/\. Anular$/)).toHaveLength(1);
    await press(`resumen-timeline-${gol.uid}`);
    expect(screen.getByTestId('modal-anular-acta')).toHaveTextContent(
      /10' Gol de 1 · Jugador1 Prueba/,
    );
    expect(screen.getByTestId('anulacion-efectos')).toHaveTextContent(
      /el resultado, las estadísticas del partido y las sanciones/,
    );
    await press('modal-anular-acta-confirm');
    expect(partidoService.anularConActaCerrada).toHaveBeenCalledWith(expect.anything(), 'u-1', {
      partido: expect.objectContaining({ uid: 'p-final' }),
      incidenciaUid: gol.uid,
      incidencias: partDatos.incidencias['p-final'],
      config: clubFixture.configuracion,
    });
    expect(avisar).toHaveBeenCalledWith(
      expect.objectContaining({ messageKey: 'partido.anularActa.hecho', params: { count: 1 } }),
    );
    expect(screen.queryByTestId('anulacion-efectos')).toBeNull();
  });

  it('si otra depende de ella, primero esa: el gol de quien entró en el cambio', async () => {
    const cambio = incidencia({ tipo: 'sustitucion', sale_uid: 'j1', entra_uid: 'j8', minuto: 20 });
    const gol = incidencia({ tipo: 'gol', jugador_uid: 'j8', minuto: 25 });
    actaCerrada([cambio, gol]);
    await coordinador(vivo('p-final'));
    await screen.findByTestId(`resumen-timeline-${cambio.uid}`);
    await press(`resumen-timeline-${cambio.uid}`);
    expect(screen.getByTestId('anulacion-incoherente')).toHaveTextContent(
      /Sin ella no cuadra «25' Gol de 8 · Jugador8 Prueba»/,
    );
    await press('modal-anular-acta-confirm');
    expect(partidoService.anularConActaCerrada).not.toHaveBeenCalled();
    await press('modal-anular-acta-cancel');
    await press(`resumen-timeline-${gol.uid}`);
    expect(screen.queryByTestId('anulacion-incoherente')).toBeNull();
    expect(screen.getByTestId('anulacion-efectos')).toBeTruthy();
  });

  it('el entrenador no anula con el acta cerrada', async () => {
    const gol = incidencia({ tipo: 'gol', jugador_uid: 'j1', minuto: 10 });
    actaCerrada([gol]);
    await entrenador(vivo('p-final'));
    await screen.findByTestId(`resumen-timeline-${gol.uid}`);
    expect(screen.queryByTestId('resumen-anular-ayuda')).toBeNull();
    expect(screen.queryAllByLabelText(/\. Anular$/)).toHaveLength(0);
  });

  it('con la temporada del partido cerrada, tampoco el coordinador', async () => {
    const gol = incidencia({ tipo: 'gol', jugador_uid: 'j1', minuto: 10 });
    actaCerrada([gol], { temporada_uid: '2024-25' });
    await coordinador(vivo('p-final'));
    await screen.findByTestId(`resumen-timeline-${gol.uid}`);
    expect(screen.queryByTestId('resumen-anular-ayuda')).toBeNull();
    expect(screen.queryAllByLabelText(/\. Anular$/)).toHaveLength(0);
  });
});

describe('accesos al partido', () => {
  const detalle = (uid: string) => (
    <EventoDetalleScreen {...screenProps('EventoDetalle', { tipo: 'partido', uid })} />
  );

  it('detalle: el staff prepara el partido programado', async () => {
    await entrenador(detalle('p-1'));
    expect(await screen.findByTestId('btn-partido-en-vivo')).toHaveTextContent('Preparar partido');
    await press('btn-partido-en-vivo');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('PartidoEnVivo', { uid: 'p-1' });
  });

  it('detalle: el jugador no tiene nada que seguir antes del inicio', async () => {
    await renderComo('jugador', 'j1', detalle('p-1'));
    await screen.findByTestId('evento-titulo');
    expect(screen.queryByTestId('btn-partido-en-vivo')).toBeNull();
  });

  it('detalle: en juego, todos lo siguen', async () => {
    await renderComo('jugador', 'j1', detalle('p-vivo'));
    expect(await screen.findByTestId('btn-partido-en-vivo')).toHaveTextContent('Partido en vivo');
  });

  it('detalle: finalizado con el acta abierta, cerrarla', async () => {
    await entrenador(detalle('p-final'));
    expect(await screen.findByTestId('btn-partido-en-vivo')).toHaveTextContent('Cerrar el acta');
  });

  it('detalle: con el acta cerrada, el resumen (también la familia)', async () => {
    partido('p-final', { acta_cerrada: true });
    await renderComo('familiar', 'p-fam', detalle('p-final'), { tutelados: ['p-ana'] });
    expect(await screen.findByTestId('btn-partido-en-vivo')).toHaveTextContent(
      'Resumen del partido',
    );
  });

  it('Inicio: bloque «Partido en curso» con el marcador', async () => {
    partido('p-vivo', { marcador: { propio: 2, rival: 1 } });
    await renderComo('jugador', 'j1', <PartidoEnCurso />);
    expect(await screen.findByTestId('partido-en-curso-marcador-p-vivo')).toHaveTextContent(
      'Resultado: 2 – 1',
    );
    await press('btn-seguir-partido-p-vivo');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('calendario', {
      screen: 'PartidoEnVivo',
      params: { uid: 'p-vivo' },
    });
  });

  it('Inicio: acceso directo al partido en los eventos de hoy del ayudante', async () => {
    await ayudante(<InicioEventos modo="hoy" />);
    await screen.findByTestId('btn-inicio-partido-p-vivo');
    await press('btn-inicio-partido-p-vivo');
    expect(mockNavigation.navigate).toHaveBeenLastCalledWith('calendario', {
      screen: 'PartidoEnVivo',
      params: { uid: 'p-vivo' },
    });
  });

  it('Inicio sin partidos en juego', async () => {
    partido('p-vivo', { estado: 'finalizado' });
    await entrenador(<PartidoEnCurso />);
    expect(await screen.findByTestId('partido-en-curso-vacio')).toHaveTextContent(
      'No hay ningún partido en curso.',
    );
  });
});
