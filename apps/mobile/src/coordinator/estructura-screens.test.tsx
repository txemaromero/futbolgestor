import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clubFixture,
  datos,
  renderCoordinador,
  resetDatos,
  screenProps,
} from '../../test/utils/coordinadorFixtures';
import { imagePicker, mockNavigation } from '../../test/mocks/libraries';
import { AppError } from '../domain/errors';
import * as clubAdmin from '../services/club-admin.service';
import * as dashboard from '../services/dashboard.service';
import * as estructura from '../services/estructura.service';
import { GestionScreen } from '../shared/gestion/GestionScreen';
import { ClubScreen } from './club/ClubScreen';
import CoordinatorPanel from './CoordinatorPanel';
import {
  CategoriaFormScreen,
  CategoriasScreen,
  DivisionesScreen,
  DivisionFormScreen,
  RecursoFormScreen,
  RecursosScreen,
} from './estructura/EstructuraScreens';
import { DisponibilidadScreen } from './recursos/DisponibilidadScreen';
import { SistemaEditorScreen, SistemasScreen } from './sistemas/SistemasScreens';
import {
  CopiarEstructuraScreen,
  TemporadaFormScreen,
  TemporadasScreen,
} from './temporadas/TemporadasScreens';

vi.mock(
  './useClubData',
  async () => (await import('../../test/utils/coordinadorDatos')).useClubDataMock,
);
vi.mock('../services/estructura.service', () => ({
  crearTemporada: vi.fn(async () => '2026-27'),
  actualizarTemporada: vi.fn(async () => undefined),
  cerrarTemporada: vi.fn(async () => undefined),
  activarTemporada: vi.fn(async () => undefined),
  copiarEstructura: vi.fn(async () => ({ divisiones: 1, equipos: 2, omitidos: 0 })),
  guardarCategoria: vi.fn(async () => 'cat-x'),
  eliminarCategoria: vi.fn(async () => undefined),
  guardarDivision: vi.fn(async () => 'div-x'),
  eliminarDivision: vi.fn(async () => undefined),
  guardarSistema: vi.fn(async () => 's-x'),
  eliminarSistema: vi.fn(async () => undefined),
  sembrarSistemasPredefinidos: vi.fn(async () => 8),
  guardarRecurso: vi.fn(async () => 'r-x'),
  eliminarRecurso: vi.fn(async () => undefined),
}));
vi.mock('../services/club-admin.service', () => ({
  actualizarClub: vi.fn(async () => undefined),
  actualizarEscudo: vi.fn(async () => 'https://logo'),
  regenerarCodigo: vi.fn(async () => 'ZXCV2345'),
}));
vi.mock('../services/dashboard.service', () => ({
  cargarDatosDashboard: vi.fn(async () => ({
    equipos: [{ es_activo: true, eliminado_en: null }],
    divisiones: [{ es_activa: true, eliminado_en: null }],
    personas: [{ roles: ['jugador'], estado: 'activo', bloqueado: false, eliminado_en: null }],
    asistencias: [
      { estado: 'presente' },
      { estado: 'ausente' },
      { estado: 'presente' },
      { estado: 'presente' },
    ],
    salud: [],
    solicitudes: [{ estado: 'pendiente' }, { estado: 'pendiente' }],
  })),
  eventosEntre: vi.fn(async () => ({
    entrenamientos: [
      {
        uid: 'e-1',
        equipo_uid: 'eq-1',
        fecha_inicio: new Date(2025, 8, 1, 18),
        fecha_fin: new Date(2025, 8, 1, 19, 30),
        recurso_uids: ['r-1'],
        titulo: 'Táctica',
        estado: 'programado',
      },
      {
        uid: 'e-2',
        equipo_uid: 'eq-2',
        fecha_inicio: new Date(2025, 8, 1, 19),
        fecha_fin: new Date(2025, 8, 1, 20),
        recurso_uids: ['r-1'],
        estado: 'programado',
      },
    ],
    partidos: [],
  })),
}));

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const type = (id: string, value: string) => fireEvent.changeText(screen.getByTestId(id), value);

beforeEach(() => {
  resetDatos();
  vi.clearAllMocks();
});

describe('Dashboard del coordinador (§8.2)', () => {
  it('muestra KPIs, accesos rápidos e identidad del club', async () => {
    await renderCoordinador(<CoordinatorPanel />);
    await waitFor(() => expect(screen.getByTestId('kpi-equipos-value')).toHaveTextContent('1'));
    expect(screen.getByTestId('kpi-asistencia-value')).toHaveTextContent('75 %');
    expect(screen.getByTestId('kpi-solicitudes-value')).toHaveTextContent('2');
    expect(screen.getByTestId('escudo-club')).toBeOnTheScreen();
    expect(screen.getByTestId('kit-secundaria')).toBeOnTheScreen();
    expect(dashboard.cargarDatosDashboard).toHaveBeenCalledWith(
      'club-a',
      '2025-26',
      expect.any(Date),
    );

    await press('btn-acceso-equipos');
    await press('btn-acceso-calendario');
    await press('kpi-solicitudes');
    expect(mockNavigation.navigate.mock.calls).toEqual([
      ['gestion', { screen: 'Equipos' }],
      ['calendario'],
      ['gestion', { screen: 'Solicitudes' }],
    ]);
  });

  it('un fallo de carga se muestra', async () => {
    vi.mocked(dashboard.cargarDatosDashboard).mockRejectedValueOnce(
      new AppError('network', 'errors.network'),
    );
    await renderCoordinador(<CoordinatorPanel />, {
      club: { club: { ...clubFixture, temporada_activa_uid: undefined } },
    });
    await waitFor(() => expect(screen.getByTestId('dashboard-error')).toBeOnTheScreen());
    expect(screen.getByText(/No hay temporada activa/)).toBeOnTheScreen();
  });
});

describe('Gestión del coordinador', () => {
  it('abre cada sección implementada', async () => {
    await renderCoordinador(<GestionScreen />);
    await press('gestion-equipos');
    await press('gestion-auditoria');
    await press('gestion-estadisticasClub');
    expect(mockNavigation.navigate.mock.calls).toEqual([
      ['Equipos'],
      ['Auditoria'],
      ['EstadisticasClub'],
    ]);
  });
});

describe('Club e identidad', () => {
  it('valida y guarda datos, configuración y equipaciones', async () => {
    const { contexts } = await renderCoordinador(<ClubScreen />);
    expect(screen.getByTestId('codigo-invitacion')).toHaveTextContent('ABCD2345');
    await type('input-club-nombre', '');
    await type('input-club-max-jugadores-equipo', '0');
    await press('btn-guardar-club');
    expect(screen.getByTestId('input-club-nombre-error')).toBeOnTheScreen();
    expect(clubAdmin.actualizarClub).not.toHaveBeenCalled();

    await type('input-club-nombre', 'Club Demo Norte');
    await type('input-club-max-jugadores-equipo', '22');
    await press('color-principal-camiseta-DC2626');
    await type('color-secundaria-medias-hex', '#facc15');
    await press('btn-guardar-club');
    expect(clubAdmin.actualizarClub).toHaveBeenCalledWith({
      club: clubFixture,
      cambios: expect.objectContaining({
        nombre: 'Club Demo Norte',
        configuracion: expect.objectContaining({ max_jugadores_equipo: 22 }),
        equipaciones: expect.objectContaining({
          principal: expect.objectContaining({ camiseta: '#DC2626' }),
          secundaria: expect.objectContaining({ medias: '#FACC15' }),
        }),
      }),
      actorUid: 'u-1',
    });
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'coordinador.guardado',
    });
  });

  it('zona horaria de los avisos: peninsular por defecto y Canarias (BL-20)', async () => {
    await renderCoordinador(<ClubScreen />);
    expect(screen.getByTestId('club-zona-horaria-Europe/Madrid')).toBeSelected();
    expect(
      screen.getByText(
        'La de las fechas de los avisos push. En la app, cada uno ve la hora de su móvil.',
      ),
    ).toBeOnTheScreen();
    await press('club-zona-horaria-Atlantic/Canary');
    expect(screen.getByTestId('club-zona-horaria-Atlantic/Canary')).toBeSelected();
    await press('btn-guardar-club');
    expect(clubAdmin.actualizarClub).toHaveBeenCalledWith(
      expect.objectContaining({
        cambios: expect.objectContaining({
          configuracion: expect.objectContaining({ zona_horaria: 'Atlantic/Canary' }),
        }),
      }),
    );
  });

  it('un color inválido impide guardar', async () => {
    await renderCoordinador(<ClubScreen />);
    await type('color-principal-pantalon-hex', 'azul');
    await press('btn-guardar-club');
    expect(screen.getByTestId('club-error-colores')).toBeOnTheScreen();
  });

  it('regenera el código con confirmación y sube el escudo', async () => {
    const { contexts } = await renderCoordinador(<ClubScreen />);
    await press('btn-regenerar-codigo');
    await press('modal-regenerar-confirm');
    expect(clubAdmin.regenerarCodigo).toHaveBeenCalledWith({ club: clubFixture, actorUid: 'u-1' });
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'coordinador.club.codigoRegenerado',
      params: { codigo: 'ZXCV2345' },
    });
    await press('btn-cambiar-escudo');
    await waitFor(() =>
      expect(clubAdmin.actualizarEscudo).toHaveBeenCalledWith({
        clubId: 'club-a',
        localUri: 'file:///galeria.jpg',
        actorUid: 'u-1',
      }),
    );
    imagePicker.requestMediaLibraryPermissionsAsync.mockResolvedValueOnce({ granted: false });
    await press('btn-cambiar-escudo');
    await waitFor(() =>
      expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
        kind: 'warning',
        messageKey: 'coordinador.fotoDenegada',
      }),
    );
  });
});

describe('Temporadas', () => {
  it('lista, activa (con confirmación) y cierra', async () => {
    const { contexts } = await renderCoordinador(<TemporadasScreen />);
    expect(screen.getByTestId('temporada-2025-26')).toBeOnTheScreen();
    // Activa: no ofrece activarla. Cerrada: ni activar ni cerrar.
    expect(screen.queryByTestId('btn-activar-2025-26')).toBeNull();
    expect(screen.queryByTestId('btn-cerrar-2024-25')).toBeNull();
    await press('btn-cerrar-2025-26');
    await press('modal-temporada-confirm');
    expect(estructura.cerrarTemporada).toHaveBeenCalledWith('club-a', '2025-26', 'u-1');
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'coordinador.temporadas.cerrada',
      params: { nombre: '2025/26' },
    });
    await press('btn-nueva-temporada');
    await press('btn-copiar-estructura');
    await press('temporada-2024-25');
    expect(mockNavigation.navigate.mock.calls).toEqual([
      ['TemporadaForm', {}],
      ['CopiarEstructura'],
      ['TemporadaForm', { temporadaUid: '2024-25' }],
    ]);
  });

  it('activar una temporada nueva', async () => {
    datos.temporadas = [
      ...(datos.temporadas ?? []),
      {
        ...datos.temporadas![1]!,
        uid: '2026-27',
        nombre: '2026/27',
        slug: '2026-27',
        es_activa: false,
        fecha_inicio: new Date(2026, 6, 1),
      },
    ];
    await renderCoordinador(<TemporadasScreen />);
    await press('btn-activar-2026-27');
    await press('modal-temporada-confirm');
    expect(estructura.activarTemporada).toHaveBeenCalledWith('club-a', '2026-27', 'u-1');
  });

  it('crear: propone la siguiente temporada y valida el formato', async () => {
    await renderCoordinador(<TemporadaFormScreen {...screenProps('TemporadaForm', {})} />);
    expect(screen.getByTestId('input-temporada-nombre').props.value).toBe('2026/27');
    await type('input-temporada-nombre', '2026-27');
    await press('btn-guardar-temporada');
    expect(screen.getByTestId('input-temporada-nombre-error')).toHaveTextContent(/AAAA\/AA/);
    await type('input-temporada-nombre', '2026/27');
    await press('input-temporada-fin');
    await fireEvent(
      screen.getByTestId('input-temporada-fin-picker'),
      'valueChange',
      {},
      new Date(2027, 5, 15),
    );
    await press('input-temporada-fin-done');
    await press('btn-guardar-temporada');
    expect(estructura.crearTemporada).toHaveBeenCalledWith(
      'club-a',
      {
        nombre: '2026/27',
        fecha_inicio: new Date(2026, 6, 1),
        fecha_fin: new Date(2027, 5, 15, 12),
      },
      'u-1',
    );
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('editar una cerrada es solo lectura', async () => {
    await renderCoordinador(
      <TemporadaFormScreen {...screenProps('TemporadaForm', { temporadaUid: '2024-25' })} />,
    );
    expect(screen.getByText('Temporada cerrada: solo lectura.')).toBeOnTheScreen();
    expect(screen.queryByTestId('btn-guardar-temporada')).toBeNull();
  });

  it('copiar estructura de la anterior a la nueva', async () => {
    datos.temporadas = [
      ...(datos.temporadas ?? []),
      {
        ...datos.temporadas![1]!,
        uid: '2026-27',
        nombre: '2026/27',
        slug: '2026-27',
        es_activa: false,
        fecha_inicio: new Date(2026, 6, 1),
      },
    ];
    const { contexts } = await renderCoordinador(<CopiarEstructuraScreen />);
    // Propuesta: de 2025/26 (anterior a la más nueva abierta) a 2026/27.
    await fireEvent(screen.getByTestId('switch-copia-staff'), 'valueChange', false);
    await press('copia-destino-2025-26');
    expect(screen.getByTestId('copia-problema')).toBeOnTheScreen();
    await press('copia-destino-2026-27');
    await press('btn-copiar');
    expect(estructura.copiarEstructura).toHaveBeenCalledWith(
      expect.objectContaining({
        clubId: 'club-a',
        origen: expect.objectContaining({ uid: '2025-26' }),
        destino: expect.objectContaining({ uid: '2026-27' }),
        esDestinoActiva: false,
        actorUid: 'u-1',
      }),
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'coordinador.copia.hecha',
      params: { equipos: 2, divisiones: 1 },
    });
  });
});

describe('Categorías', () => {
  it('busca sin tildes y muestra los años de nacimiento', async () => {
    await renderCoordinador(<CategoriasScreen />);
    expect(screen.getByText(/nacidos 2012–2013/)).toBeOnTheScreen();
    await type('input-buscar-categoria', 'alevin');
    expect(screen.queryByTestId('categoria-cat-inf')).toBeNull();
    await press('categoria-cat-ale');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('CategoriaForm', {
      categoriaUid: 'cat-ale',
    });
  });

  it('crea con validación del rango de edades', async () => {
    await renderCoordinador(<CategoriaFormScreen {...screenProps('CategoriaForm')} />);
    await type('input-categoria-nombre', 'Cadete');
    await type('input-categoria-edad-min', '15');
    await type('input-categoria-edad-max', '14');
    await press('btn-guardar-categoria');
    expect(screen.getByTestId('input-categoria-edad-max-error')).toBeOnTheScreen();
    await type('input-categoria-edad-max', '15');
    await type('input-categoria-edad-min', '14');
    await press('categoria-genero-femenino');
    await press('categoria-modalidad-F11');
    await press('btn-guardar-categoria');
    expect(estructura.guardarCategoria).toHaveBeenCalledWith(
      'club-a',
      null,
      {
        nombre: 'Cadete',
        edad_min: 14,
        edad_max: 15,
        genero: 'femenino',
        modalidad: 'F11',
        orden: 3,
      },
      'u-1',
    );
  });

  it('borrar una en uso muestra el error', async () => {
    vi.mocked(estructura.eliminarCategoria).mockRejectedValueOnce(
      new AppError('conflict', 'coordinador.categorias.errors.enUso'),
    );
    await renderCoordinador(
      <CategoriaFormScreen {...screenProps('CategoriaForm', { categoriaUid: 'cat-inf' })} />,
    );
    expect(screen.getByTestId('input-categoria-nombre').props.value).toBe('Infantil');
    await press('btn-borrar-categoria');
    await press('modal-borrar-categoria-confirm');
    expect(screen.getByTestId('form-error')).toHaveTextContent(/Hay equipos en esta categoría/);
  });
});

describe('Divisiones', () => {
  it('lista por categoría de la temporada y crea una división', async () => {
    await renderCoordinador(<DivisionesScreen />);
    expect(screen.getByTestId('division-div-1')).toBeOnTheScreen();
    await press('btn-nueva-division');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('DivisionForm', {});
  });

  it('formulario con selector de categoría', async () => {
    await renderCoordinador(<DivisionFormScreen {...screenProps('DivisionForm')} />);
    await type('input-division-nombre', 'Primera');
    await press('btn-guardar-division');
    expect(screen.getByTestId('select-division-categoria-error')).toBeOnTheScreen();
    await press('select-division-categoria');
    await press('select-division-categoria-modal-item-cat-ale');
    await type('input-division-nivel', '2');
    await press('btn-guardar-division');
    expect(estructura.guardarDivision).toHaveBeenCalledWith(
      'club-a',
      null,
      {
        temporada_uid: '2025-26',
        categoria_uid: 'cat-ale',
        nombre: 'Primera',
        nivel: 2,
        es_activa: true,
      },
      'u-1',
    );
  });

  it('editar y borrar', async () => {
    await renderCoordinador(
      <DivisionFormScreen {...screenProps('DivisionForm', { divisionUid: 'div-1' })} />,
    );
    await press('btn-borrar-division');
    await press('modal-borrar-division-confirm');
    expect(estructura.eliminarDivision).toHaveBeenCalledWith('club-a', 'div-1', 'u-1');
  });
});

describe('Recursos y disponibilidad (RF-008)', () => {
  it('lista y edita recursos', async () => {
    await renderCoordinador(<RecursosScreen />);
    expect(screen.getByText('Campo · Polideportivo')).toBeOnTheScreen();
    await press('btn-disponibilidad');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Disponibilidad');
  });

  it('crea un recurso', async () => {
    await renderCoordinador(<RecursoFormScreen {...screenProps('RecursoForm')} />);
    await press('btn-guardar-recurso');
    expect(screen.getByTestId('input-recurso-nombre-error')).toBeOnTheScreen();
    await press('recurso-tipo-arbitro');
    await type('input-recurso-nombre', 'Árbitro federado');
    await press('btn-guardar-recurso');
    expect(estructura.guardarRecurso).toHaveBeenCalledWith(
      'club-a',
      null,
      {
        tipo: 'arbitro',
        nombre: 'Árbitro federado',
        ubicacion: undefined,
        notas: undefined,
        es_activo: true,
      },
      'u-1',
    );
  });

  it('borra un recurso', async () => {
    await renderCoordinador(
      <RecursoFormScreen {...screenProps('RecursoForm', { recursoUid: 'r-1' })} />,
    );
    expect(screen.getByTestId('input-recurso-ubicacion').props.value).toBe('Polideportivo');
    await press('btn-borrar-recurso');
    await press('modal-borrar-recurso-confirm');
    expect(estructura.eliminarRecurso).toHaveBeenCalledWith('club-a', 'r-1', 'u-1');
  });

  it('ocupación semanal y dobles reservas', async () => {
    await renderCoordinador(<DisponibilidadScreen />);
    await waitFor(() => expect(screen.getByTestId('disponibilidad-conflictos')).toBeOnTheScreen());
    await press('btn-semana-siguiente');
    await press('btn-semana-anterior');
    expect(dashboard.eventosEntre).toHaveBeenCalledWith(
      'club-a',
      '2025-26',
      expect.any(Date),
      expect.any(Date),
    );
  });
});

describe('Sistemas de juego (RF-015)', () => {
  it('lista por modalidad y siembra los predefinidos', async () => {
    const { contexts } = await renderCoordinador(<SistemasScreen />);
    expect(screen.getByTestId('sistema-s-1')).toBeOnTheScreen();
    await press('btn-sembrar-sistemas');
    expect(estructura.sembrarSistemasPredefinidos).toHaveBeenCalledWith('club-a', 'u-1');
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'coordinador.sistemas.sembrados',
      params: { count: 8 },
    });
  });

  it('editor visual: elegir puesto, moverlo y guardar', async () => {
    await renderCoordinador(<SistemaEditorScreen {...screenProps('SistemaEditor')} />);
    await press('sistema-modalidad-F7');
    expect(screen.getByTestId('campo-sistema-marker-6')).toBeOnTheScreen();
    expect(screen.queryByTestId('campo-sistema-marker-7')).toBeNull();
    await press('campo-sistema-marker-6');
    expect(screen.getByTestId('card-puesto')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('campo-sistema'), {
      nativeEvent: { locationX: 150, locationY: 87 },
    });
    await press('btn-mover-arriba');
    await press('btn-mover-izquierda');
    await press('select-puesto');
    await press('select-puesto-modal-item-segundo_delantero');
    await type('input-sistema-nombre', '1-3-2-2');
    await press('btn-guardar-sistema');
    expect(screen.getByTestId('input-sistema-nombre-error')).toBeOnTheScreen();
    await type('input-sistema-nombre', '1-3-2-1');
    await press('btn-guardar-sistema');
    const [, , datosGuardados] = vi.mocked(estructura.guardarSistema).mock.calls[0]!;
    expect(datosGuardados).toMatchObject({
      nombre: '1-3-2-1',
      modalidad: 'F7',
      num_jugadores: 7,
      predefinido: false,
    });
    expect(datosGuardados.posiciones[6]).toEqual({
      posicion: 'segundo_delantero',
      x: 0.45,
      y: 0.15,
    });
  });

  it('borrar un sistema', async () => {
    await renderCoordinador(
      <SistemaEditorScreen {...screenProps('SistemaEditor', { sistemaUid: 's-1' })} />,
    );
    await press('btn-borrar-sistema');
    await press('modal-borrar-sistema-confirm');
    expect(estructura.eliminarSistema).toHaveBeenCalledWith('club-a', 's-1', 'u-1');
  });
});
