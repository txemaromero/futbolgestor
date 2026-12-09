import { screen } from '@testing-library/react-native';
import { onSnapshot } from 'firebase/firestore';
import { describe, expect, it, vi } from 'vitest';

import type { MockQuery } from '../../test/mocks/firebase-firestore';
import { makeMiembro, renderWithProviders } from '../../test/utils/renderWithProviders';
import { GestionStack } from './GestionStack';
import {
  useAuditoria,
  useCategorias,
  useDivisiones,
  useEquipos,
  usePersonas,
  useRecursos,
  useSistemas,
  useSolicitudesPendientes,
  useTemporadas,
} from './useClubData';

function TodasLasColecciones() {
  useTemporadas();
  useCategorias();
  useDivisiones('t-1');
  useEquipos('t-1');
  useEquipos(null);
  usePersonas();
  useSistemas();
  useRecursos();
  useSolicitudesPendientes();
  useAuditoria();
  return null;
}

describe('useClubData: suscripciones del coordinador', () => {
  it('escucha cada colección del club activo (y no sin temporada)', async () => {
    await renderWithProviders(<TodasLasColecciones />);
    const rutas = vi
      .mocked(onSnapshot)
      .mock.calls.map(([q]) => (q as unknown as MockQuery).ref.path)
      .sort();
    expect(rutas).toEqual(
      [
        'clubs/club-a/auditoria',
        'clubs/club-a/categorias',
        'clubs/club-a/divisiones',
        'clubs/club-a/equipos',
        'clubs/club-a/personas',
        'clubs/club-a/recursos',
        'clubs/club-a/sistemas_juego',
        'clubs/club-a/solicitudes',
        'clubs/club-a/temporadas',
      ].sort(),
    );
  });
});

function SoloPersonas() {
  usePersonas();
  return null;
}

/** Filtros por rol de la consulta de personas que se ha escuchado (o `null` si no hubo). */
function filtrosDeRoles(): unknown[] | null {
  const consulta = vi
    .mocked(onSnapshot)
    .mock.calls.map(([q]) => q as unknown as MockQuery)
    .find((q) => q.ref.path === 'clubs/club-a/personas');
  if (!consulta) return null;
  return consulta.constraints.filter((c) => (c as { field?: string }).field === 'roles');
}

describe('usePersonas: cada miembro pide lo que las reglas le dejan listar (ADR-0094)', () => {
  const soloStaffYJugadores = [
    {
      __type: 'where',
      field: 'roles',
      op: 'array-contains-any',
      value: ['coordinador', 'entrenador', 'ayudante', 'jugador'],
    },
  ];

  it('el familiar pide solo el staff y los jugadores (sus hijos incluidos)', async () => {
    await renderWithProviders(<SoloPersonas />, {
      club: { miembro: makeMiembro({ roles: ['familiar'], jugadores_tutelados: ['p-2'] }) },
    });
    expect(filtrosDeRoles()).toEqual(soloStaffYJugadores);
  });

  it('el jugador, también', async () => {
    await renderWithProviders(<SoloPersonas />);
    expect(filtrosDeRoles()).toEqual(soloStaffYJugadores);
  });

  it('el staff escucha la colección entera, aunque además sea familiar', async () => {
    await renderWithProviders(<SoloPersonas />, {
      club: { miembro: makeMiembro({ roles: ['entrenador', 'familiar'] }) },
    });
    expect(filtrosDeRoles()).toEqual([]);
  });

  it('sin miembro todavía, no escucha nada', async () => {
    await renderWithProviders(<SoloPersonas />, { club: { miembro: null } });
    expect(filtrosDeRoles()).toBeNull();
  });
});

describe('GestionStack', () => {
  it('muestra la lista de secciones del rol activo', async () => {
    await renderWithProviders(<GestionStack />, {
      role: { roles: ['coordinador'], activeRole: 'coordinador' },
    });
    expect(screen.getByTestId('gestion-club')).toBeOnTheScreen();
  });

  it('otros roles no cargan la temporada seleccionada', async () => {
    await renderWithProviders(<GestionStack />);
    expect(screen.getByTestId('gestion-misConvocatorias')).toBeOnTheScreen();
    expect(onSnapshot).not.toHaveBeenCalled();
  });
});
