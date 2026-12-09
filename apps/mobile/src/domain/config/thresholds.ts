/**
 * Umbrales de las reglas de cálculo (§9), documentados y fáciles de ajustar con el club.
 * Fase 6: bienestar, carga y alertas (§9.2). Fase 8: ventanas y tamaños de las estadísticas.
 * Fase 10: aviso de caducidad de los documentos médicos. Fase 11: caché y cola offline.
 * BL-10: tramos del historial de eventos.
 */
export const thresholds = {
  asistencia: {
    /** Los justificados cuentan en el denominador de la tasa (§9.1). */
    justificadoCuenta: true,
    /** Valoración del equipo: ≥ 80 % buena · 60–79 % mejorable · < 60 % baja. */
    buena: 0.8,
    mejorable: 0.6,
    /** Ventana del KPI de asistencia del club en el dashboard (§8.2). */
    ventanaDias: 30,
  },
  bienestar: {
    /** El formulario pre se abre 24 h antes del inicio; el post, al terminar, durante 24 h (§8.6). */
    ventanaPreHoras: 24,
    ventanaPostHoras: 24,
    /** Un formulario enviado se puede editar durante 24 h (§8.6, reglas). */
    edicionHoras: 24,
    /** Índice Hooper (0–40): ≤ 12 bueno · 13–20 moderado · > 20 alto. */
    hooperBueno: 12,
    hooperModerado: 20,
    /** Carga muscular: media de `dolor_muscular` en los últimos N registros pre. */
    registrosCargaMuscular: 5,
  },
  carga: {
    /** ACWR = aguda (7 días) / crónica (28 días ÷ 4). */
    diasAguda: 7,
    diasCronica: 28,
    /** < 0.8 carga baja · 0.8–1.3 óptimo · 1.3–1.5 precaución · > 1.5 riesgo alto. */
    acwrBajo: 0.8,
    acwrOptimo: 1.3,
    acwrPrecaucion: 1.5,
  },
  alertas: {
    /** Asistencia de los últimos 30 días por debajo de este valor. */
    asistenciaBaja: 0.6,
    /** Formularios de bienestar pendientes a partir de los que se avisa. */
    formulariosPendientes: 2,
    /** Días hacia atrás en los que se cuentan los formularios pendientes. */
    diasPendientes: 7,
    /** Intensidad de una molestia (0–10) a partir de la que se destaca en el resumen. */
    molestiaIntensa: 7,
    /**
     * Molestias repetidas (BL-25): la misma zona en al menos `veces` formularios previos de
     * los últimos `dias` días.
     */
    molestiasRepetidas: { veces: 3, dias: 14 },
  },
  estadisticas: {
    /** Filtros de rango (§8.8): último mes y último trimestre, en días. */
    diasMes: 30,
    diasTrimestre: 90,
    /** Barras de asistencia mensual: los últimos N meses naturales (el actual incluido). */
    mesesAsistencia: 3,
    /** Línea de minutos: los últimos N partidos con el acta cerrada. */
    partidosMinutos: 10,
    /** Evolución del RPE: las últimas N sesiones. */
    sesionesRpe: 10,
    /** Estado de forma: los últimos N registros. */
    registrosForma: 5,
    /** Lista de los últimos eventos del jugador. */
    ultimosEventos: 5,
    /** Ranking de asistencia del equipo: mejores y peores. */
    rankingExtremos: 3,
  },
  documentos: {
    /** Aviso de caducidad (§8.10): los días antes en los que se avisa y se destaca. */
    diasAvisoCaducidad: 30,
  },
  offline: {
    /** Caché de lecturas (§13): horas que un dato guardado se sigue mostrando sin conexión. */
    cacheHoras: 7 * 24,
    /** Calendario en caché: los rangos que tocan los ±30 días de hoy. */
    calendarioDias: 30,
    /** Reintentos de la cola: espera inicial y máxima (backoff exponencial), en segundos. */
    reintentoBaseSeg: 5,
    reintentoMaxSeg: 300,
    /** Un error desconocido se reintenta como mucho estas veces antes de descartarse. */
    maxIntentosDesconocido: 8,
  },
  seguridad: {
    /** Biometría (§14): se bloquea al volver de segundo plano tras más de N minutos. */
    bloqueoMinutos: 5,
  },
  historial: {
    /** Cada carga del historial (BL-10) para en cuanto reúne al menos estos eventos… */
    minimoPorTramo: 30,
    /** …leyendo hacia atrás tramos de estos días, que se duplican mientras salen pocos. */
    diasIniciales: 14,
    diasMaximos: 112,
  },
} as const;
