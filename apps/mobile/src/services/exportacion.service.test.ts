import { getDoc, getDocs } from 'firebase/firestore';
import { describe, expect, it, vi } from 'vitest';

import type { MockQuery } from '../../test/mocks/firebase-firestore';
import { useStore, type Store } from '../../test/utils/firestoreStore';
import { resumirExportacion } from '../domain/rgpd/exportacion';
import { recopilarMisDatos } from './exportacion.service';

const C = 'clubs/club-a';
const fecha = new Date(2026, 2, 10, 18);

/** Ana es jugadora (p-ana) y tutora de p-hijo; también es miembro bloqueado de club-b. */
const base: Store = {
  'users/u-1': { email: 'ana@test.local', nombre: 'Ana', club_ids: ['club-a', 'club-b'] },
  'users/u-1/dispositivos/tok-1': {
    expo_push_token: 'ExponentPushToken[secreto]',
    plataforma: 'android',
    actualizado_en: fecha,
  },
  'users/u-1/notificaciones/n-1': {
    club_uid: 'club-a',
    tipo: 'convocatoria_publicada',
    leida: false,
  },
  [C]: { nombre: 'Club A' },
  [`${C}/miembros/u-1`]: {
    persona_uid: 'p-ana',
    roles: ['jugador', 'familiar'],
    estado: 'activo',
    jugadores_tutelados: ['p-hijo'],
  },
  [`${C}/personas/p-ana`]: { nombre: 'Ana', eliminado_en: null },
  [`${C}/personas/p-ana/privado/datos`]: { fecha_nacimiento: fecha, eliminado_en: null },
  [`${C}/personas/p-hijo`]: { nombre: 'Leo', eliminado_en: null },
  [`${C}/bienestar/e1_p-ana_pre`]: { jugador_uid: 'p-ana', fase: 'pre', fatiga: 3 },
  [`${C}/bienestar/e1_p-ana_pre/privado/ciclo`]: { jugador_uid: 'p-ana', fase_menstrual: 'lutea' },
  [`${C}/bienestar/e1_p-ana_post`]: { jugador_uid: 'p-ana', fase: 'post', rpe: 6 },
  [`${C}/bienestar/e1_p-otra_pre`]: { jugador_uid: 'p-otra', fase: 'pre' },
  [`${C}/salud/s-1`]: { jugador_uid: 'p-hijo', tipo: 'lesion' },
  [`${C}/salud/s-1/seguimiento/g-1`]: { nota: 'Mejor', progreso_pct: 50 },
  [`${C}/sanciones/san-1`]: { jugador_uid: 'p-ana', partidos_restantes: 1 },
  [`${C}/documentos_medicos/d-1`]: { jugador_uid: 'p-hijo', nombre: 'Reconocimiento' },
  [`${C}/convocatorias/partido_m1`]: {
    evento_tipo: 'partido',
    evento_uid: 'm1',
    estado: 'publicada',
    fecha_evento: fecha,
    jugadores_uids: ['p-ana'],
    jugadores_externos_uids: [],
  },
  [`${C}/convocatorias/partido_m1/respuestas/p-ana`]: { estado: 'confirmada' },
  [`${C}/partidos/m1/asistencia/p-ana`]: { estado: 'presente' },
  [`${C}/partidos/m1/estadisticas_jugador/p-ana`]: { goles: 1, minutos: 60 },
  'clubs/club-b': { nombre: 'Club B' },
  'clubs/club-b/miembros/u-1': {
    persona_uid: 'p-b',
    roles: ['jugador'],
    estado: 'bloqueado',
    jugadores_tutelados: [],
  },
};

/**
 * BL-23: Ana juega en eq-1 (esta temporada) y jugó con Leo en eq-old (la anterior). Hay
 * entrenamientos y un partido sin convocatoria, y las incidencias de los partidos.
 */
const conEventos: Store = {
  ...base,
  [`${C}/equipos/eq-1`]: { nombre: 'Infantil A', jugadores_uids: ['p-ana'] },
  [`${C}/equipos/eq-old`]: { nombre: 'Alevín A', jugadores_uids: ['p-ana', 'p-hijo'] },
  [`${C}/equipos/eq-otro`]: { nombre: 'Cadete', jugadores_uids: ['p-otro'] },
  // Con su registro en el pase de lista (sin convocatoria): sale con su asistencia.
  [`${C}/entrenamientos/t1`]: {
    equipo_uid: 'eq-1',
    fecha_inicio: new Date(2026, 2, 12),
    estado: 'finalizado',
    asistencia_resumen: { 'p-ana': 'justificado', 'p-otro': 'presente' },
  },
  [`${C}/entrenamientos/t1/asistencia/p-ana`]: { estado: 'justificado', motivo: 'estudios' },
  // Sin ella en el pase de lista: ni se busca su asistencia.
  [`${C}/entrenamientos/t2`]: {
    equipo_uid: 'eq-1',
    fecha_inicio: new Date(2026, 2, 14),
    asistencia_resumen: { 'p-otro': 'presente' },
  },
  // Partido sin convocatoria de la temporada anterior, sin resumen (anterior a ADR-0055).
  [`${C}/partidos/m2`]: {
    equipo_uid: 'eq-old',
    fecha_inicio: new Date(2025, 4, 3),
    rival: 'CD Rival',
    estado: 'finalizado',
    asistencia_validada: true,
    alineacion: [{ jugador_uid: 'p-otro' }],
  },
  [`${C}/partidos/m2/asistencia/p-ana`]: { estado: 'presente' },
  [`${C}/partidos/m2/estadisticas_jugador/p-ana`]: { goles: 1, minutos: 40 },
  [`${C}/partidos/m2/incidencias/i-gol`]: {
    tipo: 'gol',
    parte: 2,
    minuto: 3,
    jugador_uid: 'p-ana',
  },
  [`${C}/partidos/m2/incidencias/i-cambio`]: {
    tipo: 'sustitucion',
    parte: 1,
    minuto: 30,
    entra_uid: 'p-ana',
    sale_uid: 'p-otro',
  },
  [`${C}/partidos/m2/incidencias/i-ajena`]: { tipo: 'amarilla', jugador_uid: 'p-otro' },
  // El partido de su convocatoria no se repite en `eventos`; sus incidencias van con ella.
  [`${C}/partidos/m1`]: { equipo_uid: 'eq-1', fecha_inicio: fecha, asistencia_validada: true },
  [`${C}/partidos/m1/incidencias/i-asis`]: {
    tipo: 'gol',
    parte: 1,
    minuto: 12,
    jugador_uid: 'p-otro',
    asistencia_uid: 'p-ana',
  },
  // De otro equipo: no se lee.
  [`${C}/entrenamientos/t-otro`]: { equipo_uid: 'eq-otro', asistencia_registrada_en: fecha },
};

describe('exportar mis datos (§14 RGPD)', () => {
  it('reúne la cuenta, cada club, la ficha propia y la de los tutelados', async () => {
    useStore(base);
    const datos = await recopilarMisDatos('u-1');
    expect(datos.no_disponible).toEqual([]);
    expect(datos.perfil?.nombre).toBe('Ana');
    expect(datos.dispositivos).toHaveLength(1);
    expect(datos.notificaciones.map((n) => n.uid)).toEqual(['n-1']);
    const [a, b] = datos.clubs;
    expect(a?.club).toEqual({ nombre: 'Club A' });
    expect(a?.propio?.persona?.nombre).toBe('Ana');
    expect(a?.propio?.privado?.fecha_nacimiento).toEqual(fecha);
    // Solo los formularios propios, con la fase del ciclo en el previo.
    expect(a?.propio?.bienestar.map((x) => [x.formulario.uid, x.ciclo?.fase_menstrual])).toEqual([
      ['e1_p-ana_pre', 'lutea'],
      ['e1_p-ana_post', undefined],
    ]);
    expect(a?.propio?.sanciones.map((s) => s.uid)).toEqual(['san-1']);
    expect(a?.propio?.convocatorias).toEqual([
      expect.objectContaining({
        convocatoria: expect.objectContaining({ uid: 'partido_m1' }),
        respuesta: expect.objectContaining({ estado: 'confirmada' }),
        asistencia: expect.objectContaining({ estado: 'presente' }),
        estadisticas: expect.objectContaining({ goles: 1 }),
      }),
    ]);
    const hijo = a?.tutelados[0];
    expect(hijo?.persona?.nombre).toBe('Leo');
    expect(hijo?.salud.map((s) => [s.incidencia.uid, s.seguimiento.length])).toEqual([['s-1', 1]]);
    expect(hijo?.documentos_medicos.map((d) => d.uid)).toEqual(['d-1']);
    // En un club donde está bloqueado solo queda constancia de la pertenencia.
    expect(b).toMatchObject({ club: { nombre: 'Club B' }, propio: null, tutelados: [] });
    expect(resumirExportacion(datos)).toMatchObject({
      clubs: 2,
      jugadores: 2,
      formularios: 2,
      incidencias: 1,
      documentos: 1,
      convocatorias: 1,
    });
  });

  it('un apartado que las reglas no dejan leer queda en `no_disponible` y el resto sigue', async () => {
    useStore(base);
    const original = vi.mocked(getDocs).getMockImplementation();
    vi.mocked(getDocs).mockImplementation((async (q: MockQuery) => {
      if (q.ref?.path === `${C}/salud`) throw { code: 'permission-denied', message: 'no' };
      return original?.(q as never);
    }) as never);
    const datos = await recopilarMisDatos('u-1');
    expect(datos.no_disponible).toEqual(['club-a/p-ana/salud', 'club-a/p-hijo/salud']);
    expect(datos.clubs[0]?.propio?.sanciones).toHaveLength(1);
  });

  it('sin perfil no hay clubs que recorrer', async () => {
    useStore({});
    const datos = await recopilarMisDatos('u-9');
    expect(datos).toEqual({
      perfil: null,
      dispositivos: [],
      notificaciones: [],
      clubs: [],
      no_disponible: [],
    });
  });

  it('el staff exporta su ficha sin las secciones de jugador', async () => {
    useStore({
      'users/u-1': { club_ids: ['club-a'] },
      [`${C}/miembros/u-1`]: {
        persona_uid: 'p-ana',
        roles: ['entrenador'],
        estado: 'activo',
        jugadores_tutelados: [],
      },
      [`${C}/personas/p-ana`]: { nombre: 'Ana' },
    });
    const datos = await recopilarMisDatos('u-1');
    expect(datos.clubs[0]?.propio).toMatchObject({
      persona: { nombre: 'Ana' },
      bienestar: [],
      convocatorias: [],
    });
    expect(getDocs).not.toHaveBeenCalledWith(
      expect.objectContaining({ ref: expect.objectContaining({ path: `${C}/bienestar` }) }),
    );
  });

  describe('eventos sin convocatoria e incidencias de partido (BL-23)', () => {
    it('añade los eventos de sus equipos con su asistencia, y sus incidencias de partido', async () => {
      useStore(conEventos);
      const datos = await recopilarMisDatos('u-1');
      expect(datos.no_disponible).toEqual([]);
      const ana = datos.clubs[0]?.propio;
      expect(ana?.convocatorias[0]?.incidencias.map((i) => i.uid)).toEqual(['i-asis']);
      // Por fecha: el partido de la temporada anterior y después el entrenamiento.
      expect(ana?.eventos.map((e) => [e.evento.tipo, e.evento.uid])).toEqual([
        ['partido', 'm2'],
        ['entrenamiento', 't1'],
      ]);
      const [m2, t1] = ana?.eventos ?? [];
      expect(m2).toMatchObject({
        evento: { rival: 'CD Rival', equipo_uid: 'eq-old' },
        asistencia: { estado: 'presente' },
        estadisticas: { goles: 1 },
      });
      expect(m2?.incidencias.map((i) => i.uid)).toEqual(['i-cambio', 'i-gol']);
      expect(t1).toMatchObject({ asistencia: { motivo: 'estudios' }, incidencias: [] });
      // Del evento, ni el pase de lista ni la alineación del equipo (el cambio sí dice quién sale).
      expect(JSON.stringify(ana?.eventos.map((e) => e.evento))).not.toContain('p-otro');
      expect(getDoc).not.toHaveBeenCalledWith(
        expect.objectContaining({ path: `${C}/entrenamientos/t2/asistencia/p-ana` }),
      );
      // Leo no tiene registro en m2: no sale.
      expect(datos.clubs[0]?.tutelados[0]?.eventos).toEqual([]);
      expect(resumirExportacion(datos)).toMatchObject({ eventos: 2, incidenciasPartido: 3 });
    });

    it('sin estar presente no se buscan incidencias', async () => {
      useStore({
        ...conEventos,
        [`${C}/partidos/m1/asistencia/p-ana`]: { estado: 'ausente' },
      });
      const datos = await recopilarMisDatos('u-1');
      expect(datos.clubs[0]?.propio?.convocatorias[0]?.incidencias).toEqual([]);
      expect(getDocs).not.toHaveBeenCalledWith(
        expect.objectContaining({
          ref: expect.objectContaining({ path: `${C}/partidos/m1/incidencias` }),
        }),
      );
    });

    it('si las incidencias no se pueden leer, el apartado se indica una vez y el resto sigue', async () => {
      useStore(conEventos);
      const original = vi.mocked(getDocs).getMockImplementation();
      vi.mocked(getDocs).mockImplementation((async (q: MockQuery) => {
        if (q.ref?.path.endsWith('/incidencias'))
          throw { code: 'permission-denied', message: 'no' };
        return original?.(q as never);
      }) as never);
      const datos = await recopilarMisDatos('u-1');
      expect(datos.no_disponible).toEqual(['club-a/p-ana/incidencias_partido']);
      expect(datos.clubs[0]?.propio?.eventos).toHaveLength(2);
    });
  });
});
