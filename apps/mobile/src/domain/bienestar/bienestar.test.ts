import { describe, expect, it } from 'vitest';

import type { Bienestar, BienestarPost, BienestarPre } from '../../models';
import {
  acwr,
  acwrFueraDeRango,
  alertasJugador,
  cargaMuscular,
  cargaSesion,
  hooper,
  nivelAcwr,
  riesgoLesion,
  semaforoHooper,
  ultimoPre,
} from '../stats/bienestar';
import {
  datosPost,
  datosPre,
  duracionPorDefecto,
  estadoFormulario,
  horasDeTexto,
  postAInput,
  postVacio,
  PRE_VACIO,
  preAInput,
  preguntaFaseMenstrual,
  sePuedeRellenar,
  validarPost,
  validarPre,
  ventanaPost,
  ventanaPre,
  type PreInput,
} from './formularios';
import { formulariosPendientes, resumenBienestarEvento } from './resumen';

const h = (dia: number, hora: number, min = 0) => new Date(2026, 2, dia, hora, min);
const evento = { inicio: h(12, 18), fin: h(12, 19, 30), estado: 'programado' as const };

const audit = {
  creado_en: null,
  creado_por: 'u',
  actualizado_en: null,
  actualizado_por: 'u',
  eliminado_en: null,
  eliminado_por: null,
};

function pre(
  jugador: string,
  evento_uid: string,
  fecha: Date,
  v: Partial<BienestarPre> = {},
): BienestarPre {
  return {
    ...audit,
    uid: `${evento_uid}_${jugador}_pre`,
    jugador_uid: jugador,
    equipo_uid: 'eq-1',
    evento_tipo: 'entrenamiento',
    evento_uid,
    fase: 'pre',
    fecha,
    calidad_sueno: 8,
    estres: 3,
    fatiga: 3,
    dolor_muscular: 2,
    ...v,
  };
}

function post(
  jugador: string,
  evento_uid: string,
  fecha: Date,
  rpe: number,
  duracion = 60,
): BienestarPost {
  return {
    ...audit,
    uid: `${evento_uid}_${jugador}_post`,
    jugador_uid: jugador,
    equipo_uid: 'eq-1',
    evento_tipo: 'entrenamiento',
    evento_uid,
    fase: 'post',
    fecha,
    rpe,
    duracion_min: duracion,
  };
}

describe('ventanas temporales (§8.6)', () => {
  it('pre: de 24 h antes al inicio; post: del final a 24 h después', () => {
    expect(ventanaPre(evento)).toEqual({ inicio: h(11, 18), fin: h(12, 18) });
    expect(ventanaPost(evento)).toEqual({ inicio: h(12, 19, 30), fin: h(13, 19, 30) });
  });

  it('límites de la ventana pre [inicio, fin)', () => {
    const estado = (ahora: Date) => estadoFormulario('pre', evento, null, ahora);
    expect(estado(h(11, 17, 59))).toBe('pronto');
    expect(estado(h(11, 18))).toBe('abierto');
    expect(estado(h(12, 17, 59))).toBe('abierto');
    expect(estado(h(12, 18))).toBe('cerrado');
  });

  it('límites de la ventana post [inicio, fin)', () => {
    const estado = (ahora: Date) => estadoFormulario('post', evento, null, ahora);
    expect(estado(h(12, 19, 29))).toBe('pronto');
    expect(estado(h(12, 19, 30))).toBe('abierto');
    expect(estado(h(13, 19, 29))).toBe('abierto');
    expect(estado(h(13, 19, 30))).toBe('cerrado');
  });

  it('enviado: editable 24 h desde que se creó, aunque la ventana ya haya cerrado', () => {
    const registro = { creado_en: h(12, 17) };
    expect(estadoFormulario('pre', evento, registro, h(13, 16, 59))).toBe('editable');
    expect(estadoFormulario('pre', evento, registro, h(13, 17))).toBe('enviado');
    // Recién enviado (hora del servidor aún sin resolver): editable.
    expect(estadoFormulario('pre', evento, { creado_en: null }, h(12, 17))).toBe('editable');
  });

  it('evento cancelado y si se puede rellenar', () => {
    expect(estadoFormulario('pre', { ...evento, estado: 'cancelado' }, null, h(12, 10))).toBe(
      'cancelado',
    );
    expect(sePuedeRellenar('abierto')).toBe(true);
    expect(sePuedeRellenar('editable')).toBe(true);
    for (const e of ['pronto', 'cerrado', 'enviado', 'cancelado'] as const) {
      expect(sePuedeRellenar(e)).toBe(false);
    }
  });
});

describe('visibilidad de la fase del ciclo (§8.6)', () => {
  it('femenino siempre; mixto solo si la jugadora lo activó; masculino nunca', () => {
    expect(preguntaFaseMenstrual('femenino', false)).toBe(true);
    expect(preguntaFaseMenstrual('mixto', true)).toBe(true);
    expect(preguntaFaseMenstrual('mixto', false)).toBe(false);
    expect(preguntaFaseMenstrual('masculino', true)).toBe(false);
    expect(preguntaFaseMenstrual(null, true)).toBe(false);
  });
});

describe('formulario pre', () => {
  const completo: PreInput = {
    ...PRE_VACIO,
    calidad_sueno: 7,
    estres: 2,
    fatiga: 4,
    dolor_muscular: 1,
  };

  it('escalas obligatorias; horas y molestias opcionales', () => {
    expect(validarPre(PRE_VACIO)).toEqual({
      calidad_sueno: 'validation.required',
      estres: 'validation.required',
      fatiga: 'validation.required',
      dolor_muscular: 'validation.required',
    });
    expect(validarPre(completo)).toEqual({});
    expect(validarPre({ ...completo, horas_sueno: '25' }).horas_sueno).toBe(
      'bienestar.errores.horas',
    );
    expect(validarPre({ ...completo, horas_sueno: 'ocho' }).horas_sueno).toBe(
      'bienestar.errores.horas',
    );
    // Cada molestia, con una zona de la lista u «Otra» con su texto (BL-15).
    for (const mala of [
      { zona: '', otra: '' },
      { zona: 'otra', otra: ' ' },
      { zona: 'otra', otra: 'x'.repeat(81) },
      { zona: 'Rodilla', otra: '' },
    ]) {
      expect(validarPre({ ...completo, molestias: [{ ...mala, intensidad: 3 }] }).molestias).toBe(
        'bienestar.errores.zona',
      );
    }
    for (const buena of [
      { zona: 'rodilla_der', otra: '' },
      { zona: 'otra', otra: 'Dedo del pie' },
    ]) {
      expect(validarPre({ ...completo, molestias: [{ ...buena, intensidad: 3 }] })).toEqual({});
    }
    expect(
      validarPre({
        ...completo,
        molestias: Array.from({ length: 21 }, () => ({
          zona: 'cabeza',
          otra: '',
          intensidad: 1,
        })),
      }).molestias,
    ).toBe('validation.tooLong');
  });

  it('horas con coma decimal y datos guardados sin opcionales vacíos', () => {
    expect(horasDeTexto('7,5')).toBe(7.5);
    expect(horasDeTexto('')).toBeNull();
    expect(datosPre(completo)).toEqual({
      calidad_sueno: 7,
      estres: 2,
      fatiga: 4,
      dolor_muscular: 1,
    });
    expect(
      datosPre({
        ...completo,
        horas_sueno: '8',
        molestias: [
          { zona: 'rodilla_der', otra: '', intensidad: 6 },
          { zona: 'otra', otra: ' Dedo del pie ', intensidad: 3 },
        ],
      }),
    ).toMatchObject({
      horas_sueno: 8,
      molestias: [
        { zona: 'rodilla_der', intensidad: 6 },
        { zona: 'Dedo del pie', intensidad: 3 },
      ],
    });
  });

  it('de lo guardado al formulario', () => {
    const p = pre('j1', 'e1', h(12, 10), {
      horas_sueno: 6.5,
      molestias: [
        { zona: 'gemelo_izq', intensidad: 4 },
        { zona: 'Gemelo', intensidad: 2 },
      ],
    });
    expect(preAInput(p, 'lutea')).toEqual({
      calidad_sueno: 8,
      horas_sueno: '6.5',
      estres: 3,
      fatiga: 3,
      dolor_muscular: 2,
      // Lo escrito antes de la lista de zonas se ve como «Otra zona».
      molestias: [
        { zona: 'gemelo_izq', otra: '', intensidad: 4 },
        { zona: 'otra', otra: 'Gemelo', intensidad: 2 },
      ],
      fase_menstrual: 'lutea',
    });
    expect(preAInput(pre('j1', 'e1', h(12, 10)), null).horas_sueno).toBe('');
  });
});

describe('formulario post', () => {
  it('duración por defecto: la del evento o partes × minutos del partido', () => {
    expect(duracionPorDefecto(evento)).toBe(90);
    expect(
      duracionPorDefecto({ ...evento, configuracion: { partes: 2, minutos_por_parte: 25 } }),
    ).toBe(50);
    expect(postVacio(90)).toEqual({
      rpe: null,
      duracion_min: '90',
      recuperacion_percibida: null,
      comentario: '',
    });
  });

  it('RPE obligatorio, duración 1–300 y comentario corto', () => {
    expect(validarPost(postVacio(90))).toEqual({ rpe: 'validation.required' });
    expect(validarPost({ ...postVacio(0), rpe: 5 }).duracion_min).toBe(
      'bienestar.errores.duracion',
    );
    expect(validarPost({ ...postVacio(301), rpe: 5 }).duracion_min).toBe(
      'bienestar.errores.duracion',
    );
    expect(validarPost({ ...postVacio(90), rpe: 5, comentario: 'x'.repeat(1001) }).comentario).toBe(
      'validation.tooLong',
    );
    expect(
      datosPost({ rpe: 7, duracion_min: ' 75 ', recuperacion_percibida: null, comentario: ' ' }),
    ).toEqual({
      rpe: 7,
      duracion_min: 75,
    });
    expect(
      datosPost({ rpe: 7, duracion_min: '75', recuperacion_percibida: 6, comentario: 'Bien' }),
    ).toEqual({
      rpe: 7,
      duracion_min: 75,
      recuperacion_percibida: 6,
      comentario: 'Bien',
    });
    expect(postAInput(post('j1', 'e1', h(12, 20), 6))).toEqual({
      rpe: 6,
      duracion_min: '60',
      recuperacion_percibida: null,
      comentario: '',
    });
  });
});

describe('Hooper, carga y riesgo (§9.2)', () => {
  it('Hooper = (10 − sueño) + estrés + fatiga + dolor, con semáforo 12 / 20', () => {
    expect(hooper({ calidad_sueno: 10, estres: 0, fatiga: 0, dolor_muscular: 0 })).toBe(0);
    expect(hooper({ calidad_sueno: 0, estres: 10, fatiga: 10, dolor_muscular: 10 })).toBe(40);
    expect(semaforoHooper(12)).toBe('bueno');
    expect(semaforoHooper(13)).toBe('moderado');
    expect(semaforoHooper(20)).toBe('moderado');
    expect(semaforoHooper(21)).toBe('alto');
  });

  it('sRPE = RPE × minutos', () => {
    expect(cargaSesion({ rpe: 7, duracion_min: 90 })).toBe(630);
  });

  it('ACWR: aguda 7 días / (28 días ÷ 4); crónica 0 → sin datos', () => {
    const ahora = h(28, 12);
    expect(acwr([], ahora)).toEqual({ aguda: 0, cronica: 0, ratio: null });
    // 4 semanas con una sesión de 600 cada semana → aguda 600, crónica 600, ratio 1.
    const semanales = [27, 20, 13, 6].map((d) => post('j1', `e${d}`, h(d, 20), 10, 60));
    expect(acwr(semanales, ahora)).toEqual({ aguda: 600, cronica: 600, ratio: 1 });
    // Una sesión de hace 28 días justos queda fuera; la de hoy cuenta.
    const borde = [
      post('j1', 'fuera', new Date(ahora.getTime() - 28 * 86_400_000), 10, 60),
      post('j1', 'hoy', ahora, 5, 60),
    ];
    expect(acwr(borde, ahora)).toEqual({ aguda: 300, cronica: 75, ratio: 4 });
    // Una sesión futura no cuenta.
    expect(acwr([post('j1', 'f', h(29, 12), 9)], ahora).aguda).toBe(0);
  });

  it('niveles de ACWR y «Fuera de rango»', () => {
    expect(nivelAcwr(0.79)).toBe('baja');
    expect(nivelAcwr(0.8)).toBe('optimo');
    expect(nivelAcwr(1.3)).toBe('optimo');
    expect(nivelAcwr(1.31)).toBe('precaucion');
    expect(nivelAcwr(1.5)).toBe('precaucion');
    expect(nivelAcwr(1.51)).toBe('alto');
    expect(acwrFueraDeRango(0.79)).toBe(true);
    expect(acwrFueraDeRango(1)).toBe(false);
    expect(acwrFueraDeRango(1.31)).toBe(true);
  });

  it('carga muscular: media del dolor en los 5 últimos pre', () => {
    expect(cargaMuscular([])).toBeNull();
    const pres = [1, 2, 3, 4, 5, 6].map((d) => pre('j1', `e${d}`, h(d, 10), { dolor_muscular: d }));
    expect(cargaMuscular(pres)).toBe(4); // 2..6
    expect(ultimoPre(pres)?.evento_uid).toBe('e6');
    expect(ultimoPre([])).toBeNull();
  });

  it('riesgo = máximo de ACWR, Hooper y lesión activa', () => {
    expect(riesgoLesion({ acwr: 'optimo', hooper: 'bueno', lesionActiva: false })).toBe('bajo');
    expect(riesgoLesion({ acwr: 'baja', hooper: null, lesionActiva: false })).toBe('bajo');
    expect(riesgoLesion({ acwr: 'precaucion', hooper: 'bueno', lesionActiva: false })).toBe(
      'moderado',
    );
    expect(riesgoLesion({ acwr: 'optimo', hooper: 'moderado', lesionActiva: false })).toBe(
      'moderado',
    );
    expect(riesgoLesion({ acwr: 'alto', hooper: 'moderado', lesionActiva: false })).toBe('alto');
    expect(riesgoLesion({ acwr: null, hooper: 'alto', lesionActiva: false })).toBe('alto');
    expect(riesgoLesion({ acwr: null, hooper: null, lesionActiva: true })).toBe('alto');
  });

  it('alertas deportivas', () => {
    expect(
      alertasJugador({
        acwr: { aguda: 100, cronica: 200, ratio: 0.5 },
        riesgo: 'moderado',
        hooper: 'alto',
        asistencia30d: 0.59,
        formulariosPendientes: 2,
      }),
    ).toEqual([
      'carga_baja',
      'riesgo_lesion',
      'hooper_alto',
      'asistencia_baja',
      'formularios_pendientes',
    ]);
    expect(
      alertasJugador({
        acwr: { aguda: 0, cronica: 0, ratio: null },
        riesgo: 'bajo',
        hooper: 'moderado',
        asistencia30d: 0.6,
        formulariosPendientes: 1,
      }),
    ).toEqual([]);
    expect(alertasJugador({})).toEqual([]);
  });
});

describe('resumen para el entrenador', () => {
  const ahora = h(12, 21);
  const eventos = [
    {
      uid: 'e12',
      tipo: 'entrenamiento' as const,
      inicio: h(12, 18),
      fin: h(12, 19, 30),
      estado: 'programado' as const,
    },
    {
      uid: 'e10',
      tipo: 'entrenamiento' as const,
      inicio: h(10, 18),
      fin: h(10, 19, 30),
      estado: 'programado' as const,
    },
    {
      uid: 'e1',
      tipo: 'entrenamiento' as const,
      inicio: h(1, 18),
      fin: h(1, 19, 30),
      estado: 'programado' as const,
    },
    {
      uid: 'c',
      tipo: 'entrenamiento' as const,
      inicio: h(11, 18),
      fin: h(11, 19, 30),
      estado: 'cancelado' as const,
    },
  ];

  it('formularios pendientes de los últimos 7 días', () => {
    const registros = [{ jugador_uid: 'j1', evento_uid: 'e12', fase: 'pre' as const }];
    // e12: pre hecho, post abierto → 1; e10: pre y post → 2; e1 fuera de los 7 días; c cancelado.
    expect(formulariosPendientes(eventos, registros, 'j1', ahora)).toBe(3);
    expect(formulariosPendientes(eventos, registros, 'j2', ahora)).toBe(4);
  });

  it('medias, semáforo por jugador, sRPE, molestias intensas, ciclo y alertas', () => {
    const historial: Bienestar[] = [
      pre('j1', 'e12', h(12, 10)),
      post('j1', 'e12', h(12, 20), 6, 90),
      pre('j2', 'e12', h(12, 11), {
        calidad_sueno: 2,
        estres: 8,
        fatiga: 7,
        dolor_muscular: 6,
        molestias: [
          { zona: 'Rodilla', intensidad: 8 },
          { zona: 'Gemelo', intensidad: 3 },
        ],
      }),
      pre('j1', 'e10', h(10, 10)),
      // Carga semanal estable de j1 (540 cada semana) → ACWR 1.
      post('j1', 'x5', h(5, 20), 6, 90),
      post('j1', 'x26', new Date(2026, 1, 26, 20), 6, 90),
      post('j1', 'x19', new Date(2026, 1, 19, 20), 6, 90),
    ];
    const r = resumenBienestarEvento({
      eventoUid: 'e12',
      jugadores: ['j1', 'j2', 'j3'],
      historial,
      ciclos: new Map([['j2', 'lutea' as const]]),
      lesionados: new Set(['j3']),
      eventos,
      ahora,
    });
    expect(r).toMatchObject({ total: 3, conPre: 2, conPost: 1 });
    expect(r.medias.calidad_sueno).toBe(5);
    expect(r.medias.hooper).toBe(19.5); // (10 + 29) / 2
    expect(r.medias.srpe).toBe(540);
    expect(r.medias.horas_sueno).toBeNull();
    const [j1, j2, j3] = r.filas;
    expect(j1).toMatchObject({ hooper: 10, semaforo: 'bueno', srpe: 540, riesgo: 'bajo' });
    expect(j2).toMatchObject({
      hooper: 29,
      semaforo: 'alto',
      fase_menstrual: 'lutea',
      riesgo: 'alto',
    });
    expect(j2?.molestiasIntensas).toEqual([{ zona: 'Rodilla', intensidad: 8 }]);
    expect(j3).toMatchObject({ pre: null, post: null, semaforo: null, riesgo: 'alto' });
    expect(j1?.acwr.ratio).toBe(1);
    expect(r.alertas.map((a) => a.jugador_uid)).toEqual(['j2', 'j3']);
    expect(r.alertas[0]?.alertas).toEqual([
      'riesgo_lesion',
      'hooper_alto',
      'formularios_pendientes',
    ]);
    expect(r.alertas[1]?.alertas).toEqual(['riesgo_lesion', 'formularios_pendientes']);
  });

  it('asistencia baja en los últimos 30 días (Fase 8): con las listas pasadas', () => {
    const lista = (dia: number, j1: 'presente' | 'ausente') => ({
      inicio: h(dia, 18),
      resumen: { j1, j2: 'presente' as const },
    });
    const r = resumenBienestarEvento({
      eventoUid: 'e12',
      jugadores: ['j1', 'j2'],
      historial: [],
      ciclos: new Map(),
      lesionados: new Set(),
      eventos: [],
      // j1: 1 de 3 (33 %) en los últimos 30 días; la de enero queda fuera.
      asistencia: [
        { inicio: new Date(2026, 0, 2, 18), resumen: { j1: 'ausente' as const } },
        lista(3, 'presente'),
        lista(5, 'ausente'),
        lista(10, 'ausente'),
      ],
      ahora,
    });
    expect(r.filas[0]?.alertas).toEqual(['asistencia_baja']);
    expect(r.filas[1]?.alertas).toEqual([]);
  });
});
