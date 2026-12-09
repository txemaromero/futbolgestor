/**
 * Textos de las notificaciones (§11: en el idioma del destinatario, `users.idioma` o `es`).
 * Son una copia del espacio `push` de `apps/mobile/src/i18n/{es,en}.json`, con el que la app
 * pinta la bandeja: `test/textos.test.ts` comprueba que coinciden (ADR-0059).
 *
 * Parámetros derivados (ver `render.ts`): `{evento}` (rival o título del entrenamiento),
 * `{fecha}` (de `fecha_ms`, en la zona del club), `{dia}` (de `dia_ms`, solo la fecha) y
 * `{tipo_salud}`.
 */

export type Idioma = 'es' | 'en';

export interface TextosPush {
  comun: {
    contraRival: string;
    entrenamiento: string;
    salud: { lesion: string; molestia: string; enfermedad: string };
  };
  [clave: string]: Record<string, string> | TextosPush['comun'];
}

export const TEXTOS: Record<Idioma, TextosPush> = {
  es: {
    comun: {
      contraRival: 'vs {rival}',
      entrenamiento: 'Entrenamiento',
      salud: { lesion: 'lesión', molestia: 'molestia', enfermedad: 'enfermedad' },
    },
    convocatoria_publicada: {
      titulo: 'Nueva convocatoria · {jugador}',
      cuerpo: '{evento}, {fecha}. Confirma si vas.',
    },
    convocatoria_editada: {
      titulo: 'Convocatoria actualizada · {jugador}',
      cuerpo: '{evento}, {fecha}.',
    },
    convocatoria_cancelada: {
      titulo: 'Convocatoria cancelada · {jugador}',
      cuerpo: '{evento}, {fecha}.',
    },
    respuesta_convocatoria: {
      titulo: 'Respuesta de {jugador}',
      confirmada: 'Va: {evento}, {fecha}.',
      rechazada: 'No puede: {evento}, {fecha}.',
    },
    cambio_evento: {
      titulo: 'Cambio de última hora',
      cuerpo: '{evento}: ahora el {fecha} en {lugar}.',
    },
    evento_cancelado: {
      titulo: 'Evento cancelado',
      cuerpo: '{evento}, {fecha}.',
      tituloSerie: 'Entrenamientos cancelados',
      serie: '{evento}: {total} sesiones canceladas desde el {fecha}.',
    },
    asignacion_equipo: {
      titulo: 'Nuevo equipo',
      cuerpo: '{jugador} ya forma parte de {equipo}.',
    },
    baja_equipo: {
      titulo: 'Cambio de equipo',
      cuerpo: '{jugador} ya no forma parte de {equipo}.',
    },
    lesion: {
      titulo: 'Salud · {jugador}',
      cuerpo: 'Nueva {tipo_salud} por revisar.',
    },
    solicitud_acceso: {
      titulo: 'Solicitud de acceso',
      cuerpo: '{nombre} quiere unirse al club.',
    },
    inicio_partido: {
      titulo: '¡Empieza el partido!',
      cuerpo: '{equipo} {evento}.',
    },
    gol: {
      propio: '¡Gol! {marcador}',
      rival: 'Gol del rival · {marcador}',
      cuerpo: '{equipo} {evento}, minuto {minuto}.',
    },
    acta_cerrada: {
      titulo: 'Resultado final · {marcador}',
      cuerpo: '{equipo} {evento}. Ya puedes ver el resumen.',
    },
    recordatorio_convocatoria: {
      titulo: 'Falta tu respuesta · {jugador}',
      cuerpo: '{evento}, {fecha}. ¿Vas?',
    },
    recordatorio_bienestar: {
      pre: 'Bienestar antes de {evento}',
      post: '¿Cómo ha ido {evento}?',
      cuerpo: 'Rellena el formulario de {jugador}.',
    },
    documento_caduca: {
      titulo: 'Documento a punto de caducar · {jugador}',
      cuerpo: '«{documento}» caduca el {dia}.',
    },
  },
  en: {
    comun: {
      contraRival: 'vs {rival}',
      entrenamiento: 'Training',
      salud: { lesion: 'injury', molestia: 'discomfort', enfermedad: 'illness' },
    },
    convocatoria_publicada: {
      titulo: 'New call-up · {jugador}',
      cuerpo: '{evento}, {fecha}. Let us know if you can make it.',
    },
    convocatoria_editada: {
      titulo: 'Call-up updated · {jugador}',
      cuerpo: '{evento}, {fecha}.',
    },
    convocatoria_cancelada: {
      titulo: 'Call-up cancelled · {jugador}',
      cuerpo: '{evento}, {fecha}.',
    },
    respuesta_convocatoria: {
      titulo: 'Reply from {jugador}',
      confirmada: 'Attending: {evento}, {fecha}.',
      rechazada: "Can't make it: {evento}, {fecha}.",
    },
    cambio_evento: {
      titulo: 'Last-minute change',
      cuerpo: '{evento}: now on {fecha} at {lugar}.',
    },
    evento_cancelado: {
      titulo: 'Event cancelled',
      cuerpo: '{evento}, {fecha}.',
      tituloSerie: 'Sessions cancelled',
      serie: '{evento}: {total} sessions cancelled from {fecha}.',
    },
    asignacion_equipo: {
      titulo: 'New team',
      cuerpo: '{jugador} is now part of {equipo}.',
    },
    baja_equipo: {
      titulo: 'Team change',
      cuerpo: '{jugador} is no longer part of {equipo}.',
    },
    lesion: {
      titulo: 'Health · {jugador}',
      cuerpo: 'New {tipo_salud} to review.',
    },
    solicitud_acceso: {
      titulo: 'Access request',
      cuerpo: '{nombre} wants to join the club.',
    },
    inicio_partido: {
      titulo: 'Kick-off!',
      cuerpo: '{equipo} {evento}.',
    },
    gol: {
      propio: 'Goal! {marcador}',
      rival: 'Opponent goal · {marcador}',
      cuerpo: '{equipo} {evento}, minute {minuto}.',
    },
    acta_cerrada: {
      titulo: 'Full time · {marcador}',
      cuerpo: '{equipo} {evento}. The match summary is ready.',
    },
    recordatorio_convocatoria: {
      titulo: 'Reply pending · {jugador}',
      cuerpo: '{evento}, {fecha}. Are you going?',
    },
    recordatorio_bienestar: {
      pre: 'Wellness before {evento}',
      post: 'How did {evento} go?',
      cuerpo: "Fill in {jugador}'s form.",
    },
    documento_caduca: {
      titulo: 'Document expiring soon · {jugador}',
      cuerpo: '"{documento}" expires on {dia}.',
    },
  },
};
