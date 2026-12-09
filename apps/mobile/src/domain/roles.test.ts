import { describe, expect, it } from 'vitest';

import { ROLES } from '../models';
import { clubsWhereSoleCoordinator, canDeleteAccount } from './auth/account';
import {
  availableRoles,
  gestionSectionsFor,
  inicioBlocksFor,
  listaTodasLasPersonas,
  resolveActiveRole,
  ROLES_LISTABLES_SIN_STAFF,
  TABS,
} from './roles';

describe('roles del usuario y rol activo', () => {
  it('ordena los roles de mayor a menor responsabilidad y sin duplicados', () => {
    expect(availableRoles(['familiar', 'entrenador', 'familiar', 'coordinador'])).toEqual([
      'coordinador',
      'entrenador',
      'familiar',
    ]);
  });

  it('respeta el rol preferido si el usuario lo tiene; si no, el de mayor responsabilidad', () => {
    expect(resolveActiveRole('entrenador', ['coordinador', 'entrenador'])).toBe('entrenador');
    expect(resolveActiveRole('jugador', ['coordinador', 'entrenador'])).toBe('coordinador');
    expect(resolveActiveRole(null, ['familiar'])).toBe('familiar');
    expect(resolveActiveRole('jugador', [])).toBeNull();
  });
});

describe('menús por rol (§8.9, RF-011)', () => {
  it('barra inferior común', () => {
    expect(TABS).toEqual(['inicio', 'calendario', 'gestion', 'perfil']);
  });

  it('cada rol tiene su propio Inicio y su propia Gestión', () => {
    for (const rol of ROLES) {
      expect(inicioBlocksFor(rol).length).toBeGreaterThan(0);
      expect(gestionSectionsFor(rol).length).toBeGreaterThan(0);
    }
  });

  it('solo el coordinador gestiona la estructura del club, las solicitudes y la auditoría', () => {
    for (const rol of ROLES) {
      const secciones = gestionSectionsFor(rol);
      const tieneAdmin = ['personas', 'solicitudes', 'auditoria', 'equipos'].some((s) =>
        secciones.includes(s as never),
      );
      expect(tieneAdmin).toBe(rol === 'coordinador');
    }
  });

  it('el ayudante solo consulta (ficha y estadísticas del equipo)', () => {
    expect(gestionSectionsFor('ayudante')).toEqual(['fichaEquipo', 'estadisticasEquipo']);
  });

  it('jugador y familiar no ven secciones de staff', () => {
    for (const rol of ['jugador', 'familiar'] as const) {
      expect(gestionSectionsFor(rol)).not.toContain('entrenamientos');
      expect(gestionSectionsFor(rol)).not.toContain('fichaEquipo');
    }
  });
});

describe('eliminar cuenta: único coordinador (§8.1)', () => {
  const club = (clubId: string, esCoordinador: boolean, coordinadoresActivos: number) => ({
    clubId,
    clubNombre: clubId.toUpperCase(),
    esCoordinador,
    coordinadoresActivos,
  });

  it('bloquea si es el único coordinador activo de algún club', () => {
    const clubs = [club('a', true, 1), club('b', true, 2), club('c', false, 0)];
    expect(clubsWhereSoleCoordinator(clubs).map((c) => c.clubId)).toEqual(['a']);
    expect(canDeleteAccount(clubs)).toBe(false);
  });

  it('permite eliminar si hay otro coordinador o no coordina', () => {
    expect(canDeleteAccount([club('b', true, 2), club('c', false, 0)])).toBe(true);
    expect(canDeleteAccount([])).toBe(true);
  });
});

describe('qué personas puede listar cada miembro (ADR-0094)', () => {
  it('el staff las lista todas, aunque además sea jugador o familiar', () => {
    expect(listaTodasLasPersonas(['coordinador'])).toBe(true);
    expect(listaTodasLasPersonas(['entrenador', 'familiar'])).toBe(true);
    expect(listaTodasLasPersonas(['jugador', 'ayudante'])).toBe(true);
  });

  it('el jugador y el familiar, solo el staff y los jugadores (nunca a otras familias)', () => {
    expect(listaTodasLasPersonas(['jugador'])).toBe(false);
    expect(listaTodasLasPersonas(['familiar'])).toBe(false);
    expect(listaTodasLasPersonas(['jugador', 'familiar'])).toBe(false);
    expect(ROLES_LISTABLES_SIN_STAFF).toEqual(['coordinador', 'entrenador', 'ayudante', 'jugador']);
    expect(ROLES_LISTABLES_SIN_STAFF).not.toContain('familiar');
  });
});
