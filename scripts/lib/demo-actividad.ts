/**
 * Actividad demo para las estadísticas (§16, Fase 8): datos puros y deterministas que
 * `backfill-demo-activity` escribe encima del Club Demo. En los últimos `dias` antes del
 * calendario del seed genera, para un equipo:
 *
 * - entrenamientos finalizados con su pase de lista (subcolección + `asistencia_resumen`);
 * - partidos de los sábados con convocatoria cerrada y respuestas, alineación, incidencias,
 *   asistencia, acta cerrada, `estadisticas_jugador` y sanciones calculadas con el dominio de la
 *   app (como el cierre de acta). En el equipo demo, el último sábado es el partido del seed, así
 *   que hay 4 partidos jugados en 30 días;
 * - formularios de bienestar pre y post (no todos: hay pendientes);
 * - una lesión en seguimiento (en el equipo demo, la del seed).
 *
 * Los perfiles de jugador hacen que las estadísticas tengan de todo: jugador1 asiste casi
 * siempre y está bien; jugador2 falta (alerta de asistencia baja); el 3.º acumula fatiga
 * (Hooper alto); el 5.º está lesionado.
 */
import { sistemasPredefinidos } from '../../apps/mobile/src/domain/coordinador/sistemas';
import { claveAgenda } from '../../apps/mobile/src/domain/eventos/evento';
import { bienestarId } from '../../apps/mobile/src/domain/ids';
import { inicioDelDia, intervaloPartido, sumarDias } from '../../apps/mobile/src/domain/intervalos';
import { estadisticasPartido, jugaron } from '../../apps/mobile/src/domain/partido/estadisticas';
import { marcador, type IncidenciaPartido } from '../../apps/mobile/src/domain/partido/incidencias';
import {
  amarillasComputables,
  descuentosSanciones,
  idSancion,
  sancionesDelPartido,
} from '../../apps/mobile/src/domain/partido/sanciones';
import type {
  EntradaAlineacion,
  EstadoAsistencia,
  EventoTipo,
  Modalidad,
  MotivoAusencia,
} from '../../apps/mobile/src/models';
import {
  DEMO_CLUB_ID,
  DEMO_TEAM_ID,
  HORARIOS,
  semanasCalendario,
  ymd,
  type DocData,
  type HorarioDemo,
} from './demo-dataset';

export const DIAS_ACTIVIDAD_DEMO = 30;
/** Partidos jugados en la ventana (en el equipo demo, contando el del seed). */
export const PARTIDOS_DEMO = 4;

const HORARIO_POR_DEFECTO: HorarioDemo = {
  dias: [1, 3],
  hora: [18, 0],
  campo: 'campo-1',
  partido: { hora: [10, 0], local: true, rivales: [] },
};
const RIVALES = ['CD Ribera', 'UD Norte', 'Atlético Sur', 'CF Vega', 'SD Robledo', 'CD Pinar'];
const SISTEMA: Record<Modalidad, string> = {
  F11: 'predef-f11-1-4-3-3',
  F8: 'predef-f8-1-3-3-1',
  F7: 'predef-f7-1-3-2-1',
  FS: 'predef-f7-1-3-2-1',
};
const MINUTOS_PARTE: Record<Modalidad, number> = { F11: 45, F8: 30, F7: 25, FS: 20 };

/** Pseudoaleatorio determinista en [0, 1) (mulberry32). */
function azar(semilla: number): number {
  let t = (semilla + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const semilla = (i: number, k: number, extra = 0) => i * 7919 + k * 104_729 + extra * 1_299_709;
const entre = (min: number, max: number, r: number) => min + Math.floor(r * (max - min + 1));
const limitar = (v: number) => Math.max(0, Math.min(10, v));

function req<T>(valor: T | undefined | null, que: string): T {
  if (valor === undefined || valor === null) throw new Error(`Falta ${que} en el dataset demo`);
  return valor;
}

/** Perfil de bienestar por jugador (índice en la plantilla). */
function perfil(i: number) {
  if (i === 0) return { asiste: 0.95, sueno: 8, estres: 2, fatiga: 3, dolor: 2 };
  if (i === 1) return { asiste: 0.4, sueno: 6, estres: 4, fatiga: 5, dolor: 4 };
  if (i === 2) return { asiste: 0.85, sueno: 4, estres: 6, fatiga: 7, dolor: 6 };
  return { asiste: 0.8 + (i % 3) * 0.05, sueno: 7, estres: 3, fatiga: 4, dolor: 3 };
}

export interface OpcionesActividad {
  now: Date;
  equipoUid?: string;
  dias?: number;
}

export interface ActividadDemo {
  docs: Record<string, DocData>;
  resumen: {
    entrenamientos: number;
    partidos: number;
    bienestar: number;
    sanciones: number;
  };
}

/**
 * Actividad de un equipo del Club Demo. `base` son los documentos del seed
 * (`buildDemoDataset(now).docs`), de donde salen la plantilla, el staff, la modalidad, la
 * temporada y el partido jugado del seed.
 */
export function actividadDemo(
  base: Readonly<Record<string, DocData>>,
  opciones: OpcionesActividad,
): ActividadDemo {
  const c = DEMO_CLUB_ID;
  const ruta = (rel: string) => `clubs/${c}/${rel}`;
  const equipoUid = opciones.equipoUid ?? DEMO_TEAM_ID;
  const dias = opciones.dias ?? DIAS_ACTIVIDAD_DEMO;
  const now = opciones.now;
  const equipo = req(base[ruta(`equipos/${equipoUid}`)], `el equipo ${equipoUid}`);
  const jugadores = equipo.jugadores_uids as string[];
  const entrenador = req(equipo.entrenador_principal_uid as string | undefined, 'el entrenador');
  const categoria = req(base[ruta(`categorias/${equipo.categoria_uid as string}`)], 'la categoría');
  const modalidad = categoria.modalidad as Modalidad;
  const temporadaUid = equipo.temporada_uid as string;
  const temporada = req(base[ruta(`temporadas/${temporadaUid}`)], 'la temporada') as {
    fecha_inicio: Date;
    fecha_fin: Date;
  };
  const config = req(base[`clubs/${c}`], 'el club').configuracion as {
    amarillas_para_sancion: number;
    partidos_sancion_roja: number;
  };
  const horario = HORARIOS[equipoUid] ?? HORARIO_POR_DEFECTO;
  const sistema = req(
    sistemasPredefinidos().find((s) => s.id === SISTEMA[modalidad]),
    SISTEMA[modalidad],
  ).data;
  const configuracion = { partes: 2, minutos_por_parte: MINUTOS_PARTE[modalidad] };
  const a: DocData = {
    creado_en: now,
    creado_por: 'seed',
    actualizado_en: now,
    actualizado_por: 'seed',
    eliminado_en: null,
    eliminado_por: null,
  };

  // Ventana: los `dias` anteriores al primer día del calendario del seed (hoy, si está dentro
  // de la temporada). El partido jugado del seed es el sábado anterior a su primer lunes.
  const { desde: hoy, lunes, inicioTemporada } = semanasCalendario(now, temporada);
  const inicio = sumarDias(hoy, -dias);
  const sabadoSeed = sumarDias(lunes, -2);
  const primerSabado = sumarDias(sabadoSeed, -7 * (PARTIDOS_DEMO - 1));
  const lesionado = req(jugadores[4], 'el 5.º jugador');
  const lesionDesde = sumarDias(inicioDelDia(now), -10);
  const docs: Record<string, DocData> = {};
  const resumen = { entrenamientos: 0, partidos: 0, bienestar: 0, sanciones: 0 };

  const enLesion = (jugador: string, fecha: Date) =>
    jugador === lesionado && fecha.getTime() >= lesionDesde.getTime();

  function asistenciaDe(
    i: number,
    k: number,
    jugador: string,
    fecha: Date,
  ): { estado: EstadoAsistencia; motivo?: MotivoAusencia } {
    if (enLesion(jugador, fecha)) return { estado: 'justificado', motivo: 'lesion' };
    const r = azar(semilla(i, k));
    if (r < perfil(i).asiste) return { estado: 'presente' };
    if (r > 0.97) return { estado: 'ausente', motivo: 'sin_justificar' };
    return (i + k) % 2 === 0
      ? { estado: 'justificado', motivo: 'estudios' }
      : { estado: 'ausente', motivo: 'enfermedad' };
  }

  function bienestar(
    tipo: EventoTipo,
    eventoUid: string,
    fecha: Date,
    k: number,
    presentes: readonly string[],
    duracion: (jugador: string) => number,
  ): void {
    for (const jugador of presentes) {
      const i = jugadores.indexOf(jugador);
      const p = perfil(Math.max(0, i));
      const base = {
        jugador_uid: jugador,
        equipo_uid: equipoUid,
        evento_tipo: tipo,
        evento_uid: eventoUid,
        fecha,
        ...a,
      };
      if (azar(semilla(i, k, 1)) < 0.85) {
        const v = (x: number, extra: number) =>
          limitar(x + entre(-1, 1, azar(semilla(i, k, extra))));
        docs[ruta(`bienestar/${bienestarId(eventoUid, jugador, 'pre')}`)] = {
          ...base,
          fase: 'pre',
          calidad_sueno: v(p.sueno, 4),
          horas_sueno: 7 + entre(0, 2, azar(semilla(i, k, 5))),
          estres: v(p.estres, 6),
          fatiga: v(p.fatiga, 7),
          dolor_muscular: v(p.dolor, 8),
        };
        resumen.bienestar++;
      }
      const minutos = duracion(jugador);
      if (minutos > 0 && azar(semilla(i, k, 2)) < 0.8) {
        docs[ruta(`bienestar/${bienestarId(eventoUid, jugador, 'post')}`)] = {
          ...base,
          fase: 'post',
          rpe: entre(4, 8, azar(semilla(i, k, 9))),
          duracion_min: minutos,
          recuperacion_percibida: entre(5, 9, azar(semilla(i, k, 10))),
        };
        resumen.bienestar++;
      }
    }
  }

  function agenda(tipo: EventoTipo, uid: string, desde: Date, hasta: Date, recursos: string[]) {
    docs[ruta(`agenda/${claveAgenda(tipo, uid)}`)] = {
      evento_tipo: tipo,
      evento_uid: uid,
      equipo_uid: equipoUid,
      temporada_uid: temporadaUid,
      fecha_inicio: desde,
      fecha_fin: hasta,
      recurso_uids: recursos,
      cancelado: false,
      ...a,
    };
  }

  // Sanciones de los partidos generados, en orden: amarillas previas y sanciones vigentes.
  const amarillasPrevias = new Map<string, number>();
  const vigentes: {
    uid: string;
    jugador_uid: string;
    motivo: string;
    partidos_restantes: number;
    origen_partido_uid: string;
  }[] = [];

  let k = 0;
  let m = 0;
  for (let dia = inicio; dia.getTime() < hoy.getTime(); dia = sumarDias(dia, 1)) {
    k++;
    if (dia.getTime() < inicioTemporada.getTime()) continue;
    const semana = (dia.getDay() + 6) % 7;

    if (horario.dias.includes(semana)) {
      const id = `ent-${equipoUid}-${ymd(dia)}`;
      const desde = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), ...horario.hora);
      const hasta = new Date(desde.getTime() + 90 * 60_000);
      const resumenLista: Record<string, EstadoAsistencia> = {};
      jugadores.forEach((jugador, i) => {
        const r = asistenciaDe(i, k, jugador, dia);
        resumenLista[jugador] = r.estado;
        docs[ruta(`entrenamientos/${id}/asistencia/${jugador}`)] = {
          equipo_uid: equipoUid,
          estado: r.estado,
          ...(r.motivo ? { motivo: r.motivo } : {}),
          registrado_por: entrenador,
          registrado_en: new Date(desde.getTime() + 5 * 60_000),
          ...a,
        };
      });
      docs[ruta(`entrenamientos/${id}`)] = {
        equipo_uid: equipoUid,
        temporada_uid: temporadaUid,
        fecha_inicio: desde,
        fecha_fin: hasta,
        lugar: 'Ciudad deportiva',
        recurso_uids: [horario.campo],
        titulo: semana === horario.dias[0] ? 'Técnica y rondos' : 'Táctica y partido reducido',
        estado: 'finalizado',
        asistencia_registrada_en: new Date(desde.getTime() + 5 * 60_000),
        asistencia_registrada_por: entrenador,
        asistencia_resumen: resumenLista,
        ...a,
      };
      agenda('entrenamiento', id, desde, hasta, [horario.campo]);
      const presentes = jugadores.filter((j) => resumenLista[j] === 'presente');
      bienestar('entrenamiento', id, desde, k, presentes, () => 90);
      resumen.entrenamientos++;
    }

    // Partidos: los 4 últimos sábados hasta el del seed (en el equipo demo, ese es el del seed).
    if (semana !== 5 || dia.getTime() < primerSabado.getTime()) continue;
    if (dia.getTime() > sabadoSeed.getTime()) continue;
    if (equipoUid === DEMO_TEAM_ID && dia.getTime() === sabadoSeed.getTime()) {
      // El partido jugado del seed: solo sus formularios de bienestar.
      const id = `par-${equipoUid}-${ymd(dia)}`;
      const jugado = base[ruta(`partidos/${id}`)];
      if (jugado) {
        const alineacion = jugado.alineacion as EntradaAlineacion[];
        const minutos = (j: string) =>
          (base[ruta(`partidos/${id}/estadisticas_jugador/${j}`)]?.minutos as number) ?? 0;
        bienestar(
          'partido',
          id,
          jugado.fecha_inicio as Date,
          k,
          alineacion.map((x) => x.jugador_uid),
          minutos,
        );
      }
      continue;
    }
    partido(dia, k, m++);
  }

  function partido(dia: Date, kk: number, mm: number): void {
    const id = `par-${equipoUid}-${ymd(dia)}`;
    const convId = `partido_${id}`;
    const desde = new Date(
      dia.getFullYear(),
      dia.getMonth(),
      dia.getDate(),
      ...horario.partido.hora,
    );
    const mpp = configuracion.minutos_por_parte;
    const total = mpp * 2;
    const t = (min: number, parte: number) =>
      new Date(desde.getTime() + (min + (parte === 2 ? 15 : 0)) * 60_000);
    const rival = req(RIVALES[mm % RIVALES.length], 'un rival');

    // Convocatoria cerrada: todos menos el lesionado; algunos no pueden.
    const llamados = jugadores.filter((j) => !enLesion(j, dia));
    const respuestas = llamados.map((jugador) => {
      const i = jugadores.indexOf(jugador);
      const r = azar(semilla(i, kk, 3));
      const motivo: MotivoAusencia | null =
        r < 0.1 ? ((['estudios', 'enfermedad', 'permiso'] as const)[i % 3] ?? 'otro') : null;
      return { jugador, i, motivo };
    });
    docs[ruta(`convocatorias/${convId}`)] = {
      evento_tipo: 'partido',
      evento_uid: id,
      equipo_uid: equipoUid,
      temporada_uid: temporadaUid,
      titulo: rival,
      mensaje: 'Concentración 45 min antes con las dos equipaciones.',
      fecha_evento: desde,
      lugar: 'Ciudad deportiva',
      estado: 'cerrada',
      jugadores_uids: llamados,
      jugadores_externos_uids: [],
      cierre_respuestas_en: desde,
      publicada_en: sumarDias(desde, -4),
      notificacion_fallida_uids: [],
      ...a,
    };
    for (const r of respuestas) {
      docs[ruta(`convocatorias/${convId}/respuestas/${r.jugador}`)] = {
        equipo_uid: equipoUid,
        jugador_uid: r.jugador,
        estado: r.motivo ? 'rechazada' : 'confirmada',
        ...(r.motivo ? { motivo: r.motivo } : {}),
        respondido_por: r.jugador,
        respondido_en: sumarDias(desde, -2),
        ...a,
      };
    }

    // Alineación: los que confirman, con titulares que rotan cada partido.
    const confirmados = respuestas.filter((r) => !r.motivo);
    const n = sistema.num_jugadores;
    const inicioRotacion = (mm * 2) % confirmados.length;
    const rotados = [...confirmados.slice(inicioRotacion), ...confirmados.slice(0, inicioRotacion)];
    const alineacion: EntradaAlineacion[] = rotados.map((r, j) => ({
      jugador_uid: r.jugador,
      numero_camiseta: r.i + 1,
      posicion: req(sistema.posiciones[j % n], `puesto ${j % n}`).posicion,
      es_titular: j < n,
      orden: j < n ? j : j - n,
    }));
    const titulares = alineacion.filter((x) => x.es_titular).map((x) => x.jugador_uid);
    const reservas = alineacion.filter((x) => !x.es_titular).map((x) => x.jugador_uid);
    const puesto = (j: number) => req(titulares[j], `titular ${j}`);

    // Incidencias: partes, goles (delanteros y asistencias del centro del campo), una amarilla
    // en la primera parte y un cambio en la segunda (sale un defensa).
    type Inc = Pick<IncidenciaPartido, 'uid' | 'tipo' | 'parte' | 'minuto' | 'registrado_en'> &
      Partial<IncidenciaPartido>;
    const crudas: Inc[] = [
      { uid: 'inicio-parte-1', tipo: 'inicio_parte', parte: 1, minuto: 0, registrado_en: t(0, 1) },
      {
        uid: 'fin-parte-1',
        tipo: 'fin_parte',
        parte: 1,
        minuto: mpp,
        minuto_anadido: 1,
        registrado_en: t(mpp + 1, 1),
      },
      {
        uid: 'inicio-parte-2',
        tipo: 'inicio_parte',
        parte: 2,
        minuto: mpp,
        registrado_en: t(mpp, 2),
      },
      {
        uid: 'fin-parte-2',
        tipo: 'fin_parte',
        parte: 2,
        minuto: total,
        minuto_anadido: 2,
        registrado_en: t(total + 2, 2),
      },
    ];
    const propios = entre(0, 3, azar(semilla(mm, kk, 11)));
    const contrarios = entre(0, 2, azar(semilla(mm, kk, 12)));
    for (let g = 0; g < propios + contrarios; g++) {
      const minuto = entre(3, total - 3, azar(semilla(mm, g, 13)));
      const parte = minuto <= mpp ? 1 : 2;
      const propio = g < propios;
      crudas.push({
        uid: `gol-${g + 1}`,
        tipo: 'gol',
        equipo: propio ? 'propio' : 'rival',
        parte,
        minuto,
        registrado_en: t(minuto, parte),
        ...(propio
          ? { jugador_uid: puesto(n - 1 - (g % 3)), asistencia_uid: puesto(n - 4) }
          : { dorsal_rival: entre(2, 11, azar(semilla(mm, g, 14))) }),
      });
    }
    const amonestado = puesto(2 + (mm % (n - 5)));
    const minutoAmarilla = entre(10, mpp - 2, azar(semilla(mm, kk, 15)));
    crudas.push({
      uid: 'amarilla-1',
      tipo: 'amarilla',
      parte: 1,
      minuto: minutoAmarilla,
      registrado_en: t(minutoAmarilla, 1),
      jugador_uid: amonestado,
    });
    const entra = reservas[0];
    if (entra) {
      const minutoCambio = mpp + entre(10, mpp - 5, azar(semilla(mm, kk, 16)));
      crudas.push({
        uid: 'cambio-1',
        tipo: 'sustitucion',
        parte: 2,
        minuto: minutoCambio,
        registrado_en: t(minutoCambio, 2),
        sale_uid: puesto(1),
        entra_uid: entra,
      });
    }
    const incidencias: IncidenciaPartido[] = crudas.map((i) => ({
      equipo: 'propio',
      minuto_anadido: 0,
      anulada: false,
      ...i,
    }));
    const convocados = alineacion.map((x) => x.jugador_uid);
    const stats = estadisticasPartido({ alineacion, incidencias, convocados, configuracion });

    // Sanciones como al cerrar el acta: descuentos de las vigentes y nuevas del partido.
    const pisaron = jugaron(alineacion, incidencias);
    for (const d of descuentosSanciones(vigentes, pisaron, id)) {
      const s = vigentes.find((x) => x.uid === d.uid);
      if (s) s.partidos_restantes = d.partidos_restantes;
    }
    for (const s of sancionesDelPartido(stats, amarillasPrevias, config)) {
      vigentes.push({ ...s, uid: idSancion(id, s.jugador_uid, s.motivo), origen_partido_uid: id });
    }
    for (const e of stats) {
      amarillasPrevias.set(
        e.jugador_uid,
        (amarillasPrevias.get(e.jugador_uid) ?? 0) + amarillasComputables(e),
      );
    }

    const resumenLista: Record<string, EstadoAsistencia> = {};
    for (const r of respuestas) {
      const estado: EstadoAsistencia = r.motivo ? 'justificado' : 'presente';
      resumenLista[r.jugador] = estado;
      docs[ruta(`partidos/${id}/asistencia/${r.jugador}`)] = {
        equipo_uid: equipoUid,
        estado,
        ...(r.motivo ? { motivo: r.motivo } : {}),
        registrado_por: entrenador,
        registrado_en: t(-30, 1),
        ...a,
      };
    }
    const resultado = marcador(incidencias);
    const recursos = horario.partido.local ? [horario.campo] : [];
    docs[ruta(`partidos/${id}`)] = {
      equipo_uid: equipoUid,
      temporada_uid: temporadaUid,
      rival,
      condicion: horario.partido.local ? 'local' : 'visitante',
      fecha_inicio: desde,
      hora_concentracion: t(-45, 1),
      lugar: horario.partido.local ? 'Ciudad deportiva' : 'Campo del rival',
      recurso_uids: recursos,
      competicion: 'liga',
      jornada: 5 + mm,
      configuracion,
      estado: 'finalizado',
      parte_actual: 2,
      reloj: { parte_iniciada_en: t(mpp, 2), pausado_desde: t(total + 2, 2), segundos_pausados: 0 },
      marcador: resultado,
      sistema_juego_uid: SISTEMA[modalidad],
      alineacion,
      convocatoria_uid: convId,
      asistencia_validada: true,
      asistencia_resumen: resumenLista,
      acta_cerrada: true,
      acta_cerrada_en: t(total + 10, 2),
      acta_cerrada_por: entrenador,
      ...a,
    };
    agenda(
      'partido',
      id,
      desde,
      intervaloPartido({ fecha_inicio: desde, configuracion }).fin,
      recursos,
    );
    docs[ruta(`auditoria/seed-acta-${id}`)] = {
      actor_uid: 'demo-entrenador',
      accion: 'cierre_acta',
      entidad: 'partido',
      entidad_uid: id,
      resumen: `${rival}: ${resultado.propio}-${resultado.rival}`,
      timestamp: t(total + 10, 2),
    };
    for (const { uid, ...inc } of incidencias) {
      docs[ruta(`partidos/${id}/incidencias/${uid}`)] = {
        ...Object.fromEntries(Object.entries(inc).filter(([, v]) => v !== undefined)),
        equipo_uid: equipoUid,
        registrado_por: entrenador,
        ...a,
      };
    }
    for (const e of stats) {
      docs[ruta(`partidos/${id}/estadisticas_jugador/${e.jugador_uid}`)] = {
        ...e,
        equipo_uid: equipoUid,
        ...a,
      };
    }
    const minutosDe = new Map(stats.map((e) => [e.jugador_uid, e.minutos]));
    bienestar(
      'partido',
      id,
      desde,
      kk,
      respuestas.filter((r) => !r.motivo).map((r) => r.jugador),
      (j) => minutosDe.get(j) ?? 0,
    );
    resumen.partidos++;
  }

  for (const s of vigentes) {
    const { uid, ...datos } = s;
    docs[ruta(`sanciones/${uid}`)] = { ...datos, equipo_uid: equipoUid, ...a };
    resumen.sanciones++;
  }

  // La lesión en seguimiento: la del seed en el equipo demo; en los demás, una nueva.
  if (equipoUid !== DEMO_TEAM_ID) {
    const id = `lesion-demo-${equipoUid}`;
    docs[ruta(`salud/${id}`)] = {
      jugador_uid: lesionado,
      equipo_uid: equipoUid,
      tipo: 'lesion',
      zona: 'tobillo_izq', // código de la lista de zonas (BL-15)
      gravedad: 'moderada',
      descripcion: 'Esguince en un apoyo durante el entrenamiento.',
      fecha_inicio: lesionDesde,
      fecha_alta_prevista: sumarDias(inicioDelDia(now), 10),
      estado: 'en_recuperacion',
      reportado_por: entrenador,
      revisada: true,
      ...a,
    };
    // Resumen de disponibilidad (BL-14): lo mantiene una función; el backfill no la ejecuta.
    docs[ruta(`disponibilidad/${lesionado}`)] = {
      jugador_uid: lesionado,
      lesion_activa: true,
      actualizado_en: now,
    };
    [
      { id: 'seg-1', dias: -8, nota: 'Reposo, hielo y vendaje', progreso_pct: 25 },
      { id: 'seg-2', dias: -3, nota: 'Propiocepción y carrera continua', progreso_pct: 60 },
    ].forEach((sg) => {
      docs[ruta(`salud/${id}/seguimiento/${sg.id}`)] = {
        fecha: sumarDias(inicioDelDia(now), sg.dias),
        nota: sg.nota,
        progreso_pct: sg.progreso_pct,
        registrado_por: entrenador,
        ...a,
      };
    });
  }

  return { docs, resumen };
}
