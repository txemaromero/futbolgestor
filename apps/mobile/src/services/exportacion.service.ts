import { collection, doc, getDoc, getDocs, where } from 'firebase/firestore';

import {
  CAMPOS_JUGADOR_INCIDENCIA,
  incidenciasDeJugador,
  puedeTenerAsistencia,
  resumenEvento,
  type DatosClubExportacion,
  type DatosExportacion,
  type DatosJugadorExportacion,
} from '../domain/rgpd/exportacion';
import type {
  Asistencia,
  Bienestar,
  BienestarCiclo,
  Club,
  Convocatoria,
  Dispositivo,
  DocumentoMedico,
  Entrenamiento,
  Equipo,
  EstadisticasJugador,
  EventoTipo,
  Incidencia,
  Miembro,
  Notificacion,
  Partido,
  Persona,
  RespuestaConvocatoria,
  Salud,
  Sancion,
  SeguimientoSalud,
  UserProfile,
} from '../models';
import { withFirebaseErrors } from './errors';
import { fromFirestore } from './firestore-mappers';
import { getDb } from '../firebase';
import { getEntity, listEntities } from './firestore-base.service';
import { getDatosPrivados } from './personas.service';
import { paths } from './paths';

/**
 * Exportar mis datos (§14 RGPD, ADR-0068): reúne, con las credenciales del usuario, lo que las
 * reglas le dejan leer sobre sí mismo y sus tutelados. Cada sección se lee por separado: si
 * una falla (permiso o red), queda en `no_disponible` (una vez) y el resto se exporta igual.
 */

const ESTADOS_VISIBLES = ['publicada', 'cerrada', 'cancelada'] as const;
/** Todas las convocatorias: la misma consulta (e índice) que «mis convocatorias», desde 1970. */
const DESDE_SIEMPRE = new Date(0);

type Intentar = <T>(seccion: string, leer: () => Promise<T>, porDefecto: T) => Promise<T>;

function crearIntentar(noDisponible: string[]): Intentar {
  return async (seccion, leer, porDefecto) => {
    try {
      return await leer();
    } catch {
      if (!noDisponible.includes(seccion)) noDisponible.push(seccion);
      return porDefecto;
    }
  };
}

async function leerSubcoleccion<T extends { uid: string }>(ruta: string): Promise<T[]> {
  return withFirebaseErrors(async () => {
    const snap = await getDocs(collection(getDb(), ruta));
    return snap.docs.map((d) => fromFirestore<T>(d.id, d.data()));
  });
}

async function leerPerfil(uid: string): Promise<UserProfile | null> {
  return withFirebaseErrors(async () => {
    const snap = await getDoc(doc(getDb(), paths.user(uid)));
    const data = snap.data();
    return snap.exists() && data ? fromFirestore<UserProfile>(snap.id, data) : null;
  });
}

async function convocatoriasDe(clubId: string, personaUid: string): Promise<Convocatoria[]> {
  const listas = await Promise.all(
    (['jugadores_uids', 'jugadores_externos_uids'] as const).map((campo) =>
      listEntities<Convocatoria>(paths.convocatorias(clubId), [
        where(campo, 'array-contains', personaUid),
        where('estado', 'in', [...ESTADOS_VISIBLES]),
        where('fecha_evento', '>=', DESDE_SIEMPRE),
      ]),
    ),
  );
  const porId = new Map(listas.flat().map((c) => [c.uid, c]));
  return [...porId.values()].sort((a, b) => a.fecha_evento.getTime() - b.fecha_evento.getTime());
}

/** Incidencias del partido en las que aparece el jugador: una consulta por campo (BL-23). */
async function incidenciasDe(
  clubId: string,
  partidoUid: string,
  personaUid: string,
): Promise<Incidencia[]> {
  const listas = await Promise.all(
    CAMPOS_JUGADOR_INCIDENCIA.map((campo) =>
      listEntities<Incidencia>(paths.incidencias(clubId, partidoUid), [
        where(campo, '==', personaUid),
      ]),
    ),
  );
  return incidenciasDeJugador(personaUid, listas.flat());
}

const coleccionDe = (tipo: EventoTipo) => (tipo === 'partido' ? 'partidos' : 'entrenamientos');

async function estadisticasDe(clubId: string, partidoUid: string, personaUid: string) {
  return getEntity<EstadisticasJugador>(
    `${paths.estadisticasJugador(clubId, partidoUid)}/${personaUid}`,
  );
}

/**
 * Entrenamientos y partidos de sus equipos, de cualquier temporada, que no están en sus
 * convocatorias (`cubiertos`: `{tipo}_{eventoUid}`) y con registro suyo en el pase de lista.
 */
async function eventosSinConvocatoria(
  incidenciasPartido: (partidoUid: string) => Promise<Incidencia[]>,
  clubId: string,
  personaUid: string,
  cubiertos: ReadonlySet<string>,
): Promise<DatosJugadorExportacion['eventos']> {
  const equipos = await listEntities<Equipo>(paths.equipos(clubId), [
    where('jugadores_uids', 'array-contains', personaUid),
  ]);
  const listas = await Promise.all(
    equipos.flatMap((equipo) => {
      const filtro = [where('equipo_uid', '==', equipo.uid)];
      return [
        listEntities<Entrenamiento>(paths.entrenamientos(clubId), filtro).then((l) =>
          l.map((evento) => ({ tipo: 'entrenamiento' as const, evento })),
        ),
        listEntities<Partido>(paths.partidos(clubId), filtro).then((l) =>
          l.map((evento) => ({ tipo: 'partido' as const, evento })),
        ),
      ];
    }),
  );
  const candidatos = listas
    .flat()
    .filter(
      ({ tipo, evento }) =>
        !cubiertos.has(`${tipo}_${evento.uid}`) && puedeTenerAsistencia(evento, personaUid),
    );
  const filas = await Promise.all(
    candidatos.map(async ({ tipo, evento }) => {
      const [asistencia, estadisticas] = await Promise.all([
        getEntity<Asistencia>(
          `${paths.asistencia(clubId, coleccionDe(tipo), evento.uid)}/${personaUid}`,
        ),
        tipo === 'partido' ? estadisticasDe(clubId, evento.uid, personaUid) : null,
      ]);
      if (!asistencia) return null;
      const propias =
        tipo === 'partido' && asistencia.estado === 'presente'
          ? await incidenciasPartido(evento.uid)
          : [];
      return {
        evento: resumenEvento(tipo, evento),
        asistencia,
        estadisticas,
        incidencias: propias,
      };
    }),
  );
  return filas
    .filter((f) => f !== null)
    .sort((a, b) => a.evento.fecha_inicio.getTime() - b.evento.fecha_inicio.getTime());
}

async function datosJugador(
  intentar: Intentar,
  clubId: string,
  personaUid: string,
  completo: boolean,
): Promise<DatosJugadorExportacion> {
  const seccion = (nombre: string) => `${clubId}/${personaUid}/${nombre}`;
  const [persona, privado] = await Promise.all([
    intentar(seccion('persona'), () => getEntity<Persona>(paths.persona(clubId, personaUid)), null),
    intentar(seccion('privado'), () => getDatosPrivados(clubId, personaUid), null),
  ]);
  const vacio = {
    persona_uid: personaUid,
    persona,
    privado,
    bienestar: [],
    salud: [],
    sanciones: [],
    documentos_medicos: [],
    convocatorias: [],
    eventos: [],
  };
  if (!completo) return vacio;

  /** Si no se pueden leer, el apartado `incidencias_partido` queda en `no_disponible`. */
  const incidenciasPartido = (partidoUid: string) =>
    intentar(
      seccion('incidencias_partido'),
      () => incidenciasDe(clubId, partidoUid, personaUid),
      [],
    );

  const delJugador = [where('jugador_uid', '==', personaUid)];
  const leerConvocatorias = intentar(
    seccion('convocatorias'),
    async () => {
      const lista = await convocatoriasDe(clubId, personaUid);
      return Promise.all(
        lista.map(async (convocatoria) => {
          const tipo = coleccionDe(convocatoria.evento_tipo);
          const [respuesta, asistencia, estadisticas] = await Promise.all([
            getEntity<RespuestaConvocatoria>(
              `${paths.respuestas(clubId, convocatoria.uid)}/${personaUid}`,
            ),
            getEntity<Asistencia>(
              `${paths.asistencia(clubId, tipo, convocatoria.evento_uid)}/${personaUid}`,
            ),
            tipo === 'partidos'
              ? estadisticasDe(clubId, convocatoria.evento_uid, personaUid)
              : Promise.resolve(null),
          ]);
          const propias =
            tipo === 'partidos' && asistencia?.estado === 'presente'
              ? await incidenciasPartido(convocatoria.evento_uid)
              : [];
          return { convocatoria, respuesta, asistencia, estadisticas, incidencias: propias };
        }),
      );
    },
    [],
  );
  const [bienestar, salud, sanciones, documentos, convocatorias, eventos] = await Promise.all([
    intentar(
      seccion('bienestar'),
      async () => {
        const formularios = await listEntities<Bienestar>(paths.bienestar(clubId), delJugador);
        return Promise.all(
          formularios.map(async (formulario) => ({
            formulario,
            ciclo:
              formulario.fase === 'pre'
                ? await getEntity<BienestarCiclo>(paths.bienestarCiclo(clubId, formulario.uid))
                : null,
          })),
        );
      },
      [],
    ),
    intentar(
      seccion('salud'),
      async () => {
        const incidencias = await listEntities<Salud>(paths.salud(clubId), delJugador);
        return Promise.all(
          incidencias.map(async (incidencia) => ({
            incidencia,
            seguimiento: await listEntities<SeguimientoSalud>(
              paths.seguimiento(clubId, incidencia.uid),
            ),
          })),
        );
      },
      [],
    ),
    intentar(
      seccion('sanciones'),
      () => listEntities<Sancion>(paths.sanciones(clubId), delJugador),
      [],
    ),
    intentar(
      seccion('documentos_medicos'),
      () => listEntities<DocumentoMedico>(paths.documentosMedicos(clubId), delJugador),
      [],
    ),
    leerConvocatorias,
    leerConvocatorias.then((lista) =>
      intentar(
        seccion('eventos'),
        () =>
          eventosSinConvocatoria(
            incidenciasPartido,
            clubId,
            personaUid,
            new Set(lista.map((c) => `${c.convocatoria.evento_tipo}_${c.convocatoria.evento_uid}`)),
          ),
        [],
      ),
    ),
  ]);
  return {
    ...vacio,
    bienestar,
    salud,
    sanciones,
    documentos_medicos: documentos,
    convocatorias,
    eventos,
  };
}

async function datosClub(
  intentar: Intentar,
  uid: string,
  clubId: string,
): Promise<DatosClubExportacion> {
  const [club, miembro] = await Promise.all([
    intentar(`${clubId}/club`, () => getEntity<Club>(paths.club(clubId)), null),
    intentar(`${clubId}/miembro`, () => getEntity<Miembro>(paths.miembro(clubId, uid)), null),
  ]);
  const base = { club_uid: clubId, club: club ? { nombre: club.nombre } : null, miembro };
  if (!miembro || miembro.estado !== 'activo') return { ...base, propio: null, tutelados: [] };
  const [propio, tutelados] = await Promise.all([
    datosJugador(intentar, clubId, miembro.persona_uid, miembro.roles.includes('jugador')),
    Promise.all(
      [...new Set(miembro.jugadores_tutelados)]
        .filter((p) => p !== miembro.persona_uid)
        .map((p) => datosJugador(intentar, clubId, p, true)),
    ),
  ]);
  return { ...base, propio, tutelados };
}

export async function recopilarMisDatos(uid: string): Promise<DatosExportacion> {
  const noDisponible: string[] = [];
  const intentar = crearIntentar(noDisponible);
  const [perfil, dispositivos, notificaciones] = await Promise.all([
    intentar('perfil', () => leerPerfil(uid), null),
    intentar(
      'dispositivos',
      () => leerSubcoleccion<Dispositivo>(paths.dispositivos(uid)),
      [] as Dispositivo[],
    ),
    intentar(
      'notificaciones',
      () => leerSubcoleccion<Notificacion>(paths.notificaciones(uid)),
      [] as Notificacion[],
    ),
  ]);
  const clubs = await Promise.all(
    [...new Set(perfil?.club_ids ?? [])].map((c) => datosClub(intentar, uid, c)),
  );
  return { perfil, dispositivos, notificaciones, clubs, no_disponible: noDisponible };
}
