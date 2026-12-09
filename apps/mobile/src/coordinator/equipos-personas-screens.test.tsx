import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockNavigation } from '../../test/mocks/libraries';
import {
  clubFixture,
  datos,
  renderCoordinador,
  resetDatos,
  screenProps,
} from '../../test/utils/coordinadorFixtures';
import { AppError } from '../domain/errors';
import * as equiposService from '../services/equipos.service';
import * as personasService from '../services/personas.service';
import * as solicitudesService from '../services/solicitudes.service';
import { AuditoriaScreen } from './auditoria/AuditoriaScreen';
import { AsignarJugadoresScreen, AsignarStaffScreen } from './equipos/AsignarScreens';
import { EquipoDetalleScreen, EquipoFormScreen, EquiposScreen } from './equipos/EquiposScreens';
import { PersonaFormScreen, PersonasScreen } from './personas/PersonasScreens';
import { SolicitudesScreen } from './solicitudes/SolicitudesScreen';

vi.mock(
  './useClubData',
  async () => (await import('../../test/utils/coordinadorDatos')).useClubDataMock,
);
vi.mock('../services/equipos.service', () => ({
  crearEquipo: vi.fn(async () => 'eq-new'),
  actualizarEquipo: vi.fn(async () => undefined),
  eliminarEquipo: vi.fn(async () => undefined),
  asignarJugadores: vi.fn(async (p: { estado: { actuales: string[]; originales: string[] } }) => ({
    jugadores_uids: p.estado.actuales,
    anadidos: p.estado.actuales.filter((u) => !p.estado.originales.includes(u)),
    quitados: p.estado.originales.filter((u) => !p.estado.actuales.includes(u)),
    excepcionesEdad: [],
    excepcionesGenero: [],
  })),
  asignarStaff: vi.fn(async () => undefined),
}));
vi.mock('../services/personas.service', () => ({
  datosParaAsignar: vi.fn(async () => ({
    'p-ana': { fecha_nacimiento: new Date(2012, 3, 1), genero: 'femenino' },
    'p-luis': { fecha_nacimiento: new Date(2013, 5, 1), genero: 'masculino' },
    'p-marta': { fecha_nacimiento: new Date(2010, 1, 1), genero: null },
  })),
  getDatosPrivados: vi.fn(async (_c: string, uid: string) =>
    uid === 'p-ana'
      ? {
          uid: 'datos',
          fecha_nacimiento: new Date(2012, 3, 1, 12),
          telefono: '600111222',
          consentimiento: { otorgado_por: 'p-fam', fecha: new Date(2025, 0, 1), version: 'v' },
        }
      : null,
  ),
  crearPersona: vi.fn(async () => 'p-new'),
  actualizarPersona: vi.fn(async () => undefined),
  bloquearPersona: vi.fn(async () => undefined),
  vincularFamiliar: vi.fn(async () => undefined),
  actualizarFotoPersona: vi.fn(async () => 'https://foto'),
}));
vi.mock('../services/solicitudes.service', () => ({
  aprobarSolicitud: vi.fn(async () => 'p-x'),
  rechazarSolicitud: vi.fn(async () => undefined),
}));
vi.mock('../services/dashboard.service', () => ({
  eventosEntre: vi.fn(async () => ({
    entrenamientos: [
      {
        uid: 'e-1',
        equipo_uid: 'eq-1',
        fecha_inicio: new Date(2030, 0, 7, 18),
        fecha_fin: new Date(2030, 0, 7, 19, 30),
        recurso_uids: [],
        estado: 'programado',
      },
      {
        uid: 'e-2',
        equipo_uid: 'eq-2',
        fecha_inicio: new Date(2030, 0, 7, 19),
        fecha_fin: new Date(2030, 0, 7, 20),
        recurso_uids: [],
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

describe('Equipos', () => {
  it('lista por categoría y cambia de temporada (cerrada = solo lectura)', async () => {
    await renderCoordinador(<EquiposScreen />);
    const lista = screen.getByTestId('list-equipos');
    expect(within(lista).getByText('Infantil A')).toBeOnTheScreen();
    await press('equipo-eq-1');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EquipoDetalle', { equipoUid: 'eq-1' });
    await press('temporada-picker-2024-25');
    expect(screen.getByTestId('equipo-eq-old')).toBeOnTheScreen();
    expect(screen.getByTestId('banner-solo-lectura')).toBeOnTheScreen();
    expect(screen.getByTestId('btn-nuevo-equipo').props.accessibilityState.disabled).toBe(true);
  });

  it('crea un equipo en la temporada seleccionada', async () => {
    await renderCoordinador(<EquipoFormScreen {...screenProps('EquipoForm')} />);
    await press('btn-guardar-equipo');
    expect(screen.getByTestId('input-equipo-nombre-error')).toBeOnTheScreen();
    await type('input-equipo-nombre', 'Infantil B');
    await press('select-equipo-categoria');
    await press('select-equipo-categoria-modal-item-cat-inf');
    await press('select-equipo-division');
    await press('select-equipo-division-modal-item-div-1');
    await type('input-equipo-max', '18');
    await press('btn-guardar-equipo');
    expect(equiposService.crearEquipo).toHaveBeenCalledWith(
      'club-a',
      '2025-26',
      {
        nombre: 'Infantil B',
        categoria_uid: 'cat-inf',
        division_uid: 'div-1',
        sistema_juego_uid: undefined,
        max_jugadores: 18,
        es_activo: true,
      },
      'u-1',
    );
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('edita (desactivar recalcula membresías en el servicio) y da de baja', async () => {
    await renderCoordinador(
      <EquipoFormScreen {...screenProps('EquipoForm', { equipoUid: 'eq-1' })} />,
    );
    expect(screen.getByTestId('input-equipo-nombre').props.value).toBe('Infantil A');
    await fireEvent(screen.getByTestId('switch-equipo-activo'), 'valueChange', false);
    await press('btn-guardar-equipo');
    expect(equiposService.actualizarEquipo).toHaveBeenCalledWith(
      expect.objectContaining({ clubId: 'club-a', actorUid: 'u-1', esTemporadaActiva: true }),
      expect.objectContaining({
        es_activo: false,
        division_uid: 'div-1',
        sistema_juego_uid: 's-1',
      }),
    );
    await press('btn-borrar-equipo');
    await press('modal-borrar-equipo-confirm');
    expect(equiposService.eliminarEquipo).toHaveBeenCalled();
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Equipos');
  });

  it('el máximo no puede quedar por debajo de la plantilla', async () => {
    datos.equipos = datos.equipos!.map((e) =>
      e.uid === 'eq-1' ? { ...e, jugadores_uids: ['a', 'b', 'c'] } : e,
    );
    await renderCoordinador(
      <EquipoFormScreen {...screenProps('EquipoForm', { equipoUid: 'eq-1' })} />,
    );
    await type('input-equipo-max', '2');
    await press('btn-guardar-equipo');
    expect(screen.getByTestId('input-equipo-max-error')).toBeOnTheScreen();
  });

  it('ficha del equipo con staff y plantilla', async () => {
    await renderCoordinador(
      <EquipoDetalleScreen {...screenProps('EquipoDetalle', { equipoUid: 'eq-1' })} />,
    );
    expect(screen.getByText('Eva Entrena')).toBeOnTheScreen();
    expect(screen.getByText('Ana López')).toBeOnTheScreen();
    expect(screen.getByText('Plantilla (1/3)')).toBeOnTheScreen();
    await press('btn-plantilla');
    await press('btn-staff');
    await press('btn-editar-equipo');
    expect(mockNavigation.navigate.mock.calls).toEqual([
      ['AsignarJugadores', { equipoUid: 'eq-1' }],
      ['AsignarStaff', { equipoUid: 'eq-1' }],
      ['EquipoForm', { equipoUid: 'eq-1' }],
    ]);
  });

  it('equipo inexistente', async () => {
    await renderCoordinador(
      <EquipoDetalleScreen {...screenProps('EquipoDetalle', { equipoUid: 'nada' })} />,
    );
    expect(screen.getByText('No se ha encontrado la información solicitada.')).toBeOnTheScreen();
  });
});

describe('CU-06 Asignar jugadores a equipo', () => {
  const abrir = async (overrides = {}) => {
    const r = await renderCoordinador(
      <AsignarJugadoresScreen {...screenProps('AsignarJugadores', { equipoUid: 'eq-1' })} />,
      overrides,
    );
    await waitFor(() => expect(screen.getByTestId('list-disponibles')).toBeOnTheScreen());
    return r;
  };

  it('dos listas: plantilla y disponibles agrupados por categoría (sin los de otros equipos)', async () => {
    await abrir();
    expect(screen.getByTestId('plantilla-p-ana')).toBeOnTheScreen();
    expect(screen.getByTestId('disponible-p-luis')).toBeOnTheScreen();
    expect(screen.getByTestId('disponible-p-marta')).toBeOnTheScreen();
    expect(screen.queryByTestId('disponible-p-otro')).toBeNull();
    expect(screen.queryByTestId('disponible-p-bloq')).toBeNull();
    expect(screen.getByText('Sin categoría')).toBeOnTheScreen();
    // Filtros: posición y equipo anterior.
    await press('filtro-posicion-DEL');
    expect(screen.queryByTestId('disponible-p-marta')).toBeNull();
    await press('filtro-posicion-DEL');
    await press('filtro-anterior-eq-old');
    expect(screen.getByTestId('disponible-p-luis')).toBeOnTheScreen();
    expect(screen.queryByTestId('disponible-p-marta')).toBeNull();
    await press('filtro-anterior-eq-old');
    await type('input-buscar-jugador', 'marta');
    expect(screen.queryByTestId('disponible-p-luis')).toBeNull();
  });

  it('flujo principal + edad fuera de rango con «Asignar de todos modos»', async () => {
    const { contexts } = await abrir();
    await press('btn-anadir-p-luis');
    expect(
      within(screen.getByTestId('plantilla-p-luis')).getByText('Pendiente de guardar'),
    ).toBeOnTheScreen();
    await press('btn-anadir-p-marta');
    expect(
      screen.getByText(/Marta Gil tiene 15 años deportivos y la categoría es de 12 a 13/),
    ).toBeOnTheScreen();
    await press('modal-aviso-edad-confirm');
    expect(
      within(screen.getByTestId('plantilla-p-marta')).getByText('Fuera de edad'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('cambios-pendientes')).toHaveTextContent(
      'Cambios pendientes: +2 / −0',
    );

    await press('btn-guardar-cambios');
    expect(screen.getByText('Vas a asignar 2 y quitar 0. ¿Confirmar?')).toBeOnTheScreen();
    await press('modal-guardar-asignacion-confirm');
    expect(equiposService.asignarJugadores).toHaveBeenCalledWith(
      expect.objectContaining({
        clubId: 'club-a',
        actorUid: 'u-1',
        esTemporadaActiva: true,
        estado: expect.objectContaining({
          actuales: ['p-ana', 'p-luis', 'p-marta'],
          excepcionesEdad: ['p-marta'],
        }),
        nombres: expect.objectContaining({ 'p-marta': 'Marta Gil' }),
      }),
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'coordinador.asignacion.guardada',
      params: { anadidos: 2, quitados: 0 },
    });
  });

  it('a un equipo femenino, un jugador avisa por el género y se puede asignar igualmente (BL-08)', async () => {
    datos.categorias = datos.categorias?.map((c) =>
      c.uid === 'cat-inf' ? { ...c, genero: 'femenino' } : c,
    );
    await abrir();
    await press('btn-anadir-p-luis');
    expect(screen.getByText('Otro género que la categoría')).toBeOnTheScreen();
    expect(
      screen.getByText('Luis Pérez es de género masculino y la categoría, de género femenino.'),
    ).toBeOnTheScreen();
    await press('modal-aviso-edad-confirm');
    expect(
      within(screen.getByTestId('plantilla-p-luis')).getByText('Otro género'),
    ).toBeOnTheScreen();
    // Fuera de edad y sin género en la ficha: solo el aviso de edad.
    await press('btn-anadir-p-marta');
    expect(screen.getByText('Edad fuera de la categoría')).toBeOnTheScreen();
    await press('modal-aviso-edad-confirm');
    await press('btn-guardar-cambios');
    await press('modal-guardar-asignacion-confirm');
    expect(equiposService.asignarJugadores).toHaveBeenCalledWith(
      expect.objectContaining({
        estado: expect.objectContaining({
          excepcionesEdad: ['p-marta'],
          excepcionesGenero: ['p-luis'],
        }),
      }),
    );
  });

  it('cancelar el aviso de edad no añade al jugador', async () => {
    await abrir();
    await press('btn-anadir-p-marta');
    await press('modal-aviso-edad-cancel');
    expect(screen.queryByTestId('plantilla-p-marta')).toBeNull();
  });

  it('límite de plantilla: obliga a quitar antes de añadir', async () => {
    await abrir({
      club: {
        club: {
          ...clubFixture,
          configuracion: { ...clubFixture.configuracion, max_jugadores_equipo: 2 },
        },
      },
    });
    await press('btn-anadir-p-luis');
    await press('btn-anadir-p-marta');
    expect(screen.getByText(/ha llegado al máximo de 2 jugadores/)).toBeOnTheScreen();
    await press('modal-error-alta-confirm');
    await press('btn-quitar-p-ana');
    expect(screen.getByTestId('quitado-p-ana')).toBeOnTheScreen();
    await press('btn-anadir-p-marta');
    await press('modal-aviso-edad-confirm');
    expect(screen.getByTestId('cambios-pendientes')).toHaveTextContent(
      'Cambios pendientes: +2 / −1',
    );
    // Deshacer la baja vuelve a superar el límite.
    await press('btn-deshacer-p-ana');
    expect(screen.getByTestId('modal-error-alta')).toBeOnTheScreen();
  });

  it('conflicto concurrente: «Conflicto detectado. Recarga los datos»', async () => {
    vi.mocked(equiposService.asignarJugadores).mockRejectedValueOnce(
      new AppError('conflict', 'errors.conflict'),
    );
    await abrir();
    await press('btn-anadir-p-luis');
    await press('btn-guardar-cambios');
    await press('modal-guardar-asignacion-confirm');
    expect(screen.getByTestId('asignacion-error')).toHaveTextContent(
      /Conflicto detectado. Recarga los datos/,
    );
    await press('btn-recargar');
    expect(screen.queryByTestId('asignacion-error')).toBeNull();
    expect(screen.queryByTestId('plantilla-p-luis')).toBeNull();
  });

  it('descartar cambios', async () => {
    await abrir();
    await press('btn-anadir-p-luis');
    await press('btn-descartar');
    expect(screen.queryByTestId('cambios-pendientes')).toBeNull();
  });
});

describe('Asignar staff', () => {
  it('añade entrenador y ayudante, avisa de solapamientos y guarda', async () => {
    const { contexts } = await renderCoordinador(
      <AsignarStaffScreen {...screenProps('AsignarStaff', { equipoUid: 'eq-1' })} />,
    );
    await press('btn-asignar-entrenador-p-coach2');
    await waitFor(() => expect(screen.getByTestId('staff-solapamientos')).toBeOnTheScreen());
    expect(screen.getByTestId('staff-solapamientos')).toHaveTextContent(/Íñigo Segundo · Alevín A/);
    await press('btn-principal-p-coach2');
    await press('btn-asignar-ayudante-p-asist');
    await press('btn-guardar-staff');
    await press('modal-guardar-staff-confirm');
    expect(equiposService.asignarStaff).toHaveBeenCalledWith(
      expect.objectContaining({
        original: {
          entrenador_principal_uid: 'p-coach',
          entrenadores_uids: ['p-coach'],
          ayudantes_uids: [],
        },
        actual: {
          entrenador_principal_uid: 'p-coach2',
          entrenadores_uids: ['p-coach', 'p-coach2'],
          ayudantes_uids: ['p-asist'],
        },
      }),
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'coordinador.staff.guardado',
    });
  });

  it('quitar al entrenador y descartar', async () => {
    await renderCoordinador(
      <AsignarStaffScreen {...screenProps('AsignarStaff', { equipoUid: 'eq-1' })} />,
    );
    await press('btn-quitar-entrenador-p-coach');
    expect(screen.getByTestId('btn-guardar-staff')).toBeOnTheScreen();
    await press('btn-descartar-staff');
    expect(screen.queryByTestId('btn-guardar-staff')).toBeNull();
  });
});

describe('Personas', () => {
  it('filtra por rol, estado y texto sin tildes', async () => {
    await renderCoordinador(<PersonasScreen />);
    await press('filtro-rol-entrenador');
    expect(screen.getByTestId('personas-total')).toHaveTextContent('2 de 10');
    await type('input-buscar-persona', 'inigo');
    expect(screen.getByTestId('persona-p-coach2')).toBeOnTheScreen();
    await press('filtro-rol-entrenador');
    await type('input-buscar-persona', '');
    await press('filtro-estado-bloqueado');
    expect(screen.getByTestId('persona-p-bloq')).toBeOnTheScreen();
    await press('persona-p-bloq');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('PersonaForm', { personaUid: 'p-bloq' });
  });

  it('alta de un jugador menor: exige fecha y consentimiento del tutor', async () => {
    await renderCoordinador(<PersonaFormScreen {...screenProps('PersonaForm')} />);
    await type('input-persona-nombre', 'Hugo');
    await type('input-persona-apellidos', 'Sanz');
    await press('btn-guardar-persona');
    expect(screen.getByTestId('input-persona-nacimiento-error')).toBeOnTheScreen();
    await press('input-persona-nacimiento');
    await fireEvent(
      screen.getByTestId('input-persona-nacimiento-picker'),
      'valueChange',
      {},
      new Date(2014, 4, 3),
    );
    await press('input-persona-nacimiento-done');
    await press('btn-guardar-persona');
    expect(screen.getByText('Un menor necesita el consentimiento de su tutor.')).toBeOnTheScreen();
    await press('check-consentimiento');
    await type('input-persona-dorsal', '9');
    // Género opcional (BL-08): con el rol de jugador.
    await press('persona-genero-femenino');
    await press('btn-guardar-persona');
    expect(personasService.crearPersona).toHaveBeenCalledWith({
      clubId: 'club-a',
      actorUid: 'u-1',
      basicos: expect.objectContaining({
        nombre: 'Hugo',
        apellidos: 'Sanz',
        roles: ['jugador'],
        numero_camiseta: 9,
      }),
      privado: expect.objectContaining({
        fecha_nacimiento: new Date(2014, 4, 3, 12),
        genero: 'femenino',
        consentimiento: expect.objectContaining({ otorgado_por: 'p-coord' }),
      }),
    });
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('el género solo se pregunta a los jugadores y se puede dejar sin indicar (BL-08)', async () => {
    await renderCoordinador(<PersonaFormScreen {...screenProps('PersonaForm')} />);
    expect(screen.getByTestId('persona-genero')).toBeOnTheScreen();
    await press('persona-genero-masculino');
    expect(screen.getByTestId('persona-genero-masculino')).toBeSelected();
    // Tocarlo otra vez lo deja sin indicar.
    await press('persona-genero-masculino');
    expect(screen.getByTestId('persona-genero-masculino')).not.toBeSelected();
    await press('check-rol-jugador');
    expect(screen.queryByTestId('persona-genero')).toBeNull();
  });

  it('editar: carga los datos privados, cambia roles y gestiona vínculos, foto y bloqueo', async () => {
    const { contexts } = await renderCoordinador(
      <PersonaFormScreen {...screenProps('PersonaForm', { personaUid: 'p-ana' })} />,
    );
    await waitFor(() =>
      expect(screen.getByTestId('input-persona-telefono').props.value).toBe('600111222'),
    );
    expect(screen.getByTestId('vinculo-p-fam')).toBeOnTheScreen();
    await press('check-rol-entrenador');
    await press('btn-guardar-persona');
    expect(personasService.actualizarPersona).toHaveBeenCalledWith(
      expect.objectContaining({
        privadoExiste: true,
        basicos: expect.objectContaining({ roles: ['entrenador', 'jugador'] }),
        privado: expect.objectContaining({
          consentimiento: expect.objectContaining({ otorgado_por: 'p-fam' }),
        }),
      }),
    );
    await press('btn-desvincular-p-fam');
    expect(personasService.vincularFamiliar).toHaveBeenCalledWith(
      expect.objectContaining({
        vincular: false,
        familiar: expect.objectContaining({ uid: 'p-fam' }),
      }),
    );
    await press('btn-vincular-familiares');
    await press('modal-vincular-item-p-fam');
    expect(personasService.vincularFamiliar).toHaveBeenCalledTimes(2);
    await press('btn-foto-galeria');
    await waitFor(() => expect(personasService.actualizarFotoPersona).toHaveBeenCalled());
    await press('btn-bloquear');
    await press('modal-bloqueo-confirm');
    expect(personasService.bloquearPersona).toHaveBeenCalledWith(
      expect.objectContaining({
        bloqueado: true,
        persona: expect.objectContaining({ uid: 'p-ana' }),
      }),
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'coordinador.personas.bloqueada',
    });
  });

  it('un familiar vincula a un jugador a su cargo', async () => {
    await renderCoordinador(
      <PersonaFormScreen {...screenProps('PersonaForm', { personaUid: 'p-fam' })} />,
    );
    await press('btn-vincular-tutelados');
    await press('modal-vincular-item-p-luis');
    expect(personasService.vincularFamiliar).toHaveBeenCalledWith(
      expect.objectContaining({
        vincular: true,
        familiar: expect.objectContaining({ uid: 'p-fam' }),
        jugador: expect.objectContaining({ uid: 'p-luis' }),
      }),
    );
  });
});

describe('Solicitudes de acceso', () => {
  it('propone la persona por email y aprueba vinculándola', async () => {
    const { contexts } = await renderCoordinador(<SolicitudesScreen />);
    expect(
      within(screen.getByTestId('solicitud-u-marta')).getByText('Coincide con una persona'),
    ).toBeOnTheScreen();
    await press('btn-aprobar-u-marta');
    await press('btn-confirmar-aprobar');
    expect(solicitudesService.aprobarSolicitud).toHaveBeenCalledWith(
      expect.objectContaining({
        clubId: 'club-a',
        solicitud: expect.objectContaining({ uid: 'u-marta' }),
        aprobacion: { tipo: 'existente', persona: expect.objectContaining({ uid: 'p-marta' }) },
      }),
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'coordinador.solicitudes.aprobada',
      params: { email: 'marta@club.es' },
    });
  });

  it('aprueba creando una persona nueva con sus roles (y valida)', async () => {
    await renderCoordinador(<SolicitudesScreen />);
    await press('btn-aprobar-u-nuevo');
    expect(screen.getByTestId('input-aprobar-nombre').props.value).toBe('Nuevo');
    await type('input-aprobar-apellidos', '');
    await press('btn-confirmar-aprobar');
    expect(screen.getByTestId('aprobar-validacion')).toBeOnTheScreen();
    await type('input-aprobar-apellidos', 'Socio Pérez');
    await press('check-aprobar-familiar');
    await press('btn-confirmar-aprobar');
    expect(solicitudesService.aprobarSolicitud).toHaveBeenCalledWith(
      expect.objectContaining({
        aprobacion: {
          tipo: 'nueva',
          nombre: 'Nuevo',
          apellidos: 'Socio Pérez',
          roles: ['jugador', 'familiar'],
        },
      }),
    );
  });

  it('existente sin persona elegida no se puede aprobar', async () => {
    await renderCoordinador(<SolicitudesScreen />);
    await press('btn-aprobar-u-nuevo');
    await press('aprobar-modo-existente');
    await press('btn-confirmar-aprobar');
    expect(screen.getByText('Elige la persona a la que asociar la cuenta.')).toBeOnTheScreen();
    await press('select-persona-existente');
    await press('select-persona-existente-modal-item-p-luis');
    await press('btn-confirmar-aprobar');
    expect(solicitudesService.aprobarSolicitud).toHaveBeenCalled();
  });

  it('rechazar con confirmación', async () => {
    await renderCoordinador(<SolicitudesScreen />);
    await press('btn-rechazar-u-nuevo');
    await press('modal-rechazar-confirm');
    expect(solicitudesService.rechazarSolicitud).toHaveBeenCalledWith({
      clubId: 'club-a',
      actorUid: 'u-1',
      solicitud: expect.objectContaining({ uid: 'u-nuevo' }),
    });
  });

  it('sin solicitudes', async () => {
    datos.solicitudes = [];
    await renderCoordinador(<SolicitudesScreen />);
    expect(screen.getByText('No hay solicitudes pendientes.')).toBeOnTheScreen();
  });
});

describe('Auditoría', () => {
  it('lista quién, qué y cuándo, con filtros por acción, periodo y texto', async () => {
    await renderCoordinador(<AuditoriaScreen />);
    expect(within(screen.getByTestId('auditoria-a-1')).getByText(/Carmen Coord/)).toBeOnTheScreen();
    expect(within(screen.getByTestId('auditoria-a-2')).getByText(/u-borrad/)).toBeOnTheScreen();
    await press('filtro-accion-cambio_roles');
    expect(screen.queryByTestId('auditoria-a-1')).toBeNull();
    await press('filtro-accion-cambio_roles');
    await press('filtro-periodo-7d');
    expect(screen.queryByTestId('auditoria-a-2')).toBeNull();
    await press('filtro-periodo-7d');
    await type('input-buscar-auditoria', 'ana');
    expect(screen.getByTestId('auditoria-a-1')).toBeOnTheScreen();
    expect(screen.queryByTestId('auditoria-a-2')).toBeNull();
  });
});
