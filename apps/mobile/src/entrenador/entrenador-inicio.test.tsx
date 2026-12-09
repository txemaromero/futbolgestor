import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { asyncStorage, memoryStorage, mockNavigation } from '../../test/mocks/libraries';
import { datos, resetDatos } from '../../test/utils/coordinadorFixtures';
import { HOY, resetEventos } from '../../test/utils/eventosDatos';
import { makeMiembro, renderWithProviders } from '../../test/utils/renderWithProviders';
import type { Rol } from '../models';
import { InicioEventos, TuteladosEventos } from '../shared/calendario/InicioEventos';
import { EquipoActivoProvider } from './EquipoActivo';
import { EntrenamientosScreen, EquipoActivoScreen, PartidosScreen } from './EventosEquipoScreens';

vi.mock(
  '../coordinator/useClubData',
  async () => (await import('../../test/utils/coordinadorDatos')).useClubDataMock,
);
vi.mock(
  '../services/eventos.service',
  async () => (await import('../../test/utils/eventosDatos')).eventosServiceMock,
);

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const temporadaActiva = () => datos.temporadas?.find((t) => t.es_activa) ?? null;

function renderComo(rol: Rol, visibleTeams: string[], ui: ReactElement, miembro = {}) {
  return renderWithProviders(<EquipoActivoProvider>{ui}</EquipoActivoProvider>, {
    club: { temporada: temporadaActiva(), miembro: makeMiembro({ roles: [rol], ...miembro }) },
    role: { roles: [rol], activeRole: rol, visibleTeams },
  });
}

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

describe('Gestión del entrenador (§8.9)', () => {
  it('equipo activo: por defecto el primero; al elegir otro cambian las listas', async () => {
    const { contexts } = await renderComo(
      'entrenador',
      ['eq-1', 'eq-2'],
      <>
        <EquipoActivoScreen />
        <EntrenamientosScreen />
      </>,
    );
    expect(screen.getByTestId('equipo-activo-actual')).toHaveTextContent(/Infantil A/);
    expect(await screen.findByTestId('evento-e-1')).toBeOnTheScreen();
    await press('lista-equipo-activo-eq-2');
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'eventos.equipoActivo.elegido',
      params: { equipo: 'Alevín A' },
    });
    expect(screen.getByTestId('equipo-activo-actual')).toHaveTextContent(/Alevín A/);
    expect(await screen.findByTestId('evento-e-2')).toBeOnTheScreen();
    expect(screen.queryByTestId('evento-e-1')).toBeNull();
  });

  describe('el equipo activo se recuerda en el dispositivo (BL-12)', () => {
    const CLAVE = 'futbolgestor:ajustes:equipo-activo:u-1:club-a';
    const renderSelector = () => renderComo('entrenador', ['eq-1', 'eq-2'], <EquipoActivoScreen />);
    /** Espera a que el proveedor lea el ajuste y aplique lo leído. */
    const ajusteLeido = async () => {
      await waitFor(() => expect(asyncStorage.default.getItem).toHaveBeenCalledWith(CLAVE));
      await act(async () => undefined);
    };

    it('al elegirlo se guarda para el usuario y el club', async () => {
      await renderSelector();
      await ajusteLeido();
      await press('lista-equipo-activo-eq-2');
      expect(memoryStorage.get(CLAVE)).toBe('eq-2');
    });

    it('al volver a entrar es el que eligió', async () => {
      memoryStorage.set(CLAVE, 'eq-2');
      await renderSelector();
      await waitFor(() => expect(screen.getByTestId('lista-equipo-activo-eq-2')).toBeChecked());
      expect(screen.getByTestId('lista-equipo-activo-eq-1')).not.toBeChecked();
    });

    it('si ya no es uno de sus equipos (otra temporada), vuelve al primero', async () => {
      memoryStorage.set(CLAVE, 'eq-temporada-pasada');
      await renderSelector();
      await ajusteLeido();
      expect(screen.getByTestId('lista-equipo-activo-eq-1')).toBeChecked();
    });

    it('lo guardado en otro club o por otro usuario no cuenta', async () => {
      memoryStorage.set('futbolgestor:ajustes:equipo-activo:u-1:club-b', 'eq-2');
      memoryStorage.set('futbolgestor:ajustes:equipo-activo:u-2:club-a', 'eq-2');
      await renderSelector();
      await ajusteLeido();
      expect(screen.getByTestId('lista-equipo-activo-eq-1')).toBeChecked();
    });

    it('lo elegido antes de leer el ajuste no se pisa con lo guardado', async () => {
      memoryStorage.set(CLAVE, 'eq-1');
      const original = asyncStorage.default.getItem.getMockImplementation();
      let leer: () => void = () => undefined;
      // La lectura devuelve lo que había al pedirla (`eq-1`), pero llega después de elegir.
      asyncStorage.default.getItem.mockImplementation(async (key: string) => {
        const valor = memoryStorage.get(key) ?? null;
        if (key !== CLAVE) return valor;
        return new Promise<string | null>((resolve) => {
          leer = () => resolve(valor);
        });
      });
      try {
        await renderSelector();
        await press('lista-equipo-activo-eq-2');
        await act(async () => leer());
        expect(screen.getByTestId('lista-equipo-activo-eq-2')).toBeChecked();
        expect(memoryStorage.get(CLAVE)).toBe('eq-2');
      } finally {
        if (original) asyncStorage.default.getItem.mockImplementation(original);
      }
    });

    it('con otro rol no lee ni guarda nada', async () => {
      await renderComo('jugador', ['eq-1'], <EquipoActivoScreen />);
      await act(async () => undefined);
      expect(asyncStorage.default.getItem).not.toHaveBeenCalledWith(
        expect.stringContaining('equipo-activo'),
      );
    });
  });

  it('entrenamientos: «Ocultar pasados» activo por defecto; alta con el equipo activo', async () => {
    await renderComo('entrenador', ['eq-1'], <EntrenamientosScreen />);
    const lista = await screen.findByTestId('lista-eventos-equipo');
    expect(within(lista).queryByTestId('evento-e-pasado')).toBeNull();
    expect(screen.getByTestId('evento-e-cancel')).toBeOnTheScreen();
    await fireEvent(screen.getByTestId('switch-ocultar-pasados'), 'valueChange', false);
    expect(screen.getByTestId('evento-e-pasado')).toBeOnTheScreen();
    await press('btn-nuevo-evento');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EntrenamientoForm', {
      equipoUid: 'eq-1',
    });
    await press('evento-e-1');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EventoDetalle', {
      tipo: 'entrenamiento',
      uid: 'e-1',
    });
  });

  it('partidos: badge «En curso» y los finalizados solo sin ocultar pasados', async () => {
    await renderComo('entrenador', ['eq-1'], <PartidosScreen />);
    expect(await screen.findByTestId('evento-p-vivo-en-curso')).toHaveTextContent(/En curso/);
    expect(screen.getByTestId('evento-p-1')).toBeOnTheScreen();
    expect(screen.queryByTestId('evento-p-final')).toBeNull();
    await fireEvent(screen.getByTestId('switch-ocultar-pasados'), 'valueChange', false);
    expect(screen.getByTestId('evento-p-final-estado')).toHaveTextContent(/Finalizado/);
    await press('btn-nuevo-evento');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('PartidoForm', { equipoUid: 'eq-1' });
  });

  it('sin equipos asignados', async () => {
    await renderComo('entrenador', [], <EntrenamientosScreen />);
    expect(screen.getByTestId('lista-sin-equipo')).toBeOnTheScreen();
    expect(screen.queryByTestId('btn-nuevo-evento')).toBeNull();
  });
});

describe('Inicio con eventos (§8.9)', () => {
  it('entrenador: próximos eventos sin cancelados ni pasados', async () => {
    await renderComo('entrenador', ['eq-1'], <InicioEventos modo="proximos" />);
    const bloque = await screen.findByTestId('inicio-eventos-proximos');
    await waitFor(() => expect(within(bloque).getByTestId('inicio-evento-p-1')).toBeOnTheScreen());
    const ids = within(bloque)
      .getAllByTestId(/^inicio-evento-[ep]-[^-]+$/)
      .map((n) => String(n.props.testID));
    expect(ids).toEqual(['inicio-evento-p-vivo', 'inicio-evento-e-1', 'inicio-evento-p-1']);
    await press('inicio-evento-e-1');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('calendario', {
      screen: 'EventoDetalle',
      params: { tipo: 'entrenamiento', uid: 'e-1' },
    });
    await press('btn-ver-calendario-proximos');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('calendario');
  });

  it('ayudante: eventos de hoy; jugador: solo el siguiente', async () => {
    await renderComo('ayudante', ['eq-2'], <InicioEventos modo="hoy" />);
    expect(await screen.findByTestId('inicio-evento-e-2')).toBeOnTheScreen();
  });

  it('jugador: el próximo evento', async () => {
    await renderComo('jugador', ['eq-1'], <InicioEventos modo="siguiente" />);
    expect(await screen.findByTestId('inicio-evento-p-vivo')).toBeOnTheScreen();
    expect(screen.queryByTestId('inicio-evento-e-1')).toBeNull();
  });

  it('sin eventos hoy', async () => {
    await renderComo('ayudante', ['eq-x'], <InicioEventos modo="hoy" />);
    expect(await screen.findByText('Hoy no hay eventos.')).toBeOnTheScreen();
  });

  it('familiar: una tarjeta por tutelado con su próximo evento (nunca otros jugadores)', async () => {
    datos.personas = datos.personas?.map((p) =>
      p.uid === 'p-ana'
        ? { ...p, equipo_uid: 'eq-1' }
        : p.uid === 'p-otro'
          ? { ...p, equipo_uid: 'eq-2' }
          : p,
    );
    await renderComo('familiar', ['eq-1'], <TuteladosEventos />, {
      persona_uid: 'p-fam',
      jugadores_tutelados: ['p-ana'],
      equipos_familiar: ['eq-1'],
    });
    const tarjeta = await screen.findByTestId('tutelado-p-ana');
    expect(within(tarjeta).getByText('Próximo evento de Ana López')).toBeOnTheScreen();
    expect(await within(tarjeta).findByTestId('tutelado-evento-p-ana')).toBeOnTheScreen();
    expect(screen.queryByTestId('tutelado-p-otro')).toBeNull();
  });

  it('familiar: tutelado sin eventos próximos', async () => {
    await renderComo('familiar', [], <TuteladosEventos />, {
      persona_uid: 'p-fam',
      jugadores_tutelados: ['p-ana'],
    });
    expect(await screen.findByText('Ana López no tiene eventos próximos.')).toBeOnTheScreen();
  });
});
