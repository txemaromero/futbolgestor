import {
  ROLES,
  type DatosPrivados,
  type Equipo,
  type EstadoPersona,
  type GeneroPersona,
  type NewEntity,
  type Persona,
  type PieDominante,
  type Posicion,
  type Rol,
} from '../../models';
import {
  isValidEmail,
  normalizeEmail,
  validatePersonalData,
  type FieldErrors,
} from '../auth/validation';
import { AppError } from '../errors';
import { coincideBusqueda, compararTexto } from '../texto';
import { esMenor } from './edad';
import { parseEntero, textoOpcional } from './estructura';

/**
 * Personas del club (§8.2): formulario (datos básicos + privados), filtros, vínculos
 * familiar ↔ jugador y propuesta de persona para una solicitud de acceso.
 */

export function nombreCompleto(p: Pick<Persona, 'nombre' | 'apellidos'>): string {
  return `${p.nombre} ${p.apellidos}`.trim();
}

/** Apellidos, nombre (orden de las listas). */
export function ordenarPersonas<T extends Pick<Persona, 'nombre' | 'apellidos'>>(
  lista: readonly T[],
): T[] {
  return [...lista].sort(
    (a, b) => compararTexto(a.apellidos, b.apellidos) || compararTexto(a.nombre, b.nombre),
  );
}

/** Roles en orden canónico, sin duplicados; alterna el indicado. */
export function alternarRol(roles: readonly Rol[], rol: Rol): Rol[] {
  const set = new Set(roles);
  if (set.has(rol)) set.delete(rol);
  else set.add(rol);
  return ROLES.filter((r) => set.has(r));
}

// ---------------------------------------------------------------------------------------
// Formulario
// ---------------------------------------------------------------------------------------

export interface PersonaInput {
  nombre: string;
  apellidos: string;
  email: string;
  roles: Rol[];
  estado: EstadoPersona;
  numero_camiseta: string;
  posicion_habitual: Posicion | null;
  pie_dominante: PieDominante | null;
  // privado/datos
  fecha_nacimiento: Date | null;
  telefono: string;
  direccion: string;
  contacto_nombre: string;
  contacto_telefono: string;
  alergias: string;
  /** El coordinador confirma que tiene el consentimiento del tutor (menores, §14). */
  consentimiento: boolean;
  /** Opcional (BL-08): `null` = sin indicar. */
  genero: GeneroPersona | null;
}

export type PersonaField = keyof PersonaInput;

export const PERSONA_INPUT_VACIO: Readonly<PersonaInput> = {
  nombre: '',
  apellidos: '',
  email: '',
  roles: ['jugador'],
  estado: 'activo',
  numero_camiseta: '',
  posicion_habitual: null,
  pie_dominante: null,
  fecha_nacimiento: null,
  telefono: '',
  direccion: '',
  contacto_nombre: '',
  contacto_telefono: '',
  alergias: '',
  consentimiento: false,
  genero: null,
};

export function validarPersona(input: PersonaInput, hoy: Date): FieldErrors<PersonaField> {
  const errors: FieldErrors<PersonaField> = {
    ...validatePersonalData({
      nombre: input.nombre,
      apellidos: input.apellidos,
      telefono: input.telefono,
    }),
  };
  if (input.email.trim() && !isValidEmail(input.email)) errors.email = 'validation.emailInvalid';
  if (input.roles.length === 0) errors.roles = 'coordinador.personas.errors.roles';
  if (input.numero_camiseta.trim() && parseEntero(input.numero_camiseta, 0, 99) === null) {
    errors.numero_camiseta = 'coordinador.personas.errors.dorsal';
  }
  if (input.roles.includes('jugador') && !input.fecha_nacimiento) {
    errors.fecha_nacimiento = 'coordinador.personas.errors.fechaNacimiento';
  }
  if (input.fecha_nacimiento && input.fecha_nacimiento > hoy) {
    errors.fecha_nacimiento = 'coordinador.personas.errors.fechaFutura';
  }
  if (
    input.fecha_nacimiento &&
    esMenor(input.fecha_nacimiento, hoy) &&
    input.roles.includes('jugador') &&
    !input.consentimiento
  ) {
    errors.consentimiento = 'coordinador.personas.errors.consentimiento';
  }
  if (input.alergias.trim().length > 2000) errors.alergias = 'validation.tooLong';
  if (input.direccion.trim().length > 300) errors.direccion = 'validation.tooLong';
  return errors;
}

/** Datos básicos de la persona a partir del formulario (sin vínculos ni cuenta). */
export function datosBasicos(
  input: PersonaInput,
): Pick<
  Persona,
  | 'nombre'
  | 'apellidos'
  | 'email'
  | 'roles'
  | 'estado'
  | 'numero_camiseta'
  | 'posicion_habitual'
  | 'pie_dominante'
> {
  const dorsal = input.numero_camiseta.trim();
  const email = input.email.trim();
  return {
    nombre: input.nombre.trim(),
    apellidos: input.apellidos.trim(),
    email: email ? normalizeEmail(email) : undefined,
    roles: ROLES.filter((r) => input.roles.includes(r)),
    estado: input.estado,
    numero_camiseta: dorsal ? Number(dorsal) : undefined,
    posicion_habitual: input.posicion_habitual ?? undefined,
    pie_dominante: input.pie_dominante ?? undefined,
  };
}

export const CONSENTIMIENTO_VERSION = '2025-1';

/**
 * `privado/datos` a partir del formulario. El consentimiento registra a quién lo otorga
 * (`otorgadoPor`: primer familiar vinculado o, si aún no hay, la ficha del coordinador que lo
 * confirma; ADR-0029). Sin fecha de nacimiento no hay documento privado.
 */
export function datosPrivados(
  input: PersonaInput,
  ctx: { otorgadoPor: string; hoy: Date; consentimientoPrevio?: DatosPrivados['consentimiento'] },
): NewEntity<DatosPrivados> | null {
  if (!input.fecha_nacimiento) return null;
  const contactoNombre = input.contacto_nombre.trim();
  const contactoTelefono = input.contacto_telefono.trim();
  return {
    fecha_nacimiento: input.fecha_nacimiento,
    telefono: textoOpcional(input.telefono),
    direccion: textoOpcional(input.direccion),
    contacto_emergencia:
      contactoNombre || contactoTelefono
        ? { nombre: contactoNombre, telefono: contactoTelefono }
        : undefined,
    alergias_y_observaciones: textoOpcional(input.alergias),
    genero: input.genero ?? undefined,
    consentimiento: input.consentimiento
      ? (ctx.consentimientoPrevio ?? {
          otorgado_por: ctx.otorgadoPor,
          fecha: ctx.hoy,
          version: CONSENTIMIENTO_VERSION,
        })
      : undefined,
  };
}

/** Formulario a partir de una persona existente (y sus datos privados, si se pueden leer). */
export function inputDesdePersona(persona: Persona, privado: DatosPrivados | null): PersonaInput {
  return {
    nombre: persona.nombre,
    apellidos: persona.apellidos,
    email: persona.email ?? '',
    roles: [...persona.roles],
    estado: persona.estado,
    numero_camiseta: persona.numero_camiseta != null ? String(persona.numero_camiseta) : '',
    posicion_habitual: persona.posicion_habitual ?? null,
    pie_dominante: persona.pie_dominante ?? null,
    fecha_nacimiento: privado?.fecha_nacimiento ?? null,
    telefono: privado?.telefono ?? '',
    direccion: privado?.direccion ?? '',
    contacto_nombre: privado?.contacto_emergencia?.nombre ?? '',
    contacto_telefono: privado?.contacto_emergencia?.telefono ?? '',
    alergias: privado?.alergias_y_observaciones ?? '',
    consentimiento: Boolean(privado?.consentimiento),
    genero: privado?.genero ?? null,
  };
}

// ---------------------------------------------------------------------------------------
// Filtros (rol, estado, equipo y categoría)
// ---------------------------------------------------------------------------------------

export interface FiltrosPersonas {
  texto: string;
  rol: Rol | null;
  estado: EstadoPersona | 'bloqueado' | null;
  equipoUid: string | null;
  categoriaUid: string | null;
}

export const FILTROS_PERSONAS_VACIOS: Readonly<FiltrosPersonas> = {
  texto: '',
  rol: null,
  estado: null,
  equipoUid: null,
  categoriaUid: null,
};

type EquipoFiltro = Pick<
  Equipo,
  | 'uid'
  | 'categoria_uid'
  | 'entrenador_principal_uid'
  | 'entrenadores_uids'
  | 'ayudantes_uids'
  | 'jugadores_uids'
>;

function perteneceAEquipo(personaUid: string, e: EquipoFiltro): boolean {
  return (
    e.entrenador_principal_uid === personaUid ||
    e.entrenadores_uids.includes(personaUid) ||
    e.ayudantes_uids.includes(personaUid) ||
    e.jugadores_uids.includes(personaUid)
  );
}

export function filtrarPersonas<P extends Persona>(
  personas: readonly P[],
  filtros: FiltrosPersonas,
  equipos: readonly EquipoFiltro[],
): P[] {
  const equipo = filtros.equipoUid ? equipos.find((e) => e.uid === filtros.equipoUid) : null;
  const equiposCategoria = filtros.categoriaUid
    ? equipos.filter((e) => e.categoria_uid === filtros.categoriaUid)
    : [];
  return ordenarPersonas(
    personas.filter((p) => {
      if (!coincideBusqueda(filtros.texto, p.nombre, p.apellidos, p.email, p.numero_camiseta)) {
        return false;
      }
      if (filtros.rol && !p.roles.includes(filtros.rol)) return false;
      if (filtros.estado === 'bloqueado' && !p.bloqueado) return false;
      if (filtros.estado && filtros.estado !== 'bloqueado' && p.estado !== filtros.estado) {
        return false;
      }
      if (filtros.equipoUid && (!equipo || !perteneceAEquipo(p.uid, equipo))) return false;
      if (filtros.categoriaUid && !equiposCategoria.some((e) => perteneceAEquipo(p.uid, e))) {
        return false;
      }
      return true;
    }),
  );
}

// ---------------------------------------------------------------------------------------
// Vínculo familiar ↔ jugador (bidireccional, en batch)
// ---------------------------------------------------------------------------------------

export const MAX_VINCULOS = 20;

export interface PlanVinculo {
  familiar: Pick<Persona, 'tutelados_uids'>;
  jugador: Pick<Persona, 'familiares_uids'>;
}

export function planVinculoFamiliar(
  familiar: Pick<Persona, 'uid' | 'roles' | 'tutelados_uids'>,
  jugador: Pick<Persona, 'uid' | 'roles' | 'familiares_uids'>,
  vincular: boolean,
): PlanVinculo {
  if (familiar.uid === jugador.uid) {
    throw new AppError('invalid-data', 'coordinador.personas.errors.vinculoMismo');
  }
  if (vincular && (!familiar.roles.includes('familiar') || !jugador.roles.includes('jugador'))) {
    throw new AppError('invalid-data', 'coordinador.personas.errors.vinculoRoles');
  }
  const sin = (lista: readonly string[], uid: string) => lista.filter((u) => u !== uid);
  const tutelados = vincular
    ? [...sin(familiar.tutelados_uids, jugador.uid), jugador.uid]
    : sin(familiar.tutelados_uids, jugador.uid);
  const familiares = vincular
    ? [...sin(jugador.familiares_uids, familiar.uid), familiar.uid]
    : sin(jugador.familiares_uids, familiar.uid);
  if (tutelados.length > MAX_VINCULOS || familiares.length > MAX_VINCULOS) {
    throw new AppError('invalid-data', 'coordinador.personas.errors.vinculoMaximo');
  }
  return { familiar: { tutelados_uids: tutelados }, jugador: { familiares_uids: familiares } };
}

// ---------------------------------------------------------------------------------------
// Solicitudes de acceso
// ---------------------------------------------------------------------------------------

/**
 * Propuesta automática al aprobar (§7.1 paso 3): la persona sin cuenta con el mismo email.
 */
export function sugerirPersona<
  P extends Pick<Persona, 'email' | 'user_uid' | 'estado' | 'eliminado_en'>,
>(email: string, personas: readonly P[]): P | null {
  const objetivo = normalizeEmail(email);
  if (!objetivo) return null;
  return (
    personas.find(
      (p) =>
        !p.eliminado_en &&
        !p.user_uid &&
        p.estado !== 'baja' &&
        p.email !== undefined &&
        normalizeEmail(p.email) === objetivo,
    ) ?? null
  );
}

/** «Ana García López» → nombre «Ana», apellidos «García López». */
export function separarNombre(nombreCompletoTexto: string): { nombre: string; apellidos: string } {
  const partes = nombreCompletoTexto.trim().split(/\s+/).filter(Boolean);
  const [nombre = '', ...resto] = partes;
  return { nombre, apellidos: resto.join(' ') };
}
