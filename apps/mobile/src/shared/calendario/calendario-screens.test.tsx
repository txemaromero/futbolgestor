import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setDeviceLocales } from '../../../test/mocks/expo-localization';
import { mockNavigation } from '../../../test/mocks/libraries';
import {
  datos,
  renderCoordinador,
  resetDatos,
  screenProps,
} from '../../../test/utils/coordinadorFixtures';
import {
  conSerie,
  entrenamientoDePrueba,
  eventosDatos,
  HOY,
  resetEventos,
} from '../../../test/utils/eventosDatos';
import { makeMiembro, renderWithProviders } from '../../../test/utils/renderWithProviders';
import * as eventosService from '../../services/eventos.service';
import { CalendarScreen } from './CalendarScreen';
import { EventoDetalleScreen } from './EventoDetalleScreen';
import { EntrenamientoFormScreen, PartidoFormScreen } from './EventoFormScreens';
import { HistorialScreen } from './HistorialScreen';

vi.mock(
  '../../coordinator/useClubData',
  async () => (await import('../../../test/utils/coordinadorDatos')).useClubDataMock,
);
vi.mock(
  '../../services/eventos.service',
  async () => (await import('../../../test/utils/eventosDatos')).eventosServiceMock,
);

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const type = (id: string, value: string) => fireEvent.changeText(screen.getByTestId(id), value);

/** Elige un día en el selector de fecha del formulario. */
const elegirDia = async (dia: Date) => {
  await press('input-dia');
  await fireEvent(screen.getByTestId('input-dia-picker'), 'valueChange', {}, dia);
  await press('input-dia-done');
};

const temporadaActiva = () => datos.temporadas?.find((t) => t.es_activa) ?? null;

/** Coordinador del club con la temporada activa 2025-26. */
const comoCoordinador = (ui: React.ReactElement) =>
  renderCoordinador(ui, {
    club: { temporada: temporadaActiva() },
    role: { visibleTeams: 'all' },
  });

/** Entrenador de Infantil A (eq-1). */
const comoEntrenador = (ui: React.ReactElement) =>
  renderWithProviders(ui, {
    club: {
      temporada: temporadaActiva(),
      miembro: makeMiembro({
        roles: ['entrenador'],
        persona_uid: 'p-coach',
        equipos_entrenador: ['eq-1'],
        equipos_jugador: [],
      }),
    },
    role: { roles: ['entrenador'], activeRole: 'entrenador', visibleTeams: ['eq-1'] },
  });

/** Jugadora de Infantil A. */
const comoJugador = (ui: React.ReactElement, visibleTeams: string[] = ['eq-1']) =>
  renderWithProviders(ui, {
    club: { temporada: temporadaActiva(), miembro: makeMiembro({ persona_uid: 'p-ana' }) },
    role: { roles: ['jugador'], activeRole: 'jugador', visibleTeams },
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HOY);
  resetDatos();
  resetEventos();
  vi.clearAllMocks();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Calendario (§8.3)', () => {
  it('coordinador: eventos del día de todos los equipos, con estado y equipo', async () => {
    await comoCoordinador(<CalendarScreen />);
    expect(screen.getByTestId('calendario-semana')).toBeOnTheScreen();
    const lista = await screen.findByTestId('lista-eventos-dia');
    expect(within(lista).getByText('Táctica')).toBeOnTheScreen();
    expect(within(lista).getByText('vs Vecinos CF')).toBeOnTheScreen();
    expect(screen.getByTestId('evento-p-vivo-en-curso')).toHaveTextContent(/En curso/);
    expect(within(lista).getByText('Entrenamiento · Alevín A')).toBeOnTheScreen();
    expect(screen.getByTestId('evento-e-1')).toHaveProp(
      'accessibilityLabel',
      'Entrenamiento, Táctica, 18:00 – 19:30 · Campo 1 · Polideportivo, Infantil A',
    );
    await press('evento-e-1');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EventoDetalle', {
      tipo: 'entrenamiento',
      uid: 'e-1',
    });
  });

  it('filtra por categoría, equipo y tipo', async () => {
    await comoCoordinador(<CalendarScreen />);
    await screen.findByTestId('lista-eventos-dia');
    await press('filtro-categoria-cat-ale');
    expect(screen.queryByTestId('evento-e-1')).toBeNull();
    expect(screen.getByTestId('evento-e-2')).toBeOnTheScreen();
    // Con la categoría elegida solo se ofrecen sus equipos.
    expect(screen.queryByTestId('filtro-equipo-eq-1')).toBeNull();
    await press('filtro-categoria-cat-ale');
    await press('filtro-equipo-eq-1');
    expect(screen.queryByTestId('evento-e-2')).toBeNull();
    await press('filtro-tipo-partido');
    expect(screen.queryByTestId('evento-e-1')).toBeNull();
    expect(screen.getByTestId('evento-p-vivo')).toBeOnTheScreen();
  });

  it('elige otro día, cambia a la vista mensual y vuelve a hoy', async () => {
    await comoCoordinador(<CalendarScreen />);
    await screen.findByTestId('lista-eventos-dia');
    expect(screen.getByTestId('dia-2026-03-10').props.marking).toMatchObject({ selected: true });
    await press('dia-2026-03-14');
    expect(screen.getByTestId('titulo-dia')).toHaveTextContent('Eventos del sábado, 14 de marzo');
    expect(screen.getByText('vs CD Rival')).toBeOnTheScreen();
    await press('calendario-modo-mes');
    expect(screen.getByTestId('calendario-mes')).toBeOnTheScreen();
    // La vista mensual marca también los días pasados (un punto por tipo).
    await waitFor(() =>
      expect(screen.getByTestId('dia-2026-03-07').props.marking.dots).toHaveLength(1),
    );
    await press('calendario-mes-mes-siguiente');
    expect(eventosService.subscribeEventos).toHaveBeenLastCalledWith(
      'club-a',
      'all',
      new Date(2026, 2, 30),
      new Date(2026, 4, 4),
      expect.any(Function),
      expect.any(Function),
    );
    await press('btn-hoy');
    expect(screen.getByTestId('titulo-dia')).toHaveTextContent(/martes, 10 de marzo/);
  });

  it('el día sin eventos muestra el estado vacío', async () => {
    await comoCoordinador(<CalendarScreen />);
    await screen.findByTestId('lista-eventos-dia');
    await press('dia-2026-03-12');
    // El 12 solo hay un entrenamiento cancelado: se ve tachado con su estado.
    expect(screen.getByTestId('evento-e-cancel-estado')).toHaveTextContent(/Cancelado/);
    eventosDatos.entrenamientos = [];
    eventosDatos.partidos = [];
    await press('calendario-modo-mes');
    expect(await screen.findByTestId('dia-vacio')).toBeOnTheScreen();
  });

  it('coordinador y entrenador crean eventos desde el día elegido; historial', async () => {
    await comoCoordinador(<CalendarScreen />);
    await screen.findByTestId('lista-eventos-dia');
    await press('btn-nuevo-entrenamiento');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EntrenamientoForm', {
      dia: '2026-03-10',
      equipoUid: undefined,
    });
    await press('filtro-equipo-eq-2');
    await press('btn-nuevo-partido');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('PartidoForm', {
      dia: '2026-03-10',
      equipoUid: 'eq-2',
    });
    await press('btn-historial');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Historial');
  });

  it('entrenador con un solo equipo: lo propone al crear y no ve otros equipos', async () => {
    await comoEntrenador(<CalendarScreen />);
    await screen.findByTestId('lista-eventos-dia');
    expect(screen.queryByTestId('evento-e-2')).toBeNull();
    expect(screen.queryByTestId('filtro-equipo')).toBeNull();
    await press('btn-nuevo-entrenamiento');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EntrenamientoForm', {
      dia: '2026-03-10',
      equipoUid: 'eq-1',
    });
  });

  it('jugador: solo sus equipos y sin botones de creación ni filtros de categoría', async () => {
    await comoJugador(<CalendarScreen />);
    await screen.findByTestId('lista-eventos-dia');
    expect(screen.getByTestId('evento-e-1')).toBeOnTheScreen();
    expect(screen.queryByTestId('evento-e-2')).toBeNull();
    expect(screen.queryByTestId('btn-nuevo-entrenamiento')).toBeNull();
    expect(screen.queryByTestId('filtro-categoria')).toBeNull();
    expect(eventosService.subscribeEventos).toHaveBeenCalledWith(
      'club-a',
      ['eq-1'],
      new Date(2026, 2, 9),
      new Date(2026, 2, 16),
      expect.any(Function),
      expect.any(Function),
    );
  });

  it('sin equipos asignados', async () => {
    await comoJugador(<CalendarScreen />, []);
    expect(screen.getByTestId('calendario-sin-equipos')).toBeOnTheScreen();
  });

  it('en inglés', async () => {
    __setDeviceLocales(['en-GB']);
    await comoCoordinador(<CalendarScreen />);
    expect(await screen.findByText('Events on Tuesday 10 March')).toBeOnTheScreen();
    expect(screen.getByTestId('btn-nuevo-partido')).toHaveTextContent('New match');
  });
});

describe('Detalle del evento', () => {
  it('entrenamiento: datos, recursos y acciones del coordinador', async () => {
    await comoCoordinador(
      <EventoDetalleScreen
        {...screenProps('EventoDetalle', { tipo: 'entrenamiento', uid: 'e-1' })}
      />,
    );
    expect(await screen.findByTestId('evento-titulo')).toHaveTextContent('Táctica');
    expect(screen.getByText('Entrenamiento · Infantil A')).toBeOnTheScreen();
    expect(screen.getByTestId('detalle-horario')).toHaveTextContent(/18:00 – 19:30/);
    expect(screen.getByTestId('detalle-recursos')).toHaveTextContent(/Campo 1/);
    expect(screen.getByText('Salida de balón')).toBeOnTheScreen();
    expect(screen.queryByTestId('detalle-serie')).toBeNull();
    await press('btn-editar-evento');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EntrenamientoForm', { uid: 'e-1' });
  });

  it('cancelar exige motivo y lo envía al servicio (con auditoría)', async () => {
    const { contexts } = await comoCoordinador(
      <EventoDetalleScreen
        {...screenProps('EventoDetalle', { tipo: 'entrenamiento', uid: 'e-1' })}
      />,
    );
    await screen.findByTestId('evento-titulo');
    await press('btn-cancelar-evento');
    expect(screen.queryByTestId('alcance-serie')).toBeNull();
    await press('modal-cancelar-evento-confirm');
    expect(screen.getByText('Este campo es obligatorio.')).toBeOnTheScreen();
    expect(eventosService.cancelarEvento).not.toHaveBeenCalled();
    await type('input-motivo-cancelacion', 'Campo impracticable');
    await press('modal-cancelar-evento-confirm');
    expect(eventosService.cancelarEvento).toHaveBeenCalledWith(
      'club-a',
      'u-1',
      'entrenamiento',
      'e-1',
      'Campo impracticable',
      'Infantil A · Táctica',
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'eventos.detalle.cancelado',
    });
  });

  it('partido: concentración, competición, partes y sistema; el jugador no gestiona', async () => {
    await comoJugador(
      <EventoDetalleScreen {...screenProps('EventoDetalle', { tipo: 'partido', uid: 'p-1' })} />,
    );
    expect(await screen.findByTestId('evento-titulo')).toHaveTextContent('vs CD Rival');
    expect(screen.getByTestId('detalle-concentracion')).toHaveTextContent(/09:15/);
    expect(screen.getByTestId('detalle-competicion')).toHaveTextContent(/Liga · Local/);
    expect(screen.getByTestId('detalle-partes')).toHaveTextContent(/2 × 45 min/);
    expect(screen.getByText('1-4-4-2')).toBeOnTheScreen();
    expect(screen.queryByTestId('btn-editar-evento')).toBeNull();
    expect(screen.queryByTestId('banner-solo-lectura')).toBeNull();
  });

  it('cancelado o finalizado: solo lectura, con motivo o resultado', async () => {
    await comoCoordinador(
      <EventoDetalleScreen
        {...screenProps('EventoDetalle', { tipo: 'entrenamiento', uid: 'e-cancel' })}
      />,
    );
    expect(await screen.findByTestId('detalle-motivo')).toHaveTextContent(/Lluvia/);
    expect(screen.getByTestId('banner-solo-lectura')).toBeOnTheScreen();
    expect(screen.queryByTestId('btn-cancelar-evento')).toBeNull();
  });

  it('partido finalizado: resultado', async () => {
    await comoCoordinador(
      <EventoDetalleScreen
        {...screenProps('EventoDetalle', { tipo: 'partido', uid: 'p-final' })}
      />,
    );
    expect(await screen.findByTestId('detalle-resultado')).toHaveTextContent(/3 – 1/);
  });

  it('cambio de última hora: aviso con la fecha del cambio', async () => {
    eventosDatos.entrenamientos = eventosDatos.entrenamientos.map((e) =>
      e.uid === 'e-1' ? { ...e, cambio_importante_en: new Date(2026, 2, 9, 20) } : e,
    );
    await comoJugador(
      <EventoDetalleScreen
        {...screenProps('EventoDetalle', { tipo: 'entrenamiento', uid: 'e-1' })}
      />,
    );
    expect(await screen.findByTestId('banner-cambio-ultima-hora')).toBeOnTheScreen();
    expect(screen.getByTestId('detalle-cambio')).toHaveTextContent(/Cambio de última hora/);
  });

  it('evento inexistente', async () => {
    await comoJugador(
      <EventoDetalleScreen {...screenProps('EventoDetalle', { tipo: 'partido', uid: 'nada' })} />,
    );
    expect(await screen.findByTestId('evento-no-encontrado')).toBeOnTheScreen();
  });
});

describe('Formulario de entrenamiento', () => {
  it('crea uno: el campo rellena el lugar y se comprueban conflictos con la agenda', async () => {
    const { contexts } = await comoCoordinador(
      <EntrenamientoFormScreen
        {...screenProps('EntrenamientoForm', { dia: '2026-03-17', equipoUid: 'eq-1' })}
      />,
    );
    // El vestuario está inactivo: solo se ofrece el campo.
    expect(screen.queryByTestId('recurso-r-2')).toBeNull();
    await press('recurso-r-1');
    expect(screen.getByTestId('input-lugar')).toHaveProp('value', 'Campo 1 · Polideportivo');
    await type('input-titulo', ' Rondos ');
    await press('btn-guardar-entrenamiento');
    await waitFor(() => expect(eventosService.crearEntrenamientos).toHaveBeenCalled());
    expect(eventosService.cargarAgenda).toHaveBeenCalledWith(
      'club-a',
      '2025-26',
      new Date(2026, 2, 16, 18),
      new Date(2026, 2, 18, 19, 30),
    );
    expect(eventosService.crearEntrenamientos).toHaveBeenCalledWith(
      'club-a',
      'u-1',
      {
        lugar: 'Campo 1 · Polideportivo',
        recurso_uids: ['r-1'],
        titulo: 'Rondos',
        descripcion: undefined,
        objetivos: undefined,
        equipo_uid: 'eq-1',
        temporada_uid: '2025-26',
      },
      [{ inicio: new Date(2026, 2, 17, 18), fin: new Date(2026, 2, 17, 19, 30) }],
      ['nuevo'],
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'eventos.form.creados',
      params: { count: 1 },
    });
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('repetición semanal: martes y jueves durante 4 semanas', async () => {
    await comoCoordinador(
      <EntrenamientoFormScreen
        {...screenProps('EntrenamientoForm', { dia: '2026-03-17', equipoUid: 'eq-1' })}
      />,
    );
    await type('input-lugar', 'Campo 2');
    await fireEvent(screen.getByTestId('switch-repetir'), 'valueChange', true);
    expect(screen.getByTestId('num-ocurrencias')).toHaveTextContent(/Se crearán 4 entrenamientos/);
    await press('dias-repeticion-3');
    expect(screen.getByTestId('dias-repeticion-3')).toBeChecked();
    expect(screen.getByTestId('num-ocurrencias')).toHaveTextContent(/Se crearán 8 entrenamientos/);
    await press('btn-guardar-entrenamiento');
    await waitFor(() => expect(eventosService.crearEntrenamientos).toHaveBeenCalled());
    const [, , , intervalos, ids] =
      vi.mocked(eventosService.crearEntrenamientos).mock.calls[0] ?? [];
    expect(intervalos?.map((i) => i.inicio.getDate())).toEqual([17, 19, 24, 26, 31, 2, 7, 9]);
    expect(ids).toEqual([
      'nuevo',
      'nuevo-002',
      'nuevo-003',
      'nuevo-004',
      'nuevo-005',
      'nuevo-006',
      'nuevo-007',
      'nuevo-008',
    ]);
  });

  it('valida antes de guardar (lugar, horas y días de repetición)', async () => {
    await comoCoordinador(
      <EntrenamientoFormScreen {...screenProps('EntrenamientoForm', { dia: '2026-03-17' })} />,
    );
    await fireEvent(screen.getByTestId('switch-repetir'), 'valueChange', true);
    await press('dias-repeticion-1');
    await press('btn-guardar-entrenamiento');
    expect(screen.getByTestId('select-equipo-error')).toHaveTextContent(
      /Este campo es obligatorio/,
    );
    expect(screen.getByText('Elige al menos un día.')).toBeOnTheScreen();
    expect(eventosService.cargarAgenda).not.toHaveBeenCalled();
    await press('select-equipo');
    await press('select-equipo-modal-item-eq-2');
    expect(screen.queryByTestId('select-equipo-error')).toBeNull();
  });

  it('conflicto de recurso: «Revisar» no guarda y deja el indicador; «Guardar de todos modos» sí', async () => {
    await comoCoordinador(
      <EntrenamientoFormScreen
        {...screenProps('EntrenamientoForm', { dia: '2026-03-10', equipoUid: 'eq-1' })}
      />,
    );
    await press('recurso-r-1');
    await press('btn-guardar-entrenamiento');
    const modal = await screen.findByTestId('modal-conflictos');
    expect(
      within(modal).getByText('Hay 1 conflicto. ¿Quieres guardar de todos modos?'),
    ).toBeOnTheScreen();
    expect(within(modal).getByTestId('conflicto-e-2')).toHaveTextContent(
      /Entrenamiento de Alevín A/,
    );
    expect(within(modal).getByText('Recursos: Campo 1')).toBeOnTheScreen();
    await fireEvent.press(within(modal).getByText('Revisar'));
    expect(eventosService.crearEntrenamientos).not.toHaveBeenCalled();
    expect(screen.getByTestId('indicador-conflictos')).toHaveTextContent(
      /1 conflicto pendiente de revisar/,
    );
    await press('btn-guardar-entrenamiento');
    await fireEvent.press(
      within(await screen.findByTestId('modal-conflictos')).getByText('Guardar de todos modos'),
    );
    await waitFor(() => expect(eventosService.crearEntrenamientos).toHaveBeenCalledTimes(1));
  });

  it('edita: sin repetición y avisando si es un cambio de última hora', async () => {
    eventosDatos.agenda = [];
    vi.mocked(eventosService.actualizarEntrenamiento).mockResolvedValueOnce({
      cambioImportante: true,
    });
    const { contexts } = await comoEntrenador(
      <EntrenamientoFormScreen {...screenProps('EntrenamientoForm', { uid: 'e-1' })} />,
    );
    expect(await screen.findByTestId('input-titulo')).toHaveProp('value', 'Táctica');
    expect(screen.queryByTestId('switch-repetir')).toBeNull();
    expect(screen.queryByTestId('select-equipo')).toBeNull();
    expect(screen.queryByTestId('alcance-serie')).toBeNull();
    await type('input-lugar', 'Campo 2');
    await type('input-descripcion', '');
    await press('btn-guardar-entrenamiento');
    await waitFor(() => expect(eventosService.actualizarEntrenamiento).toHaveBeenCalled());
    expect(eventosService.actualizarEntrenamiento).toHaveBeenCalledWith(
      'club-a',
      'u-1',
      'e-1',
      {
        lugar: 'Campo 2',
        recurso_uids: ['r-1'],
        titulo: 'Táctica',
        descripcion: undefined,
        objetivos: undefined,
      },
      { inicio: new Date(2026, 2, 10, 18), fin: new Date(2026, 2, 10, 19, 30) },
      'Infantil A · Táctica',
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'eventos.form.guardadoUltimaHora',
    });
  });

  it('un evento cancelado no se edita', async () => {
    await comoCoordinador(
      <EntrenamientoFormScreen {...screenProps('EntrenamientoForm', { uid: 'e-cancel' })} />,
    );
    expect(await screen.findByTestId('form-bloqueado')).toHaveTextContent(
      /Solo se pueden editar o cancelar los eventos programados./,
    );
  });

  it('sin permiso no se crea', async () => {
    await comoJugador(<EntrenamientoFormScreen {...screenProps('EntrenamientoForm')} />);
    expect(screen.getByTestId('form-bloqueado')).toHaveTextContent(
      /No tienes equipos en los que programar eventos./,
    );
  });

  it('sin temporada activa no se programan eventos', async () => {
    await renderCoordinador(<EntrenamientoFormScreen {...screenProps('EntrenamientoForm')} />, {
      club: { temporada: null },
      role: { visibleTeams: 'all' },
    });
    expect(screen.getByTestId('form-bloqueado')).toHaveTextContent(/No hay temporada activa/);
  });
});

describe('Formulario de partido', () => {
  it('partes y minutos por defecto según la modalidad del equipo (F7 2×25, F11 2×45)', async () => {
    await comoCoordinador(
      <PartidoFormScreen
        {...screenProps('PartidoForm', { dia: '2026-03-21', equipoUid: 'eq-2' })}
      />,
    );
    expect(screen.getByTestId('input-partes')).toHaveProp('value', '2');
    expect(screen.getByTestId('input-minutos')).toHaveProp('value', '25');
    expect(screen.getByTestId('duracion-prevista')).toHaveTextContent(/Duración prevista: 80 min/);
    // Alevín (F7): no hay sistemas de esa modalidad.
    expect(screen.queryByTestId('select-sistema')).toBeNull();
    await press('select-equipo');
    await press('select-equipo-modal-item-eq-1');
    expect(screen.getByTestId('input-minutos')).toHaveProp('value', '45');
    expect(screen.getByTestId('select-sistema')).toBeOnTheScreen();
  });

  it('crea el partido con su configuración', async () => {
    eventosDatos.agenda = [];
    await comoCoordinador(
      <PartidoFormScreen
        {...screenProps('PartidoForm', { dia: '2026-03-21', equipoUid: 'eq-2' })}
      />,
    );
    await type('input-rival', 'UD Norte');
    await press('partido-condicion-visitante');
    await type('input-lugar', 'Estadio Norte');
    await press('partido-competicion-copa');
    await type('input-jornada', 'x');
    await press('btn-guardar-partido');
    expect(screen.getByText('La jornada va de 0 a 100.')).toBeOnTheScreen();
    await type('input-jornada', '3');
    await press('btn-guardar-partido');
    await waitFor(() => expect(eventosService.crearPartido).toHaveBeenCalled());
    expect(eventosService.crearPartido).toHaveBeenCalledWith(
      'club-a',
      'u-1',
      {
        rival: 'UD Norte',
        condicion: 'visitante',
        fecha_inicio: new Date(2026, 2, 21, 10),
        hora_concentracion: undefined,
        lugar: 'Estadio Norte',
        recurso_uids: [],
        competicion: 'copa',
        jornada: 3,
        configuracion: { partes: 2, minutos_por_parte: 25 },
        sistema_juego_uid: undefined,
        equipo_uid: 'eq-2',
        temporada_uid: '2025-26',
      },
      'nuevo',
    );
  });

  it('edita un partido conservando la concentración y quitándola si se pide', async () => {
    eventosDatos.agenda = [];
    await comoEntrenador(<PartidoFormScreen {...screenProps('PartidoForm', { uid: 'p-1' })} />);
    expect(await screen.findByTestId('input-rival')).toHaveProp('value', 'CD Rival');
    expect(screen.getByTestId('input-concentracion')).toHaveTextContent(/09:15/);
    await press('input-concentracion-clear');
    await press('btn-guardar-partido');
    await waitFor(() => expect(eventosService.actualizarPartido).toHaveBeenCalled());
    const [, , uid, datosPartido, etiqueta] =
      vi.mocked(eventosService.actualizarPartido).mock.calls[0] ?? [];
    expect(uid).toBe('p-1');
    expect(datosPartido).toMatchObject({
      hora_concentracion: undefined,
      jornada: 20,
      sistema_juego_uid: 's-1',
      configuracion: { partes: 2, minutos_por_parte: 45 },
    });
    expect(etiqueta).toBe('Infantil A · CD Rival');
  });
});

describe('Series de entrenamientos (BL-11)', () => {
  const detalleSerie = () =>
    comoEntrenador(
      <EventoDetalleScreen
        {...screenProps('EventoDetalle', { tipo: 'entrenamiento', uid: 'ser' })}
      />,
    );
  const formSerie = () =>
    comoEntrenador(
      <EntrenamientoFormScreen {...screenProps('EntrenamientoForm', { uid: 'ser' })} />,
    );

  it('detalle: cuántos quedan y cancelar este y los siguientes con un motivo', async () => {
    conSerie();
    const { contexts } = await detalleSerie();
    expect(await screen.findByTestId('detalle-serie')).toHaveTextContent(
      /Quedan 3 entrenamientos programados desde este/,
    );
    await press('btn-cancelar-evento');
    expect(screen.getByTestId('alcance-serie-este')).toBeSelected();
    await press('alcance-serie-siguientes');
    await type('input-motivo-cancelacion', 'Fin de la temporada');
    await press('modal-cancelar-evento-confirm');
    expect(eventosService.cancelarSerie).toHaveBeenCalledWith(
      'club-a',
      'u-1',
      ['ser', 'ser-002', 'ser-003'],
      'Fin de la temporada',
      'Infantil A',
    );
    expect(eventosService.cancelarEvento).not.toHaveBeenCalled();
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'eventos.detalle.canceladosSerie',
      params: { count: 3 },
    });
  });

  it('detalle: por defecto se cancela solo este', async () => {
    conSerie();
    await detalleSerie();
    await screen.findByTestId('detalle-serie');
    await press('btn-cancelar-evento');
    await type('input-motivo-cancelacion', 'Lluvia');
    await press('modal-cancelar-evento-confirm');
    expect(eventosService.cancelarEvento).toHaveBeenCalledWith(
      'club-a',
      'u-1',
      'entrenamiento',
      'ser',
      'Lluvia',
      'Infantil A · Técnica',
    );
    expect(eventosService.cancelarSerie).not.toHaveBeenCalled();
  });

  it('detalle: el último programado de la serie no ofrece la serie; el jugador no la carga', async () => {
    conSerie();
    await comoEntrenador(
      <EventoDetalleScreen
        {...screenProps('EventoDetalle', { tipo: 'entrenamiento', uid: 'ser-003' })}
      />,
    );
    await screen.findByTestId('evento-titulo');
    await waitFor(() => expect(eventosService.cargarSerie).toHaveBeenCalled());
    expect(screen.queryByTestId('detalle-serie')).toBeNull();
    vi.mocked(eventosService.cargarSerie).mockClear();
    await comoJugador(
      <EventoDetalleScreen
        {...screenProps('EventoDetalle', { tipo: 'entrenamiento', uid: 'ser' })}
      />,
    );
    await screen.findByTestId('evento-titulo');
    expect(eventosService.cargarSerie).not.toHaveBeenCalled();
  });

  it('formulario: por defecto solo este; con «los siguientes», solo lo que cambia', async () => {
    conSerie();
    eventosDatos.agenda = [];
    const { contexts } = await formSerie();
    expect(await screen.findByTestId('alcance-serie')).toBeOnTheScreen();
    expect(screen.queryByTestId('alcance-serie-ayuda')).toBeNull();
    await press('alcance-serie-siguientes');
    expect(screen.getByTestId('alcance-serie-ayuda')).toBeOnTheScreen();
    await type('input-lugar', 'Campo 2');
    await type('input-objetivos', 'Presión');
    await press('btn-guardar-entrenamiento');
    await waitFor(() => expect(eventosService.actualizarSerieEntrenamientos).toHaveBeenCalled());
    expect(eventosService.actualizarSerieEntrenamientos).toHaveBeenCalledWith(
      'club-a',
      'u-1',
      ['ser', 'ser-002', 'ser-003'],
      { dias: 0, horario: null, lugar: 'Campo 2', objetivos: 'Presión' },
      'Infantil A',
    );
    expect(eventosService.actualizarEntrenamiento).not.toHaveBeenCalled();
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'eventos.form.guardadosSerie',
      params: { count: 3 },
    });
  });

  it('formulario: «solo este» guarda como siempre', async () => {
    conSerie();
    eventosDatos.agenda = [];
    await formSerie();
    await screen.findByTestId('alcance-serie');
    await type('input-lugar', 'Campo 2');
    await press('btn-guardar-entrenamiento');
    await waitFor(() => expect(eventosService.actualizarEntrenamiento).toHaveBeenCalled());
    expect(eventosService.actualizarSerieEntrenamientos).not.toHaveBeenCalled();
  });

  it('formulario: mover la serie no choca con sus propias franjas de antes', async () => {
    conSerie();
    // La agenda tiene el miércoles 18 ocupado por la propia serie.
    eventosDatos.agenda = [
      {
        ...(eventosDatos.agenda[0] as (typeof eventosDatos.agenda)[number]),
        uid: 'entrenamiento_ser-002',
        evento_uid: 'ser-002',
        equipo_uid: 'eq-1',
        fecha_inicio: new Date(2026, 2, 18, 18),
        fecha_fin: new Date(2026, 2, 18, 19, 30),
      },
    ];
    await formSerie();
    await screen.findByTestId('alcance-serie');
    await press('alcance-serie-siguientes');
    await elegirDia(new Date(2026, 2, 18));
    await press('btn-guardar-entrenamiento');
    await waitFor(() => expect(eventosService.actualizarSerieEntrenamientos).toHaveBeenCalled());
    expect(screen.queryByTestId('modal-conflictos')).toBeNull();
    expect(vi.mocked(eventosService.actualizarSerieEntrenamientos).mock.calls[0]?.[3]).toEqual({
      dias: 7,
      horario: null,
    });
  });

  it('formulario: no deja sacar de la temporada a ninguno de la serie', async () => {
    conSerie([
      entrenamientoDePrueba('ser-099', 'eq-1', new Date(2026, 5, 30, 18), 90, {
        serie_uid: 'ser',
      }),
    ]);
    eventosDatos.agenda = [];
    await formSerie();
    await screen.findByTestId('alcance-serie');
    await press('alcance-serie-siguientes');
    await elegirDia(new Date(2026, 2, 12));
    await press('btn-guardar-entrenamiento');
    expect(
      await screen.findByText('Algún entrenamiento de la serie quedaría fuera de la temporada.'),
    ).toBeOnTheScreen();
    expect(eventosService.actualizarSerieEntrenamientos).not.toHaveBeenCalled();
  });
});

describe('Historial (RF-013)', () => {
  it('coordinador: eventos pasados de la temporada actual y las 2 anteriores, filtrables', async () => {
    await comoCoordinador(<HistorialScreen />);
    const lista = await screen.findByTestId('lista-historial');
    const uids = within(lista)
      .getAllByTestId(/^historial-[ep]-[^-]+$/)
      .map((n) => String(n.props.testID));
    expect(uids).toEqual(['historial-p-final', 'historial-e-pasado', 'historial-e-old']);
    await press('historial-tipo-partido');
    expect(screen.queryByTestId('historial-e-pasado')).toBeNull();
    await press('historial-tipo-partido');
    await press('historial-temporada-2024-25');
    await waitFor(() => expect(screen.queryByTestId('historial-p-final')).toBeNull());
    expect(screen.getByTestId('historial-e-old')).toBeOnTheScreen();
    await press('historial-e-old');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EventoDetalle', {
      tipo: 'entrenamiento',
      uid: 'e-old',
    });
  });

  it('jugador: los equipos de temporadas anteriores en los que estaba', async () => {
    await renderWithProviders(<HistorialScreen />, {
      club: {
        temporada: temporadaActiva(),
        miembro: makeMiembro({ persona_uid: 'p-luis', equipos_jugador: [] }),
      },
      role: { roles: ['jugador'], activeRole: 'jugador', visibleTeams: [] },
    });
    expect(await screen.findByTestId('historial-e-old')).toBeOnTheScreen();
    expect(screen.queryByTestId('historial-p-final')).toBeNull();
    expect(eventosService.cargarTramoHistorial).toHaveBeenCalledWith(
      'club-a',
      ['eq-old'],
      ['entrenamiento', 'partido'],
      expect.any(Date),
      HOY,
    );
  });

  /** 45 entrenamientos de Infantil A, uno al día desde el 1 de enero de 2026. */
  const conMuchos = () =>
    eventosDatos.entrenamientos.push(
      ...Array.from({ length: 45 }, (_, i) =>
        entrenamientoDePrueba(
          `h${String(i + 1).padStart(2, '0')}`,
          'eq-1',
          new Date(2026, 0, 1 + i, 18),
          90,
          { estado: 'finalizado' },
        ),
      ),
    );

  it('por tramos: primero los recientes; al llegar al final, los anteriores (BL-10)', async () => {
    conMuchos();
    await comoCoordinador(<HistorialScreen />);
    expect(await screen.findByTestId('historial-h45')).toBeOnTheScreen();
    expect(screen.getByTestId('historial-h01')).toBeOnTheScreen();
    // El de la temporada pasada aún no se ha leído.
    expect(screen.queryByTestId('historial-e-old')).toBeNull();
    expect(screen.getByTestId('historial-cargados')).toHaveTextContent(
      'Se ven los eventos desde el 2 de diciembre de 2025.',
    );
    // Dos avisos seguidos del final de la lista leen el tramo una sola vez.
    const alFinal = screen.getByTestId('lista-historial').props.onEndReached as () => void;
    await act(async () => {
      alFinal();
      alFinal();
    });
    expect(await screen.findByTestId('historial-e-old')).toBeOnTheScreen();
    expect(screen.getAllByTestId('historial-e-old')).toHaveLength(1);
    expect(screen.getByTestId('historial-fin')).toBeOnTheScreen();
    expect(screen.queryByTestId('btn-historial-mas')).toBeNull();
    const llamadas = vi.mocked(eventosService.cargarTramoHistorial).mock.calls;
    expect(llamadas).toHaveLength(2);
    expect(llamadas[1]?.[4]).toEqual(new Date(2025, 11, 2, 9));
  });

  it('por tramos: el botón carga los anteriores y, si falla, se reintenta', async () => {
    conMuchos();
    await comoCoordinador(<HistorialScreen />);
    await screen.findByTestId('btn-historial-mas');
    vi.mocked(eventosService.cargarTramoHistorial).mockRejectedValueOnce(new Error('x'));
    await press('btn-historial-mas');
    expect(await screen.findByTestId('historial-error-mas')).toBeOnTheScreen();
    // Lo ya cargado sigue ahí; el final de la lista no reintenta solo.
    expect(screen.getByTestId('historial-h45')).toBeOnTheScreen();
    await fireEvent(screen.getByTestId('lista-historial'), 'onEndReached');
    expect(eventosService.cargarTramoHistorial).toHaveBeenCalledTimes(2);
    await press('btn-historial-reintentar');
    expect(await screen.findByTestId('historial-e-old')).toBeOnTheScreen();
    expect(screen.getByTestId('historial-fin')).toBeOnTheScreen();
  });

  it('el tipo y el equipo filtran ya en la consulta', async () => {
    await comoCoordinador(<HistorialScreen />);
    await screen.findByTestId('historial-p-final');
    await press('historial-tipo-partido');
    await waitFor(() =>
      expect(vi.mocked(eventosService.cargarTramoHistorial).mock.calls.at(-1)?.[2]).toEqual([
        'partido',
      ]),
    );
    await press('historial-equipo-eq-1');
    await waitFor(() =>
      expect(vi.mocked(eventosService.cargarTramoHistorial).mock.calls.at(-1)?.slice(1, 3)).toEqual(
        [['eq-1'], ['partido']],
      ),
    );
    expect(await screen.findByTestId('historial-p-final')).toBeOnTheScreen();
    expect(screen.queryByTestId('historial-e-pasado')).toBeNull();
  });

  it('rango de fechas sin eventos', async () => {
    await comoCoordinador(<HistorialScreen />);
    await screen.findByTestId('lista-historial');
    eventosDatos.entrenamientos = [];
    eventosDatos.partidos = [];
    await press('historial-temporada-2025-26');
    expect(await screen.findByTestId('historial-vacio')).toBeOnTheScreen();
  });
});
