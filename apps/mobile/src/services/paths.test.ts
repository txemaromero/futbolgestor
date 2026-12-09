import { describe, expect, it } from 'vitest';

import { paths, storagePaths } from './paths';

describe('rutas de Firestore (§6)', () => {
  it.each([
    [paths.user('u'), 'users/u'],
    [paths.dispositivos('u'), 'users/u/dispositivos'],
    [paths.notificaciones('u'), 'users/u/notificaciones'],
    [paths.codigoInvitacion('ABCD1234'), 'codigos_invitacion/ABCD1234'],
    [paths.club('c'), 'clubs/c'],
    [paths.miembros('c'), 'clubs/c/miembros'],
    [paths.miembro('c', 'u'), 'clubs/c/miembros/u'],
    [paths.solicitudes('c'), 'clubs/c/solicitudes'],
    [paths.solicitud('c', 'u'), 'clubs/c/solicitudes/u'],
    [paths.personas('c'), 'clubs/c/personas'],
    [paths.persona('c', 'p'), 'clubs/c/personas/p'],
    [paths.privado('c', 'p'), 'clubs/c/personas/p/privado/datos'],
    [paths.temporadas('c'), 'clubs/c/temporadas'],
    [paths.categorias('c'), 'clubs/c/categorias'],
    [paths.divisiones('c'), 'clubs/c/divisiones'],
    [paths.equipos('c'), 'clubs/c/equipos'],
    [paths.equipo('c', 'e'), 'clubs/c/equipos/e'],
    [paths.sistemasJuego('c'), 'clubs/c/sistemas_juego'],
    [paths.recursos('c'), 'clubs/c/recursos'],
    [paths.temporada('c', 't'), 'clubs/c/temporadas/t'],
    [paths.categoria('c', 'x'), 'clubs/c/categorias/x'],
    [paths.division('c', 'x'), 'clubs/c/divisiones/x'],
    [paths.sistemaJuego('c', 'x'), 'clubs/c/sistemas_juego/x'],
    [paths.recurso('c', 'x'), 'clubs/c/recursos/x'],
    [paths.entrenamientos('c'), 'clubs/c/entrenamientos'],
    [paths.entrenamiento('c', 'x'), 'clubs/c/entrenamientos/x'],
    [paths.agenda('c'), 'clubs/c/agenda'],
    [paths.partidos('c'), 'clubs/c/partidos'],
    [paths.partido('c', 'x'), 'clubs/c/partidos/x'],
    [paths.asistencia('c', 'entrenamientos', 'x'), 'clubs/c/entrenamientos/x/asistencia'],
    [paths.asistencia('c', 'partidos', 'x'), 'clubs/c/partidos/x/asistencia'],
    [paths.incidencias('c', 'x'), 'clubs/c/partidos/x/incidencias'],
    [paths.estadisticasJugador('c', 'x'), 'clubs/c/partidos/x/estadisticas_jugador'],
    [paths.convocatorias('c'), 'clubs/c/convocatorias'],
    [paths.convocatoria('c', 'x'), 'clubs/c/convocatorias/x'],
    [paths.respuestas('c', 'x'), 'clubs/c/convocatorias/x/respuestas'],
    [paths.bienestar('c'), 'clubs/c/bienestar'],
    [paths.bienestarCiclo('c', 'b'), 'clubs/c/bienestar/b/privado/ciclo'],
    [paths.salud('c'), 'clubs/c/salud'],
    [paths.seguimiento('c', 's'), 'clubs/c/salud/s/seguimiento'],
    [paths.sanciones('c'), 'clubs/c/sanciones'],
    [paths.documentosMedicos('c'), 'clubs/c/documentos_medicos'],
    [paths.auditoria('c'), 'clubs/c/auditoria'],
  ])('%s', (actual, esperado) => {
    expect(actual).toBe(esperado);
  });
});

describe('rutas de Storage (§6)', () => {
  it.each([
    [storagePaths.userAvatar('u'), 'users/u/avatar.jpg'],
    [storagePaths.personaAvatar('c', 'p'), 'clubs/c/personas/p/avatar.jpg'],
    [storagePaths.clubLogo('c'), 'clubs/c/logo.png'],
    [storagePaths.documentoMedico('c', 'j', 'd'), 'clubs/c/medico/j/d'],
  ])('%s', (actual, esperado) => {
    expect(actual).toBe(esperado);
  });
});
