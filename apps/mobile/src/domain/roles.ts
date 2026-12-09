import { ROLES, type Rol } from '../models';

/**
 * Roles y menús por rol (§8.9, RF-011). Cada rol solo ve sus menús y acciones; las reglas
 * de Firestore rechazan además cualquier acceso fuera de la matriz §7.2.
 */

/** Roles del miembro en el orden canónico (coordinador → familiar), sin duplicados. */
export function availableRoles(roles: readonly Rol[]): Rol[] {
  return ROLES.filter((r) => roles.includes(r));
}

/**
 * Rol activo: el preferido si el miembro lo tiene; si no, el de mayor responsabilidad.
 * `null` si el miembro no tiene roles.
 */
export function resolveActiveRole(
  preferred: Rol | null | undefined,
  roles: readonly Rol[],
): Rol | null {
  const disponibles = availableRoles(roles);
  if (preferred && disponibles.includes(preferred)) return preferred;
  return disponibles[0] ?? null;
}

/** Pestañas comunes de la barra inferior: Inicio · Calendario · Gestión · Perfil (§8.9). */
/** Roles de staff: pueden listar todas las personas del club (§7.2). */
const ROLES_STAFF: readonly Rol[] = ['coordinador', 'entrenador', 'ayudante'];

/**
 * Lo que el jugador y el familiar pueden listar de `personas` (RF-021, ADR-0016): el staff y los
 * jugadores (sus hijos incluidos), nunca a otras familias. Una consulta sin filtro la rechazan
 * las reglas (ADR-0094).
 */
export const ROLES_LISTABLES_SIN_STAFF: readonly Rol[] = [...ROLES_STAFF, 'jugador'];

/** Si el miembro puede listar todas las personas del club (tiene algún rol de staff). */
export function listaTodasLasPersonas(roles: readonly Rol[]): boolean {
  return roles.some((rol) => ROLES_STAFF.includes(rol));
}

export type TabKey = 'inicio' | 'calendario' | 'gestion' | 'perfil';
export const TABS: readonly TabKey[] = ['inicio', 'calendario', 'gestion', 'perfil'];

/** Secciones de la pestaña Gestión según el rol activo (§8.9). */
export type GestionSection =
  | 'club'
  | 'temporadas'
  | 'categorias'
  | 'divisiones'
  | 'equipos'
  | 'personas'
  | 'sistemasJuego'
  | 'recursos'
  | 'solicitudes'
  | 'auditoria'
  | 'estadisticasClub'
  | 'documentosMedicos'
  | 'equipoActivo'
  | 'entrenamientos'
  | 'partidos'
  | 'fichaEquipo'
  | 'estadisticasEquipo'
  | 'saludEquipo'
  | 'documentosEquipo'
  | 'misConvocatorias'
  | 'misEstadisticas'
  | 'miSalud'
  | 'misDocumentos'
  | 'convocatoriasTutelado'
  | 'estadisticasTutelado'
  | 'saludTutelado'
  | 'documentosTutelado';

const GESTION: Readonly<Record<Rol, readonly GestionSection[]>> = {
  coordinador: [
    'club',
    'temporadas',
    'categorias',
    'divisiones',
    'equipos',
    'personas',
    'sistemasJuego',
    'recursos',
    'solicitudes',
    'auditoria',
    'estadisticasClub',
    'documentosMedicos',
  ],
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

export function gestionSectionsFor(rol: Rol): readonly GestionSection[] {
  return GESTION[rol];
}

/** Bloques de la pestaña Inicio según el rol activo (§8.9). */
export type InicioBlock =
  | 'kpisClub'
  | 'accesosRapidos'
  | 'identidadClub'
  | 'proximosEventos'
  | 'convocatoriasRespuesta'
  | 'alertasBienestarSalud'
  | 'partidoEnCurso'
  | 'eventosHoy'
  | 'proximoEvento'
  | 'convocatoriasPendientes'
  | 'formulariosPendientes'
  | 'tarjetasTutelados';

const INICIO: Readonly<Record<Rol, readonly InicioBlock[]>> = {
  coordinador: ['kpisClub', 'accesosRapidos', 'identidadClub'],
  entrenador: [
    'proximosEventos',
    'convocatoriasRespuesta',
    'alertasBienestarSalud',
    'partidoEnCurso',
  ],
  ayudante: ['eventosHoy', 'partidoEnCurso'],
  jugador: ['proximoEvento', 'convocatoriasPendientes', 'formulariosPendientes', 'partidoEnCurso'],
  familiar: ['tarjetasTutelados'],
};

export function inicioBlocksFor(rol: Rol): readonly InicioBlock[] {
  return INICIO[rol];
}
