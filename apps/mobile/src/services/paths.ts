/**
 * Rutas de Firestore y Storage (§6) en un único sitio. Los servicios no escriben rutas a mano.
 */
export const paths = {
  user: (uid: string) => `users/${uid}`,
  dispositivos: (uid: string) => `users/${uid}/dispositivos`,
  notificaciones: (uid: string) => `users/${uid}/notificaciones`,
  codigoInvitacion: (codigo: string) => `codigos_invitacion/${codigo}`,

  club: (c: string) => `clubs/${c}`,
  miembros: (c: string) => `clubs/${c}/miembros`,
  miembro: (c: string, authUid: string) => `clubs/${c}/miembros/${authUid}`,
  solicitudes: (c: string) => `clubs/${c}/solicitudes`,
  solicitud: (c: string, authUid: string) => `clubs/${c}/solicitudes/${authUid}`,
  personas: (c: string) => `clubs/${c}/personas`,
  persona: (c: string, p: string) => `clubs/${c}/personas/${p}`,
  privado: (c: string, p: string) => `clubs/${c}/personas/${p}/privado/datos`,

  temporadas: (c: string) => `clubs/${c}/temporadas`,
  temporada: (c: string, t: string) => `clubs/${c}/temporadas/${t}`,
  categorias: (c: string) => `clubs/${c}/categorias`,
  categoria: (c: string, id: string) => `clubs/${c}/categorias/${id}`,
  divisiones: (c: string) => `clubs/${c}/divisiones`,
  division: (c: string, id: string) => `clubs/${c}/divisiones/${id}`,
  equipos: (c: string) => `clubs/${c}/equipos`,
  equipo: (c: string, e: string) => `clubs/${c}/equipos/${e}`,
  sistemasJuego: (c: string) => `clubs/${c}/sistemas_juego`,
  sistemaJuego: (c: string, id: string) => `clubs/${c}/sistemas_juego/${id}`,
  recursos: (c: string) => `clubs/${c}/recursos`,
  recurso: (c: string, id: string) => `clubs/${c}/recursos/${id}`,

  entrenamientos: (c: string) => `clubs/${c}/entrenamientos`,
  entrenamiento: (c: string, id: string) => `clubs/${c}/entrenamientos/${id}`,
  agenda: (c: string) => `clubs/${c}/agenda`,
  partidos: (c: string) => `clubs/${c}/partidos`,
  partido: (c: string, id: string) => `clubs/${c}/partidos/${id}`,
  asistencia: (c: string, tipo: 'entrenamientos' | 'partidos', eventoId: string) =>
    `clubs/${c}/${tipo}/${eventoId}/asistencia`,
  incidencias: (c: string, partidoId: string) => `clubs/${c}/partidos/${partidoId}/incidencias`,
  estadisticasJugador: (c: string, partidoId: string) =>
    `clubs/${c}/partidos/${partidoId}/estadisticas_jugador`,

  convocatorias: (c: string) => `clubs/${c}/convocatorias`,
  convocatoria: (c: string, id: string) => `clubs/${c}/convocatorias/${id}`,
  respuestas: (c: string, convId: string) => `clubs/${c}/convocatorias/${convId}/respuestas`,

  bienestar: (c: string) => `clubs/${c}/bienestar`,
  bienestarCiclo: (c: string, bienestarId: string) =>
    `clubs/${c}/bienestar/${bienestarId}/privado/ciclo`,
  salud: (c: string) => `clubs/${c}/salud`,
  disponibilidad: (c: string) => `clubs/${c}/disponibilidad`,
  seguimiento: (c: string, saludId: string) => `clubs/${c}/salud/${saludId}/seguimiento`,
  sanciones: (c: string) => `clubs/${c}/sanciones`,
  documentosMedicos: (c: string) => `clubs/${c}/documentos_medicos`,
  auditoria: (c: string) => `clubs/${c}/auditoria`,
} as const;

export const storagePaths = {
  userAvatar: (uid: string) => `users/${uid}/avatar.jpg`,
  personaAvatar: (c: string, p: string) => `clubs/${c}/personas/${p}/avatar.jpg`,
  clubLogo: (c: string) => `clubs/${c}/logo.png`,
  documentoMedico: (c: string, jugador: string, docId: string) =>
    `clubs/${c}/medico/${jugador}/${docId}`,
} as const;
