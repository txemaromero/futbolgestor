/**
 * Datos de prueba de las pantallas del coordinador: un club con dos temporadas, categorías,
 * equipos, personas, sistemas, recursos, solicitudes y auditoría. `useClubDataMock` sustituye a
 * `src/coordinator/useClubData` (las suscripciones) leyendo de `datos`, que cada test puede
 * modificar; `resetDatos` lo restaura. No importa nada que dependa de `useClubData` (se usa
 * dentro de su `vi.mock`).
 */
import {
  CONFIGURACION_CLUB_POR_DEFECTO,
  type Categoria,
  type Club,
  type Division,
  type Equipo,
  type Persona,
  type Recurso,
  type RegistroAuditoria,
  type SistemaJuego,
  type Solicitud,
  type Temporada,
} from '../../src/models';

const audit = {
  creado_en: new Date(2025, 6, 1),
  creado_por: 'seed',
  actualizado_en: null,
  actualizado_por: 'seed',
  eliminado_en: null,
  eliminado_por: null,
};

export const clubFixture: Club = {
  ...audit,
  uid: 'club-a',
  nombre: 'Club Demo',
  nombre_corto: 'Demo',
  codigo_invitacion: 'ABCD2345',
  configuracion: { ...CONFIGURACION_CLUB_POR_DEFECTO, max_jugadores_equipo: 3 },
  temporada_activa_uid: '2025-26',
};

function persona(
  uid: string,
  nombre: string,
  apellidos: string,
  extra: Partial<Persona> = {},
): Persona {
  return {
    ...audit,
    uid,
    user_uid: null,
    nombre,
    apellidos,
    roles: ['jugador'],
    estado: 'activo',
    bloqueado: false,
    familiares_uids: [],
    tutelados_uids: [],
    ...extra,
  };
}

function base() {
  const temporadas: Temporada[] = [
    {
      ...audit,
      uid: '2024-25',
      nombre: '2024/25',
      slug: '2024-25',
      fecha_inicio: new Date(2024, 6, 1, 12),
      fecha_fin: new Date(2025, 5, 30, 12),
      estado: 'cerrada',
      es_activa: false,
    },
    {
      ...audit,
      uid: '2025-26',
      nombre: '2025/26',
      slug: '2025-26',
      fecha_inicio: new Date(2025, 6, 1, 12),
      fecha_fin: new Date(2026, 5, 30, 12),
      estado: 'abierta',
      es_activa: true,
    },
  ];
  const categorias: Categoria[] = [
    {
      ...audit,
      uid: 'cat-ale',
      nombre: 'Alevín',
      edad_min: 10,
      edad_max: 11,
      genero: 'mixto',
      modalidad: 'F7',
      orden: 1,
    },
    {
      ...audit,
      uid: 'cat-inf',
      nombre: 'Infantil',
      edad_min: 12,
      edad_max: 13,
      genero: 'mixto',
      modalidad: 'F11',
      orden: 2,
    },
  ];
  const divisiones: Division[] = [
    {
      ...audit,
      uid: 'div-1',
      temporada_uid: '2025-26',
      categoria_uid: 'cat-inf',
      nombre: 'Preferente',
      nivel: 1,
      es_activa: true,
    },
  ];
  const equipos: Equipo[] = [
    {
      ...audit,
      uid: 'eq-1',
      temporada_uid: '2025-26',
      categoria_uid: 'cat-inf',
      division_uid: 'div-1',
      nombre: 'Infantil A',
      entrenador_principal_uid: 'p-coach',
      entrenadores_uids: ['p-coach'],
      ayudantes_uids: [],
      jugadores_uids: ['p-ana'],
      sistema_juego_uid: 's-1',
      es_activo: true,
    },
    {
      ...audit,
      uid: 'eq-2',
      temporada_uid: '2025-26',
      categoria_uid: 'cat-ale',
      nombre: 'Alevín A',
      entrenadores_uids: ['p-coach2'],
      ayudantes_uids: ['p-asist'],
      jugadores_uids: ['p-otro'],
      es_activo: true,
    },
    {
      ...audit,
      uid: 'eq-old',
      temporada_uid: '2024-25',
      categoria_uid: 'cat-ale',
      nombre: 'Alevín 24/25',
      entrenadores_uids: [],
      ayudantes_uids: [],
      jugadores_uids: ['p-luis'],
      es_activo: true,
    },
  ];
  const personas: Persona[] = [
    persona('p-coord', 'Carmen', 'Coord', { roles: ['coordinador'], user_uid: 'u-1' }),
    persona('p-coach', 'Eva', 'Entrena', { roles: ['entrenador'], user_uid: 'u-coach' }),
    persona('p-coach2', 'Íñigo', 'Segundo', { roles: ['entrenador'] }),
    persona('p-asist', 'Raúl', 'Ayuda', { roles: ['ayudante'] }),
    persona('p-ana', 'Ana', 'López', {
      user_uid: 'u-ana',
      numero_camiseta: 7,
      posicion_habitual: 'portero',
      familiares_uids: ['p-fam'],
      email: 'ana@club.es',
    }),
    persona('p-luis', 'Luis', 'Pérez', { posicion_habitual: 'delantero_centro' }),
    persona('p-marta', 'Marta', 'Gil', { email: 'marta@club.es' }),
    persona('p-otro', 'Otro', 'Equipo'),
    persona('p-bloq', 'Bea', 'Bloqueada', { bloqueado: true }),
    persona('p-fam', 'Félix', 'Familiar', {
      roles: ['familiar'],
      tutelados_uids: ['p-ana'],
      user_uid: 'u-fam',
    }),
  ];
  const sistemas: SistemaJuego[] = [
    {
      ...audit,
      uid: 's-1',
      nombre: '1-4-4-2',
      modalidad: 'F11',
      num_jugadores: 11,
      posiciones: [],
      predefinido: true,
    },
  ];
  const recursos: Recurso[] = [
    {
      ...audit,
      uid: 'r-1',
      tipo: 'campo',
      nombre: 'Campo 1',
      ubicacion: 'Polideportivo',
      es_activo: true,
    },
    { ...audit, uid: 'r-2', tipo: 'vestuario', nombre: 'Vestuario A', es_activo: false },
  ];
  const solicitudes: Solicitud[] = [
    { ...audit, uid: 'u-marta', email: 'marta@club.es', nombre: 'Marta Gil', estado: 'pendiente' },
    {
      ...audit,
      uid: 'u-nuevo',
      email: 'nuevo@club.es',
      nombre: 'Nuevo Socio Pérez',
      estado: 'pendiente',
    },
  ];
  const auditoria: RegistroAuditoria[] = [
    {
      uid: 'a-1',
      actor_uid: 'u-1',
      accion: 'asignacion_jugadores',
      entidad: 'equipo',
      entidad_uid: 'eq-1',
      resumen: 'Infantil A: + Ana López',
      timestamp: new Date(),
    },
    {
      uid: 'a-2',
      actor_uid: 'u-borrado',
      accion: 'cambio_roles',
      entidad: 'persona',
      entidad_uid: 'p-x',
      timestamp: new Date(2020, 0, 1),
    },
  ];
  return {
    temporadas,
    categorias,
    divisiones,
    equipos,
    personas,
    sistemas,
    recursos,
    solicitudes,
    auditoria,
  };
}

type Datos = { [K in keyof ReturnType<typeof base>]: ReturnType<typeof base>[K] | undefined };

export const datos: Datos = base();

export function resetDatos(): void {
  Object.assign(datos, base());
}

const porTemporada = <T extends { temporada_uid: string }>(
  lista: T[] | undefined,
  t: string | null,
) => (t === null ? null : lista?.filter((x) => x.temporada_uid === t));

/** Sustituto de `src/coordinator/useClubData`. */
export const useClubDataMock = {
  useTemporadas: () => datos.temporadas,
  useCategorias: () => datos.categorias,
  useDivisiones: (t: string | null) => porTemporada(datos.divisiones, t),
  useEquipos: (t: string | null) => porTemporada(datos.equipos, t),
  usePersonas: () => datos.personas,
  useSistemas: () => datos.sistemas,
  useRecursos: () => datos.recursos,
  useSolicitudesPendientes: () => datos.solicitudes,
  useAuditoria: () => datos.auditoria,
};
