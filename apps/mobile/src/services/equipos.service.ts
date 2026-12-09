import { runTransaction, where, type Transaction, type Unsubscribe } from 'firebase/firestore';

import { resumenCambios } from '../domain/coordinador/auditoria';
import {
  detectarConflictoAsignacion,
  planAsignacion,
  type EstadoAsignacion,
  type PlanAsignacion,
} from '../domain/coordinador/asignacion';
import { cambiosStaff, type EstadoStaff } from '../domain/coordinador/staff';
import { AppError } from '../domain/errors';
import { getDb } from '../firebase';
import type { Equipo, Miembro, NewEntity, Persona } from '../models';
import { suscribirConCache } from './cache.service';
import { writeAudit, type EntradaAuditoria } from './auditoria.service';
import { withFirebaseErrors } from './errors';
import {
  auditOnSoftDelete,
  conNulos,
  createDoc,
  docRef,
  listEntities,
  subscribeEntities,
  writeUpdate,
} from './firestore-base.service';
import { fromFirestore } from './firestore-mappers';
import { recomputeMembership } from './membership.service';
import { paths } from './paths';

/**
 * Equipos (§8.2): alta y edición, asignación de jugadores (CU-06) y de staff. Todo cambio que
 * afecta a quién pertenece a un equipo de la temporada activa recalcula `miembros` (y el
 * `persona.equipo_uid` de los jugadores) dentro de la misma transacción.
 */

export function subscribeEquipos(
  clubId: string,
  temporadaUid: string,
  onData: (equipos: Equipo[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return suscribirConCache<Equipo[]>(
    `equipos:${clubId}:${temporadaUid}`,
    (entregar, fallar) =>
      subscribeEntities<Equipo>(
        paths.equipos(clubId),
        [where('temporada_uid', '==', temporadaUid)],
        entregar,
        fallar,
      ),
    onData,
    onError,
  );
}

export async function listarEquipos(clubId: string, temporadaUid: string): Promise<Equipo[]> {
  return listEntities<Equipo>(paths.equipos(clubId), [where('temporada_uid', '==', temporadaUid)]);
}

/** Datos básicos del formulario de equipo (la plantilla y el staff tienen pantalla propia). */
export type EquipoBasico = Pick<
  Equipo,
  'nombre' | 'categoria_uid' | 'division_uid' | 'sistema_juego_uid' | 'max_jugadores' | 'es_activo'
>;

const OPCIONALES_EQUIPO = ['division_uid', 'sistema_juego_uid', 'max_jugadores'] as const;

export async function crearEquipo(
  clubId: string,
  temporadaUid: string,
  datos: EquipoBasico,
  actorUid: string,
): Promise<string> {
  const equipo: NewEntity<Equipo> = {
    ...datos,
    temporada_uid: temporadaUid,
    entrenadores_uids: [],
    ayudantes_uids: [],
    jugadores_uids: [],
  };
  return createDoc<Equipo>(paths.equipos(clubId), equipo, actorUid);
}

// ---------------------------------------------------------------------------------------
// Motor común: transacción sobre un equipo con recálculo de membresías
// ---------------------------------------------------------------------------------------

interface CambioEquipo {
  /** Campos que cambian en el equipo (o `null` para darlo de baja: borrado lógico). */
  cambios: Partial<Equipo> | null;
  /** persona_uids cuyo `miembros` puede cambiar (se añaden sus familiares si son jugadores). */
  afectadas: readonly string[];
  /** Jugadores a los que se asigna o libera `persona.equipo_uid` (solo temporada activa). */
  asignar?: readonly string[];
  liberar?: readonly string[];
  auditoria: readonly EntradaAuditoria[];
}

interface ContextoTransaccion {
  equipo: Equipo;
  /** Resto de equipos vigentes de la temporada (frescos). */
  otros: Equipo[];
  /** persona.equipo_uid frescos de las personas afectadas. */
  personas: Map<string, Persona>;
  tx: Transaction;
}

async function leerEntidad<T extends { uid: string }>(
  tx: Transaction,
  path: string,
): Promise<T | null> {
  const snap = await tx.get(docRef(path));
  const data = snap.data();
  return snap.exists() && data ? fromFirestore<T>(snap.id, data) : null;
}

async function leerPersonas(
  tx: Transaction,
  clubId: string,
  uids: Iterable<string>,
  destino: Map<string, Persona>,
): Promise<void> {
  const pendientes = [...new Set(uids)].filter((u) => !destino.has(u));
  const leidas = await Promise.all(
    pendientes.map((u) => leerEntidad<Persona>(tx, paths.persona(clubId, u))),
  );
  for (const p of leidas) if (p && !p.eliminado_en) destino.set(p.uid, p);
}

/**
 * Lee el equipo y los de su temporada dentro de la transacción, deja que `decidir` valide
 * (puede lanzar un conflicto) y escribe el equipo, `persona.equipo_uid`, `miembros` y la
 * auditoría. Todas las lecturas se hacen antes de la primera escritura, como exige Firestore.
 */
async function transaccionEquipo<R>(params: {
  clubId: string;
  actorUid: string;
  equipoUid: string;
  temporadaUid: string;
  esTemporadaActiva: boolean;
  /** Personas que se leen antes de decidir (p. ej. los jugadores añadidos). */
  personasPrevias?: readonly string[];
  decidir: (ctx: ContextoTransaccion) => { cambio: CambioEquipo; resultado: R };
}): Promise<R> {
  const { clubId, actorUid, equipoUid, temporadaUid, esTemporadaActiva } = params;
  const ids = (await listarEquipos(clubId, temporadaUid)).map((e) => e.uid);

  return withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const equipos = await Promise.all(
        [...new Set([equipoUid, ...ids])].map((id) =>
          leerEntidad<Equipo>(tx, paths.equipo(clubId, id)),
        ),
      );
      const equipo = equipos.find((e) => e?.uid === equipoUid) ?? null;
      if (!equipo || equipo.eliminado_en) throw new AppError('conflict', 'errors.conflict');
      const otros = equipos.filter(
        (e): e is Equipo => e !== null && e.uid !== equipoUid && !e.eliminado_en,
      );
      const personas = new Map<string, Persona>();
      await leerPersonas(tx, clubId, params.personasPrevias ?? [], personas);

      const { cambio, resultado } = params.decidir({ equipo, otros, personas, tx });

      // Membresías: solo cuentan los equipos de la temporada activa.
      const miembros = new Map<string, Miembro | null>();
      if (esTemporadaActiva) {
        await leerPersonas(tx, clubId, cambio.afectadas, personas);
        const familiares = cambio.afectadas.flatMap((u) => personas.get(u)?.familiares_uids ?? []);
        await leerPersonas(tx, clubId, familiares, personas);
        const conCuenta = [...personas.values()].filter((p) => p.user_uid);
        const leidos = await Promise.all(
          conCuenta.map((p) => leerEntidad<Miembro>(tx, paths.miembro(clubId, p.user_uid ?? ''))),
        );
        conCuenta.forEach((p, i) => miembros.set(p.user_uid ?? '', leidos[i] ?? null));
      }

      // --- Escrituras ---
      const ref = docRef(paths.equipo(clubId, equipoUid));
      if (cambio.cambios === null) {
        tx.update(ref, { ...auditOnSoftDelete(actorUid) });
      } else {
        writeUpdate(tx, ref, cambio.cambios, actorUid);
      }
      if (esTemporadaActiva) {
        for (const uid of cambio.asignar ?? []) {
          if (personas.get(uid)?.equipo_uid !== equipoUid) {
            writeUpdate(
              tx,
              docRef(paths.persona(clubId, uid)),
              { equipo_uid: equipoUid },
              actorUid,
            );
          }
        }
        for (const uid of cambio.liberar ?? []) {
          if (personas.get(uid)?.equipo_uid === equipoUid) {
            writeUpdate(tx, docRef(paths.persona(clubId, uid)), { equipo_uid: null }, actorUid);
          }
        }
        const nuevo: Equipo =
          cambio.cambios === null
            ? { ...equipo, eliminado_en: new Date() }
            : { ...equipo, ...cambio.cambios };
        const equiposActivos = [...otros, nuevo];
        for (const persona of personas.values()) {
          const miembro = persona.user_uid ? miembros.get(persona.user_uid) : null;
          // Solo se actualizan miembros existentes: nunca se concede acceso desde aquí.
          if (!miembro) continue;
          recomputeMembership(tx, {
            clubId,
            persona,
            equiposTemporadaActiva: equiposActivos,
            miembroActual: miembro,
            actorUid,
          });
        }
      }
      for (const entrada of cambio.auditoria) writeAudit(tx, clubId, actorUid, entrada);
      return resultado;
    }),
  );
}

function todosLosMiembros(
  e: Pick<
    Equipo,
    'entrenador_principal_uid' | 'entrenadores_uids' | 'ayudantes_uids' | 'jugadores_uids'
  >,
): string[] {
  return [
    ...(e.entrenador_principal_uid ? [e.entrenador_principal_uid] : []),
    ...e.entrenadores_uids,
    ...e.ayudantes_uids,
    ...e.jugadores_uids,
  ];
}

// ---------------------------------------------------------------------------------------
// Edición y baja
// ---------------------------------------------------------------------------------------

export interface ContextoEquipo {
  clubId: string;
  actorUid: string;
  equipo: Pick<Equipo, 'uid' | 'temporada_uid' | 'nombre'>;
  esTemporadaActiva: boolean;
}

/** Edita los datos básicos; activar o desactivar el equipo recalcula las membresías. */
export async function actualizarEquipo(ctx: ContextoEquipo, datos: EquipoBasico): Promise<void> {
  await transaccionEquipo({
    clubId: ctx.clubId,
    actorUid: ctx.actorUid,
    equipoUid: ctx.equipo.uid,
    temporadaUid: ctx.equipo.temporada_uid,
    esTemporadaActiva: ctx.esTemporadaActiva,
    decidir: ({ equipo }) => ({
      resultado: undefined,
      cambio: {
        cambios: conNulos(datos, OPCIONALES_EQUIPO) as Partial<Equipo>,
        afectadas: equipo.es_activo !== datos.es_activo ? todosLosMiembros(equipo) : [],
        asignar: datos.es_activo && !equipo.es_activo ? equipo.jugadores_uids : [],
        liberar: !datos.es_activo && equipo.es_activo ? equipo.jugadores_uids : [],
        auditoria: [],
      },
    }),
  });
}

/** Borrado lógico del equipo: sus jugadores quedan libres y el staff pierde el acceso. */
export async function eliminarEquipo(ctx: ContextoEquipo): Promise<void> {
  await transaccionEquipo({
    clubId: ctx.clubId,
    actorUid: ctx.actorUid,
    equipoUid: ctx.equipo.uid,
    temporadaUid: ctx.equipo.temporada_uid,
    esTemporadaActiva: ctx.esTemporadaActiva,
    decidir: ({ equipo }) => ({
      resultado: undefined,
      cambio: {
        cambios: null,
        afectadas: todosLosMiembros(equipo),
        liberar: equipo.jugadores_uids,
        auditoria: [
          {
            accion: 'otro',
            entidad: 'equipo',
            entidad_uid: equipo.uid,
            resumen: `Baja: ${equipo.nombre}`,
          },
        ],
      },
    }),
  });
}

// ---------------------------------------------------------------------------------------
// CU-06: asignar jugadores
// ---------------------------------------------------------------------------------------

export interface AsignarJugadoresParams extends ContextoEquipo {
  estado: EstadoAsignacion;
  /** persona_uid → nombre completo (para el resumen de la auditoría). */
  nombres: Readonly<Record<string, string>>;
}

/**
 * CU-06 «Guardar cambios»: en una transacción comprueba que nadie cambió la plantilla ni
 * asignó en paralelo a los jugadores a otro equipo de la temporada («Conflicto detectado.
 * Recarga los datos»), actualiza el equipo, `persona.equipo_uid` y `miembros` (jugadores y sus
 * familiares) y registra la auditoría, incluidas las excepciones de edad.
 */
export async function asignarJugadores(params: AsignarJugadoresParams): Promise<PlanAsignacion> {
  const plan = planAsignacion(params.estado);
  const nombre = (u: string) => params.nombres[u] ?? u;
  return transaccionEquipo({
    clubId: params.clubId,
    actorUid: params.actorUid,
    equipoUid: params.equipo.uid,
    temporadaUid: params.equipo.temporada_uid,
    esTemporadaActiva: params.esTemporadaActiva,
    personasPrevias: plan.anadidos,
    decidir: ({ equipo, otros, personas }) => {
      const equipoDePersona = params.esTemporadaActiva
        ? Object.fromEntries(plan.anadidos.map((u) => [u, personas.get(u)?.equipo_uid ?? null]))
        : {};
      const conflicto = detectarConflictoAsignacion({
        estado: params.estado,
        equipoActual: equipo,
        otrosEquipos: otros,
        equipoDePersona,
      });
      if (conflicto) throw new AppError('conflict', 'errors.conflict');
      return {
        resultado: plan,
        cambio: {
          cambios: { jugadores_uids: plan.jugadores_uids },
          afectadas: [...plan.anadidos, ...plan.quitados],
          asignar: plan.anadidos,
          liberar: plan.quitados,
          auditoria: [
            {
              accion: 'asignacion_jugadores',
              entidad: 'equipo',
              entidad_uid: equipo.uid,
              resumen: resumenCambios(
                equipo.nombre,
                plan.anadidos.map(nombre),
                plan.quitados.map(nombre),
              ),
            },
            ...plan.excepcionesEdad.map((u) => ({
              accion: 'excepcion_edad' as const,
              entidad: 'persona',
              entidad_uid: u,
              resumen: `${equipo.nombre}: ${nombre(u)}`,
            })),
            ...plan.excepcionesGenero.map((u) => ({
              accion: 'excepcion_genero' as const,
              entidad: 'persona',
              entidad_uid: u,
              resumen: `${equipo.nombre}: ${nombre(u)}`,
            })),
          ],
        },
      };
    },
  });
}

// ---------------------------------------------------------------------------------------
// Asignar staff (misma mecánica; los solapamientos son un aviso previo en la UI)
// ---------------------------------------------------------------------------------------

export interface AsignarStaffParams extends ContextoEquipo {
  original: EstadoStaff;
  actual: EstadoStaff;
  nombres: Readonly<Record<string, string>>;
}

function mismoStaff(
  e: Pick<Equipo, 'entrenador_principal_uid' | 'entrenadores_uids' | 'ayudantes_uids'>,
  s: EstadoStaff,
): boolean {
  const igual = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length && a.every((x) => b.includes(x));
  return (
    (e.entrenador_principal_uid ?? null) === s.entrenador_principal_uid &&
    igual(e.entrenadores_uids, s.entrenadores_uids) &&
    igual(e.ayudantes_uids, s.ayudantes_uids)
  );
}

export async function asignarStaff(params: AsignarStaffParams): Promise<void> {
  const cambios = cambiosStaff(params.original, params.actual);
  const nombre = (u: string) => params.nombres[u] ?? u;
  await transaccionEquipo({
    clubId: params.clubId,
    actorUid: params.actorUid,
    equipoUid: params.equipo.uid,
    temporadaUid: params.equipo.temporada_uid,
    esTemporadaActiva: params.esTemporadaActiva,
    decidir: ({ equipo }) => {
      if (!mismoStaff(equipo, params.original)) throw new AppError('conflict', 'errors.conflict');
      return {
        resultado: undefined,
        cambio: {
          cambios: {
            entrenador_principal_uid: params.actual.entrenador_principal_uid ?? null,
            entrenadores_uids: params.actual.entrenadores_uids,
            ayudantes_uids: params.actual.ayudantes_uids,
          } as Partial<Equipo>,
          afectadas: cambios.afectados,
          auditoria: [
            {
              accion: 'asignacion_staff',
              entidad: 'equipo',
              entidad_uid: equipo.uid,
              resumen: resumenCambios(
                equipo.nombre,
                cambios.anadidos.map(nombre),
                cambios.quitados.map(nombre),
              ),
            },
          ],
        },
      };
    },
  });
}
