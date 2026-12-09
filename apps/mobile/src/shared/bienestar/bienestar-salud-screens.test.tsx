import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mockNavigation } from '../../../test/mocks/libraries';
import { bienDatos, post, pre, resetBienestar } from '../../../test/utils/bienestarDatos';
import { resetConvocatorias } from '../../../test/utils/convocatoriasDatos';
import {
  clubFixture,
  datos,
  resetDatos,
  screenProps,
} from '../../../test/utils/coordinadorFixtures';
import { eventosDatos, HOY, resetEventos } from '../../../test/utils/eventosDatos';
import { makeMiembro, renderWithProviders } from '../../../test/utils/renderWithProviders';
import type { ConnectivityContextValue } from '../../contexts/ConnectivityContext';
import { EquipoActivoProvider } from '../../entrenador/EquipoActivo';
import type { Rol } from '../../models';
import * as bienestarService from '../../services/bienestar.service';
import * as personasService from '../../services/personas.service';
import * as saludService from '../../services/salud.service';
import { EventoDetalleScreen } from '../calendario/EventoDetalleScreen';
import { RespuestaCard } from '../convocatorias/RespuestaCard';
import { CicloPerfilCard } from '../perfil/CicloPerfilCard';
import {
  FichaEquipoScreen,
  MiSaludScreen,
  ReportarSaludScreen,
  SaludDetalleScreen,
  SaludEquipoScreen,
  SaludFormScreen,
} from '../salud/SaludScreens';
import { BienestarFormScreen } from './BienestarFormScreen';
import { BienestarResumenScreen } from './BienestarResumenScreen';
import { FormulariosPendientes } from './BienestarSeccion';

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
vi.mock('../../services/personas.service', () => ({
  getDatosPrivados: vi.fn(async () => ({ uid: 'datos', fecha_nacimiento: new Date(2012, 0, 1) })),
  actualizarPreferenciaCiclo: vi.fn(async () => undefined),
}));

const press = (id: string) => fireEvent.press(screen.getByTestId(id));

/** Tres formularios previos de Ana con la rodilla derecha en los últimos 14 días (BL-25). */
const rodillaRepetida = () =>
  [2, 5, 8].map((d) =>
    pre('p-ana', `e-f${d}`, {
      fecha: new Date(2026, 2, d, 18),
      molestias: [{ zona: 'rodilla_der', intensidad: 4 }],
    } as never),
  );
const type = (id: string, value: string) => fireEvent.changeText(screen.getByTestId(id), value);
const temporadaActiva = () => datos.temporadas?.find((t) => t.es_activa) ?? null;

interface Como {
  persona: string;
  equipos?: string[];
  tutelados?: string[];
}

function renderComo(
  rol: Rol,
  ui: ReactElement,
  como: Como,
  connectivity?: Partial<ConnectivityContextValue>,
) {
  const equipos = como.equipos ?? [];
  return renderWithProviders(<EquipoActivoProvider>{ui}</EquipoActivoProvider>, {
    connectivity,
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

const jugadora = (ui: ReactElement) =>
  renderComo('jugador', ui, { persona: 'p-ana', equipos: ['eq-1'] });
const entrenador = (ui: ReactElement) =>
  renderComo('entrenador', ui, { persona: 'p-coach', equipos: ['eq-1'] });
const formPre = (jugador = 'p-ana') =>
  screenProps('BienestarForm', {
    tipo: 'entrenamiento',
    eventoUid: 'e-1',
    fase: 'pre',
    jugadorUid: jugador,
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HOY);
  resetDatos();
  resetEventos();
  resetConvocatorias();
  resetBienestar();
  vi.clearAllMocks();
  datos.equipos = datos.equipos?.map((e) =>
    e.uid === 'eq-1' ? { ...e, jugadores_uids: ['p-ana', 'p-luis', 'p-marta'] } : e,
  );
  datos.personas = datos.personas?.map((p) =>
    ['p-ana', 'p-luis', 'p-marta'].includes(p.uid) ? { ...p, equipo_uid: 'eq-1' } : p,
  );
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Formulario de bienestar previo (§8.6)', () => {
  it('escalas obligatorias y envío con molestias y horas de sueño', async () => {
    const { contexts } = await jugadora(<BienestarFormScreen {...formPre()} />);
    expect(await screen.findByTestId('bienestar-estado')).toHaveTextContent('Pendiente');
    await press('btn-enviar-bienestar');
    expect(screen.getByTestId('escala-calidad_sueno-error')).toHaveTextContent(/obligatorio/);
    expect(bienestarService.guardarFormulario).not.toHaveBeenCalled();
    await press('escala-calidad_sueno-7');
    expect(screen.getByTestId('escala-calidad_sueno-7')).toBeChecked();
    await press('escala-estres-2');
    await press('escala-fatiga-4');
    await press('escala-dolor_muscular-1');
    await type('input-horas-sueno', '7,5');
    await press('btn-anadir-molestia');
    // La zona se elige de la lista (BL-15), buscando por su nombre.
    await press('input-molestia-zona-0');
    await type('input-molestia-zona-0-modal-search', 'gemelo');
    expect(screen.queryByTestId('input-molestia-zona-0-modal-item-rodilla_der')).toBeNull();
    await press('input-molestia-zona-0-modal-item-gemelo_der');
    expect(screen.getByTestId('input-molestia-zona-0')).toHaveTextContent('Gemelo derecho');
    await press('escala-molestia-0-6');
    // La categoría es mixta y la jugadora no lo activó: no se pregunta por el ciclo.
    expect(screen.queryByTestId('bloque-fase-menstrual')).toBeNull();
    await press('btn-enviar-bienestar');
    await waitFor(() => expect(bienestarService.guardarFormulario).toHaveBeenCalled());
    expect(bienestarService.guardarFormulario).toHaveBeenCalledWith('club-a', {
      actorUid: 'u-1',
      evento: {
        tipo: 'entrenamiento',
        uid: 'e-1',
        equipo_uid: 'eq-1',
        inicio: new Date(2026, 2, 10, 18),
      },
      jugadorUid: 'p-ana',
      formulario: {
        fase: 'pre',
        datos: {
          calidad_sueno: 7,
          estres: 2,
          fatiga: 4,
          dolor_muscular: 1,
          horas_sueno: 7.5,
          molestias: [{ zona: 'gemelo_der', intensidad: 6 }],
        },
      },
    });
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'bienestar.form.guardado',
    });
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('fase del ciclo: en mixto solo si la jugadora lo activó; en femenino siempre', async () => {
    vi.mocked(personasService.getDatosPrivados).mockResolvedValue({
      uid: 'datos',
      fecha_nacimiento: new Date(2012, 0, 1),
      registrar_fase_menstrual: true,
    } as never);
    await jugadora(<BienestarFormScreen {...formPre()} />);
    expect(await screen.findByTestId('bloque-fase-menstrual')).toBeOnTheScreen();
    for (const k of ['calidad_sueno', 'estres', 'fatiga', 'dolor_muscular'])
      await press(`escala-${k}-5`);
    await press('fase-menstrual-lutea');
    await press('btn-enviar-bienestar');
    await waitFor(() =>
      expect(vi.mocked(bienestarService.guardarFormulario).mock.calls[0]?.[1]).toMatchObject({
        faseMenstrual: 'lutea',
      }),
    );
  });

  it('categoría femenina: se pregunta sin activarlo; masculina: nunca', async () => {
    datos.categorias = datos.categorias?.map((c) =>
      c.uid === 'cat-inf' ? { ...c, genero: 'femenino' } : c,
    );
    await jugadora(<BienestarFormScreen {...formPre()} />);
    expect(await screen.findByTestId('bloque-fase-menstrual')).toBeOnTheScreen();
    expect(screen.getByText('Solo la ve el cuerpo técnico de tu equipo.')).toBeOnTheScreen();
  });

  it('enviado: se edita durante 24 h con los valores guardados', async () => {
    bienDatos.registros = [pre('p-ana', 'e-1', { calidad_sueno: 9 })];
    const { contexts } = await jugadora(<BienestarFormScreen {...formPre()} />);
    expect(await screen.findByTestId('bienestar-estado')).toHaveTextContent(
      /Enviado · se puede editar/,
    );
    expect(screen.getByTestId('escala-calidad_sueno-9')).toBeChecked();
    await press('btn-enviar-bienestar');
    await waitFor(() => expect(bienestarService.guardarFormulario).toHaveBeenCalled());
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'bienestar.form.editado',
    });
  });

  it('el familiar rellena por su tutelado; nadie rellena el de otro jugador', async () => {
    await renderComo('familiar', <BienestarFormScreen {...formPre()} />, {
      persona: 'p-fam',
      equipos: ['eq-1'],
      tutelados: ['p-ana'],
    });
    expect(await screen.findByTestId('bienestar-para')).toHaveTextContent('Para Ana López');
  });

  it('sin permiso', async () => {
    await renderComo('jugador', <BienestarFormScreen {...formPre('p-ana')} />, {
      persona: 'p-marta',
      equipos: ['eq-1'],
    });
    expect(await screen.findByTestId('bienestar-bloqueado')).toBeOnTheScreen();
  });
});

describe('Formulario posterior (RPE)', () => {
  const formPost = screenProps('BienestarForm', {
    tipo: 'entrenamiento',
    eventoUid: 'e-1',
    fase: 'post',
    jugadorUid: 'p-ana',
  });

  it('antes del final del evento aún no se abre', async () => {
    await jugadora(<BienestarFormScreen {...formPost} />);
    expect(await screen.findByTestId('bienestar-estado')).toHaveTextContent(/Se abre el/);
    expect(screen.queryByTestId('btn-enviar-bienestar')).toBeNull();
    expect(screen.getByTestId('bienestar-no-disponible')).toBeOnTheScreen();
  });

  it('tras el evento: RPE CR-10 con descriptor y duración del evento por defecto', async () => {
    vi.setSystemTime(new Date(2026, 2, 10, 20));
    await jugadora(<BienestarFormScreen {...formPost} />);
    expect(await screen.findByTestId('input-duracion')).toHaveProp('value', '90');
    await press('escala-rpe-7');
    expect(screen.getByTestId('escala-rpe-descriptor')).toHaveTextContent('Muy duro');
    await type('input-duracion', '0');
    await press('btn-enviar-bienestar');
    expect(screen.getByText('La duración va de 1 a 300 minutos.')).toBeOnTheScreen();
    await type('input-duracion', '75');
    await press('btn-enviar-bienestar');
    await waitFor(() =>
      expect(vi.mocked(bienestarService.guardarFormulario).mock.calls[0]?.[1].formulario).toEqual({
        fase: 'post',
        datos: { rpe: 7, duracion_min: 75 },
      }),
    );
  });
});

describe('Bienestar en el detalle, en Inicio y desde la convocatoria', () => {
  it('jugadora: estado de cada formulario y acceso al pre', async () => {
    await jugadora(
      <EventoDetalleScreen
        {...screenProps('EventoDetalle', { tipo: 'entrenamiento', uid: 'e-1' })}
      />,
    );
    expect(await screen.findByTestId('form-pre-e-1-p-ana-estado')).toHaveTextContent('Pendiente');
    expect(screen.getByTestId('form-post-e-1-p-ana-estado')).toHaveTextContent(/Se abre el/);
    await press('form-pre-e-1-p-ana-abrir');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('calendario', {
      screen: 'BienestarForm',
      params: { tipo: 'entrenamiento', eventoUid: 'e-1', fase: 'pre', jugadorUid: 'p-ana' },
    });
  });

  it('staff: cuántos han respondido y acceso al resumen', async () => {
    bienDatos.registros = [pre('p-ana', 'e-1')];
    await entrenador(
      <EventoDetalleScreen
        {...screenProps('EventoDetalle', { tipo: 'entrenamiento', uid: 'e-1' })}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId('bienestar-respondidos')).toHaveTextContent(
        /1 de 3 previos · 0 de 3 posteriores/,
      ),
    );
    await press('btn-resumen-bienestar');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('BienestarResumen', {
      tipo: 'entrenamiento',
      eventoUid: 'e-1',
    });
  });

  it('Inicio: formularios pendientes; desaparecen al enviarlos', async () => {
    await jugadora(<FormulariosPendientes />);
    expect(await screen.findByTestId('form-pre-e-1-p-ana')).toHaveTextContent(
      /Bienestar previo · Táctica/,
    );
  });

  it('Inicio sin pendientes', async () => {
    bienDatos.registros = [pre('p-ana', 'e-1')];
    await jugadora(<FormulariosPendientes />);
    await waitFor(() => expect(screen.queryByTestId('form-pre-e-1-p-ana')).toBeNull());
  });

  it('desde la respuesta a la convocatoria, en la ventana del pre (§8.4)', async () => {
    vi.setSystemTime(new Date(2026, 2, 13, 12));
    await jugadora(<RespuestaCard convId="partido_p-1" jugadorUid="p-ana" />);
    await screen.findByTestId('respuesta-p-ana-bienestar');
    await press('respuesta-p-ana-bienestar');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('calendario', {
      screen: 'BienestarForm',
      params: { tipo: 'partido', eventoUid: 'p-1', fase: 'pre', jugadorUid: 'p-ana' },
    });
  });
});

describe('Resumen para el entrenador (§8.6, §9.2)', () => {
  beforeEach(() => {
    bienDatos.registros = [
      pre('p-ana', 'e-1'),
      pre('p-luis', 'e-1', {
        calidad_sueno: 2,
        estres: 8,
        fatiga: 8,
        dolor_muscular: 7,
        molestias: [{ zona: 'rodilla_der', intensidad: 8 }],
      } as never),
      post('p-ana', 'e-1', 6),
    ];
    bienDatos.ciclos = { 'e-1_p-luis': 'lutea' };
  });

  it('medias, semáforo por jugador, alertas y la fase del ciclo para el staff', async () => {
    await entrenador(
      <BienestarResumenScreen
        {...screenProps('BienestarResumen', { tipo: 'entrenamiento', eventoUid: 'e-1' })}
      />,
    );
    expect(await screen.findByTestId('resumen-respondidos')).toHaveTextContent(
      '2 de 3 previos · 1 de 3 posteriores',
    );
    expect(screen.getByTestId('semaforo-p-luis')).toHaveTextContent(/Hooper 31 · Alto/);
    expect(screen.getByTestId('semaforo-p-ana')).toHaveTextContent(/Bien/);
    const alertas = screen.getByTestId('resumen-alertas');
    expect(within(alertas).getByTestId('alerta-p-luis')).toHaveTextContent(/Índice Hooper alto/);
    // Marta tiene una lesión activa: riesgo alto.
    expect(within(alertas).getByTestId('alerta-p-marta')).toHaveTextContent(/Riesgo alto/);
    expect(screen.getByText(/Rodilla derecha \(8\/10\)/)).toBeOnTheScreen();
    expect(await screen.findByTestId('ciclo-p-luis')).toHaveTextContent('Ciclo: Lútea');
  });

  it('molestias repetidas en la misma zona: alerta con la zona y las veces (BL-25)', async () => {
    bienDatos.registros = [...bienDatos.registros, ...rodillaRepetida()];
    await entrenador(
      <BienestarResumenScreen
        {...screenProps('BienestarResumen', { tipo: 'entrenamiento', eventoUid: 'e-1' })}
      />,
    );
    expect(await screen.findByTestId('alerta-p-ana-molestias_repetidas')).toHaveTextContent(
      /^⚠ Molestias repetidas: Rodilla derecha \(3\) en 14 días$/,
    );
  });

  it('un externo convocado con una lesión activa en su equipo: riesgo alto (BL-14)', async () => {
    // El partido p-1 tiene la convocatoria publicada con un externo (p-otro, de Alevín A).
    eventosDatos.partidos = eventosDatos.partidos.map((p) =>
      p.uid === 'p-1' ? { ...p, convocatoria_uid: 'partido_p-1' } : p,
    );
    bienDatos.lesionadosClub = ['p-otro'];
    await entrenador(
      <BienestarResumenScreen
        {...screenProps('BienestarResumen', { tipo: 'partido', eventoUid: 'p-1' })}
      />,
    );
    const alertas = await screen.findByTestId('resumen-alertas');
    expect(await within(alertas).findByTestId('alerta-p-otro')).toHaveTextContent(/Riesgo alto/);
  });

  it('el coordinador ve el resumen pero nunca la fase del ciclo (ADR-0015)', async () => {
    await renderComo(
      'coordinador',
      <BienestarResumenScreen
        {...screenProps('BienestarResumen', { tipo: 'entrenamiento', eventoUid: 'e-1' })}
      />,
      {
        persona: 'p-coord',
      },
    );
    expect(await screen.findByTestId('semaforo-p-luis')).toBeOnTheScreen();
    expect(screen.queryByTestId('ciclo-p-luis')).toBeNull();
    expect(bienestarService.cargarCiclos).not.toHaveBeenCalled();
  });

  it('un jugador no ve el resumen', async () => {
    await jugadora(
      <BienestarResumenScreen
        {...screenProps('BienestarResumen', { tipo: 'entrenamiento', eventoUid: 'e-1' })}
      />,
    );
    expect(await screen.findByTestId('resumen-bloqueado')).toBeOnTheScreen();
  });
});

describe('Salud (§8.6)', () => {
  it('salud del equipo: sin revisar primero, filtros y alta de incidencia', async () => {
    await entrenador(<SaludEquipoScreen />);
    expect(await screen.findByTestId('salud-sin-revisar')).toHaveTextContent(
      '1 incidencia sin revisar',
    );
    const ids = screen.getAllByTestId(/^incidencia-s\d$/).map((n) => String(n.props.testID));
    expect(ids).toEqual(['incidencia-s2', 'incidencia-s1']);
    await press('filtro-estado-salud-alta');
    expect(screen.getByTestId('incidencia-s3')).toBeOnTheScreen();
    expect(screen.queryByTestId('incidencia-s1')).toBeNull();
    await press('btn-nueva-incidencia');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('SaludForm', {});
  });

  it('detalle: no enseña el progreso hasta tener el seguimiento (nada de «0 %» de paso)', async () => {
    vi.mocked(saludService.subscribeSeguimiento).mockImplementationOnce(() => () => undefined);
    await entrenador(<SaludDetalleScreen {...screenProps('SaludDetalle', { saludId: 's1' })} />);
    await waitFor(() => expect(saludService.subscribeSeguimiento).toHaveBeenCalled());
    expect(screen.queryByTestId('salud-progreso')).toBeNull();
    expect(screen.getByLabelText('Cargando…')).toBeOnTheScreen();
  });

  it('detalle del staff: revisar, seguimiento validado, gráfica y alta', async () => {
    const { contexts } = await entrenador(
      <SaludDetalleScreen {...screenProps('SaludDetalle', { saludId: 's1' })} />,
    );
    expect(await screen.findByTestId('salud-titulo')).toHaveTextContent('Lesión · Tobillo derecho');
    expect(await screen.findByTestId('salud-progreso')).toHaveTextContent('60 %');
    expect(screen.getByTestId('grafica-progreso')).toHaveProp(
      'accessibilityLabel',
      'Progreso de la recuperación: 60 %',
    );
    expect(screen.getByText('Carrera suave')).toBeOnTheScreen();
    await type('input-nota-seguimiento', 'Trabajo con balón');
    await type('input-progreso', '120');
    await press('btn-guardar-seguimiento');
    expect(screen.getByText('El progreso va de 0 a 100.')).toBeOnTheScreen();
    await type('input-progreso', '80');
    await press('btn-guardar-seguimiento');
    await waitFor(() => expect(saludService.anadirSeguimiento).toHaveBeenCalled());
    expect(vi.mocked(saludService.anadirSeguimiento).mock.calls[0]?.[3]).toEqual({
      nota: 'Trabajo con balón',
      progreso_pct: 80,
      registrado_por: 'p-coach',
    });
    await press('btn-alta');
    await press('modal-alta-confirm');
    await waitFor(() =>
      expect(saludService.darAlta).toHaveBeenCalledWith('club-a', 'u-1', 's1', HOY),
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'salud.detalle.altaHecha',
    });
  });

  it('revisar un reporte del jugador; la jugadora lo ve sin poder editarlo', async () => {
    await entrenador(<SaludDetalleScreen {...screenProps('SaludDetalle', { saludId: 's2' })} />);
    await screen.findByTestId('btn-revisar');
    await press('btn-revisar');
    await waitFor(() =>
      expect(saludService.revisarIncidencia).toHaveBeenCalledWith('club-a', 'u-1', 's2'),
    );
  });

  it('jugadora: solo lectura con su progreso', async () => {
    await jugadora(<SaludDetalleScreen {...screenProps('SaludDetalle', { saludId: 's2' })} />);
    expect(await screen.findByTestId('salud-sin-revisar-chip')).toBeOnTheScreen();
    expect(screen.queryByTestId('btn-editar-salud')).toBeNull();
    expect(screen.queryByTestId('btn-guardar-seguimiento')).toBeNull();
  });

  it('formulario del staff: jugador de su plantilla y guardado revisado', async () => {
    const { contexts } = await entrenador(<SaludFormScreen {...screenProps('SaludForm', {})} />);
    await press('btn-guardar-incidencia');
    expect(screen.getByTestId('select-jugador-salud-error')).toBeOnTheScreen();
    await press('select-jugador-salud');
    await press('select-jugador-salud-modal-item-p-luis');
    await press('input-zona');
    // Se busca también por la región.
    await type('input-zona-modal-search', 'cadera y muslos');
    expect(screen.queryByTestId('input-zona-modal-item-rodilla_izq')).toBeNull();
    await press('input-zona-modal-item-isquiotibiales_der');
    await press('salud-gravedad-grave');
    await press('btn-guardar-incidencia');
    await waitFor(() => expect(saludService.guardarIncidencia).toHaveBeenCalled());
    expect(vi.mocked(saludService.guardarIncidencia).mock.calls[0]).toEqual([
      'club-a',
      'u-1',
      null,
      expect.objectContaining({
        jugador_uid: 'p-luis',
        equipo_uid: 'eq-1',
        zona: 'isquiotibiales_der',
        gravedad: 'grave',
        estado: 'activa',
      }),
      'p-coach',
    ]);
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'salud.form.guardado',
    });
  });

  it('editar: una zona escrita antes de la lista se abre como «Otra zona»; una enfermedad puede ir sin zona', async () => {
    await entrenador(<SaludFormScreen {...screenProps('SaludForm', { saludId: 's2' })} />);
    expect(await screen.findByTestId('input-zona')).toHaveTextContent('Otra zona (escribirla)');
    expect(screen.getByTestId('input-zona-otra')).toHaveProp('value', 'Rodilla');
    await press('salud-tipo-enfermedad');
    await press('input-zona');
    await press('input-zona-modal-item-');
    expect(screen.queryByTestId('input-zona-otra')).toBeNull();
    await press('btn-guardar-incidencia');
    await waitFor(() => expect(saludService.guardarIncidencia).toHaveBeenCalled());
    expect(vi.mocked(saludService.guardarIncidencia).mock.calls[0]?.[3]).toMatchObject({
      tipo: 'enfermedad',
      zona: undefined,
    });
  });

  it('un jugador no edita incidencias', async () => {
    await jugadora(<SaludFormScreen {...screenProps('SaludForm', { saludId: 's2' })} />);
    expect(await screen.findByTestId('salud-form-bloqueado')).toBeOnTheScreen();
  });

  it('mi salud y reporte privado', async () => {
    await jugadora(<MiSaludScreen />);
    expect(await screen.findByTestId('incidencia-s2')).toHaveTextContent(/Molestia · Rodilla/);
    expect(screen.queryByTestId('incidencia-s1')).toBeNull();
    await press('btn-reportar-salud');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('ReportarSalud', {});
  });

  it('reportar: zona obligatoria y envío al cuerpo técnico', async () => {
    const { contexts } = await jugadora(
      <ReportarSaludScreen {...screenProps('ReportarSalud', {})} />,
    );
    await press('btn-enviar-reporte');
    expect(screen.getByText('Indica la zona.')).toBeOnTheScreen();
    // Una zona fuera de la lista: «Otra zona» y se escribe.
    await press('input-zona-reporte');
    await press('input-zona-reporte-modal-item-otra');
    await press('btn-enviar-reporte');
    expect(screen.getByTestId('input-zona-reporte-otra-error')).toHaveTextContent(
      'Escribe la zona.',
    );
    expect(saludService.reportarIncidencia).not.toHaveBeenCalled();
    await type('input-zona-reporte-otra', ' Dedo del pie ');
    await press('reporte-tipo-lesion');
    await press('btn-enviar-reporte');
    await waitFor(() => expect(saludService.reportarIncidencia).toHaveBeenCalled());
    expect(vi.mocked(saludService.reportarIncidencia).mock.calls[0]).toEqual([
      'club-a',
      'u-1',
      {
        jugador_uid: 'p-ana',
        equipo_uid: 'eq-1',
        tipo: 'lesion',
        zona: 'Dedo del pie',
        gravedad: 'leve',
        descripcion: undefined,
      },
      'p-ana',
      HOY,
      // ID fijado al enviar: un reenvío desde la cola offline no lo duplica.
      'salud-nueva',
    ]);
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'salud.reportar.enviado',
    });
  });

  it('el familiar con varios tutelados elige el jugador', async () => {
    await renderComo('familiar', <ReportarSaludScreen {...screenProps('ReportarSalud', {})} />, {
      persona: 'p-fam',
      tutelados: ['p-ana', 'p-luis'],
    });
    await press('input-zona-reporte');
    await press('input-zona-reporte-modal-item-muneca_mano_izq');
    await press('btn-enviar-reporte');
    expect(screen.getByTestId('select-jugador-reporte-error')).toBeOnTheScreen();
    expect(saludService.reportarIncidencia).not.toHaveBeenCalled();
  });

  it('ficha del equipo con el estado de salud de cada jugador', async () => {
    bienDatos.registros = rodillaRepetida();
    await entrenador(<FichaEquipoScreen />);
    // Molestias repetidas en la misma zona (BL-25): solo a quien las tiene.
    expect(await screen.findByTestId('ficha-p-ana-molestias')).toHaveTextContent(
      /^⚠ Molestias repetidas: Rodilla derecha \(3\) en 14 días$/,
    );
    expect(screen.queryByTestId('ficha-p-luis-molestias')).toBeNull();
    expect(await screen.findByTestId('ficha-p-marta-salud')).toHaveTextContent(/Lesión/);
    expect(screen.getByTestId('ficha-p-ana-salud')).toHaveTextContent(/Molestia/);
    expect(screen.getByTestId('ficha-p-luis-salud')).toHaveTextContent(/Disponible/);
    await press('ficha-p-marta');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('SaludDetalle', { saludId: 's1' });
  });
});

describe('Sin conexión (§13)', () => {
  const sinConexion = (extra: Partial<ConnectivityContextValue> = {}) => ({
    online: false,
    ejecutar: vi.fn(async () => ({ estado: 'pendiente' as const })),
    ...extra,
  });

  it('el formulario de bienestar se guarda en la cola y en el detalle se ve pendiente', async () => {
    const conexion = sinConexion();
    const { contexts } = await renderComo(
      'jugador',
      <BienestarFormScreen {...formPre()} />,
      { persona: 'p-ana', equipos: ['eq-1'] },
      conexion,
    );
    await screen.findByTestId('bienestar-estado');
    for (const campo of ['calidad_sueno', 'estres', 'fatiga', 'dolor_muscular']) {
      await press(`escala-${campo}-5`);
    }
    await press('btn-enviar-bienestar');
    await waitFor(() => expect(conexion.ejecutar).toHaveBeenCalled());
    expect(vi.mocked(conexion.ejecutar).mock.calls[0]?.[0]).toMatchObject({
      tipo: 'bienestar',
      datos: { jugadorUid: 'p-ana', formulario: { fase: 'pre' } },
    });
    expect(bienestarService.guardarFormulario).not.toHaveBeenCalled();
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'info',
      messageKey: 'offline.guardadoSinConexion',
    });
  });

  it('un formulario en la cola: «Pendiente de sincronización» y sin «Rellenar»', async () => {
    await renderComo(
      'jugador',
      <EventoDetalleScreen
        {...screenProps('EventoDetalle', { tipo: 'entrenamiento', uid: 'e-1' })}
      />,
      { persona: 'p-ana', equipos: ['eq-1'] },
      sinConexion({
        pendienteDe: (clave: string) =>
          clave === 'bienestar:e-1_p-ana_pre' ? ({ tipo: 'bienestar' } as never) : null,
      }),
    );
    expect(await screen.findByTestId('form-pre-e-1-p-ana-pendiente')).toHaveTextContent(
      'Pendiente de sincronización',
    );
    expect(screen.queryByTestId('form-pre-e-1-p-ana-abrir')).toBeNull();
  });

  it('«Mi salud» muestra los reportes que aún no se han enviado', async () => {
    await renderComo(
      'jugador',
      <MiSaludScreen />,
      { persona: 'p-ana', equipos: ['eq-1'] },
      sinConexion({
        pendientes: [
          {
            tipo: 'reporte_salud',
            datos: {
              id: 's-cola',
              datos: { jugador_uid: 'p-ana', tipo: 'molestia', zona: 'hombro_der' },
            },
          },
          {
            tipo: 'reporte_salud',
            datos: { id: 's-otro', datos: { jugador_uid: 'p-luis', tipo: 'lesion' } },
          },
        ] as never[],
      }),
    );
    expect(await screen.findByTestId('reporte-pendiente-s-cola')).toHaveTextContent(
      /Molestia · Hombro derecho.*Pendiente de sincronización/,
    );
    expect(screen.queryByTestId('reporte-pendiente-s-otro')).toBeNull();
  });

  it('lo que no admite el modo offline avisa de que necesita conexión', async () => {
    await renderComo(
      'entrenador',
      <SaludFormScreen {...screenProps('SaludForm', {})} />,
      { persona: 'p-coach', equipos: ['eq-1'] },
      sinConexion(),
    );
    await press('select-jugador-salud');
    await press('select-jugador-salud-modal-item-p-luis');
    await press('input-zona');
    await press('input-zona-modal-item-isquiotibiales_der');
    await press('btn-guardar-incidencia');
    expect(await screen.findByTestId('form-error')).toHaveTextContent(
      'Sin conexión: esta acción necesita internet. Inténtalo cuando vuelvas a tener cobertura.',
    );
    expect(saludService.guardarIncidencia).not.toHaveBeenCalled();
  });
});

describe('Preferencia del ciclo en el perfil', () => {
  it('la jugadora la activa', async () => {
    const { contexts } = await jugadora(<CicloPerfilCard />);
    await fireEvent(await screen.findByTestId('switch-fase-menstrual'), 'valueChange', true);
    await waitFor(() =>
      expect(personasService.actualizarPreferenciaCiclo).toHaveBeenCalledWith(
        'club-a',
        'u-1',
        'p-ana',
        true,
      ),
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'bienestar.perfil.guardado',
    });
  });

  it('otros roles no la ven', async () => {
    await entrenador(<CicloPerfilCard />);
    expect(screen.queryByTestId('card-ciclo-perfil')).toBeNull();
  });
});
