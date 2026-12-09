import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { describe, expect, it, vi } from 'vitest';

import {
  makeMiembro,
  makeProfile,
  renderWithProviders,
} from '../../../test/utils/renderWithProviders';
import { gestionSectionsFor, inicioBlocksFor } from '../../domain/roles';
import { ROLES, type Club, type Rol, type Temporada } from '../../models';
import { CalendarScreen } from '../calendario/CalendarScreen';
import { GestionScreen } from '../gestion/GestionScreen';
import { InicioTab } from './InicioTab';
import { ShellHeader } from './ShellHeader';

vi.mock('../../services/dashboard.service', () => ({
  cargarDatosDashboard: vi.fn(async () => ({
    equipos: [],
    divisiones: [],
    personas: [],
    salud: [],
    solicitudes: [],
    asistencias: [],
  })),
}));
vi.mock('../../services/eventos.service', () => ({
  // Sin eventos: la lista llega vacía (de forma asíncrona, como Firestore).
  subscribeEventos: vi.fn((...args: unknown[]) => {
    const onData = args[4] as (e: { entrenamientos: never[]; partidos: never[] }) => void;
    const timer = setTimeout(() => onData({ entrenamientos: [], partidos: [] }), 0);
    return () => clearTimeout(timer);
  }),
}));
vi.mock('../../services/convocatorias.service', () => ({
  // Sin convocatorias abiertas.
  subscribeMisConvocatorias: vi.fn((...args: unknown[]) => {
    const onData = args[3] as (c: never[]) => void;
    const timer = setTimeout(() => onData([]), 0);
    return () => clearTimeout(timer);
  }),
  subscribeConvocatoria: vi.fn(() => vi.fn()),
  subscribeRespuestas: vi.fn(() => vi.fn()),
  subscribeRespuesta: vi.fn(() => vi.fn()),
}));
vi.mock('../../coordinator/useClubData', async () => {
  const { useClubDataMock } = await import('../../../test/utils/coordinadorDatos');
  return useClubDataMock;
});
vi.mock('../../services/club.service', () => ({
  getClubName: vi.fn(
    async (id: string) => ({ 'club-a': 'Club A', 'club-b': 'Club B' })[id] ?? null,
  ),
}));

const club = { nombre: 'Club A' } as Club;
const temporada = { nombre: '2025/26' } as Temporada;

const roleOverrides = (rol: Rol) => ({ role: { roles: [rol], activeRole: rol } });

describe('paneles por rol (RF-011: cada rol ve solo sus menús)', () => {
  it.each(ROLES)('Inicio de %s', async (rol) => {
    const { toJSON } = await renderWithProviders(<InicioTab />, roleOverrides(rol));
    // El panel se carga de forma diferida (React.lazy).
    await waitFor(() => expect(screen.getByTestId(`panel-${rol}`)).toBeOnTheScreen());
    // El dashboard del coordinador carga sus KPIs y el resto, sus eventos (servicios mockeados).
    if (rol === 'coordinador') {
      await waitFor(() => expect(screen.getByTestId('kpi-equipos-value')).toHaveTextContent('0'));
    } else {
      await waitFor(() => expect(screen.queryByText('Cargando…')).toBeNull());
    }
    for (const block of inicioBlocksFor(rol))
      expect(screen.getByTestId(`block-${block}`)).toBeOnTheScreen();
    for (const other of ROLES.filter((r) => r !== rol)) {
      for (const block of inicioBlocksFor(other).filter((b) => !inicioBlocksFor(rol).includes(b))) {
        expect(screen.queryByTestId(`block-${block}`)).toBeNull();
      }
    }
    expect(toJSON()).toMatchSnapshot();
  });

  it.each(ROLES)('Gestión de %s', async (rol) => {
    const { toJSON } = await renderWithProviders(<GestionScreen />, roleOverrides(rol));
    const visibles = gestionSectionsFor(rol);
    for (const section of visibles)
      expect(screen.getByTestId(`gestion-${section}`)).toBeOnTheScreen();
    const ajenas = ROLES.flatMap(gestionSectionsFor).filter((s) => !visibles.includes(s));
    for (const section of ajenas) expect(screen.queryByTestId(`gestion-${section}`)).toBeNull();
    // Fase 3: el coordinador abre sus secciones; Fase 4: equipo activo, entrenamientos y
    // partidos del entrenador; Fase 5: convocatorias del jugador y del familiar; Fase 6: salud
    // y ficha del equipo; Fase 8: estadísticas de cada rol; Fase 10: documentos médicos (no
    // el ayudante, ADR-0017).
    const habilitadas = visibles.filter(
      (s) => !screen.getByTestId(`gestion-${s}`).props.accessibilityState?.disabled,
    );
    const esperadas: Record<Rol, string[]> = {
      coordinador: [...visibles],
      entrenador: [
        'equipoActivo',
        'entrenamientos',
        'partidos',
        'fichaEquipo',
        'estadisticasEquipo',
        'saludEquipo',
        'documentosEquipo',
      ],
      ayudante: ['fichaEquipo', 'estadisticasEquipo'],
      jugador: ['misConvocatorias', 'misEstadisticas', 'miSalud', 'misDocumentos'],
      familiar: [
        'convocatoriasTutelado',
        'estadisticasTutelado',
        'saludTutelado',
        'documentosTutelado',
      ],
    };
    expect(habilitadas).toEqual(esperadas[rol]);
    expect(toJSON()).toMatchSnapshot();
  });
});

describe('ShellHeader (§8.1)', () => {
  it('saluda y muestra el club y la temporada activa', async () => {
    await renderWithProviders(<ShellHeader />, { club: { club, temporada } });
    expect(screen.getByText('Hola, Ana')).toBeOnTheScreen();
    expect(screen.getByText('Club A · Temporada activa 2025/26')).toBeOnTheScreen();
  });

  it('sin temporada activa lo indica', async () => {
    await renderWithProviders(<ShellHeader />, { club: { club, temporada: null } });
    expect(screen.getByText('Club A · Sin temporada activa')).toBeOnTheScreen();
  });

  it('el selector lista los roles del usuario con check en el activo y cambia de rol', async () => {
    const { contexts } = await renderWithProviders(<ShellHeader />, {
      club: { club, miembro: makeMiembro({ roles: ['coordinador', 'entrenador'] }) },
      role: { roles: ['coordinador', 'entrenador'], activeRole: 'coordinador' },
    });
    await fireEvent.press(screen.getByTestId('btn-role-selector'));
    expect(screen.getByTestId('list-roles-coordinador')).toBeSelected();
    expect(screen.getByTestId('list-roles-entrenador')).not.toBeSelected();
    await fireEvent.press(screen.getByTestId('list-roles-entrenador'));
    expect(contexts.role.setActiveRole).toHaveBeenCalledWith('entrenador');
  });

  it('con varios clubes ofrece cambiar de club', async () => {
    const { contexts } = await renderWithProviders(<ShellHeader />, {
      auth: { profile: makeProfile({ club_ids: ['club-a', 'club-b'] }) },
      club: { club, clubIds: ['club-a', 'club-b'] },
    });
    await fireEvent.press(screen.getByTestId('btn-role-selector'));
    await waitFor(() => expect(screen.getByTestId('list-clubs-club-b')).toBeOnTheScreen());
    await fireEvent.press(screen.getByTestId('list-clubs-club-b'));
    expect(contexts.club.selectClub).toHaveBeenCalledWith('club-b');
  });
});

describe('Calendario', () => {
  it('muestra la semana y el día vacío cuando no hay eventos', async () => {
    await renderWithProviders(<CalendarScreen />);
    expect(screen.getByTestId('calendario-semana')).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByTestId('dia-vacio')).toBeOnTheScreen());
  });
});
