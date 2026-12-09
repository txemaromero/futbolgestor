# Modelo de datos

Fuente de verdad en código: [apps/mobile/src/models/](../apps/mobile/src/models/). Fuente funcional: §6 de la especificación. Reglas de acceso: [firestore.rules](../firestore.rules) y [storage.rules](../storage.rules) (matriz §7.2). Decisiones: ADR-0012 a ADR-0019 en [DECISIONS.md](DECISIONS.md).

## Convenciones

- **Nombres:** campos de dominio en español y `snake_case`.
- **Fechas:** `Timestamp` en Firestore y `Date` en el modelo; la conversión la hacen los servicios (ADR-0012). Los timestamps de servidor aún pendientes llegan como `null`.
- **Identificadores:**
  - El ID de una persona es su **`persona_uid`** (el ID de su documento en `personas`).
  - El UID de Auth solo se usa como ID en `users/` y en `clubs/{c}/miembros/` (y en `solicitudes/`).
- **Autorización:** se decide con `clubs/{c}/miembros/{authUid}` (roles, estado, equipos de la temporada activa y tutelados). Lo recalcula `recomputeMembership` en el mismo batch que cualquier cambio de roles, equipos o vínculos.
- **Auditoría** (todos los documentos de dominio):
  - Campos: `creado_en/por`, `actualizado_en/por`, `eliminado_en/por`.
  - `*_por` es el **UID de Auth**. En cambio, `registrado_por`, `respondido_por`, `reportado_por`, `subido_por` y `acta_cerrada_por` guardan **persona_uid** (para mostrar el nombre).
- **Borrado lógico:** nunca se borra un documento de dominio. Se marca `eliminado_en`, y las consultas filtran `eliminado_en == null` (ADR-0018).
- **IDs deterministas** (idempotencia):
  - respuesta y asistencia: `jugadorUid`;
  - bienestar: `${eventoUid}_${jugadorUid}_${fase}`;
  - privado: `datos`;
  - ciclo: `ciclo`.

## Diagrama

```mermaid
erDiagram
  USERS ||--o{ DISPOSITIVOS : tiene
  USERS ||--o{ NOTIFICACIONES : recibe
  USERS ||--o{ MIEMBROS : "authUid = id"
  CODIGOS_INVITACION }o--|| CLUBS : "club_uid"
  CLUBS ||--o{ MIEMBROS : autoriza
  CLUBS ||--o{ SOLICITUDES : recibe
  CLUBS ||--o{ PERSONAS : tiene
  PERSONAS ||--o| PRIVADO : "privado/datos"
  PERSONAS }o--o{ PERSONAS : "familiares / tutelados"
  MIEMBROS }o--|| PERSONAS : persona_uid
  CLUBS ||--o{ TEMPORADAS : tiene
  CLUBS ||--o{ CATEGORIAS : tiene
  CLUBS ||--o{ DIVISIONES : tiene
  CLUBS ||--o{ EQUIPOS : tiene
  CLUBS ||--o{ SISTEMAS_JUEGO : tiene
  CLUBS ||--o{ RECURSOS : tiene
  DIVISIONES }o--|| TEMPORADAS : temporada_uid
  DIVISIONES }o--|| CATEGORIAS : categoria_uid
  EQUIPOS }o--|| TEMPORADAS : temporada_uid
  EQUIPOS }o--|| CATEGORIAS : categoria_uid
  EQUIPOS }o--o| DIVISIONES : division_uid
  EQUIPOS }o--o{ PERSONAS : "jugadores / staff"
  EQUIPOS ||--o{ ENTRENAMIENTOS : equipo_uid
  EQUIPOS ||--o{ PARTIDOS : equipo_uid
  ENTRENAMIENTOS ||--|| AGENDA : "entrenamiento_{id}"
  PARTIDOS ||--|| AGENDA : "partido_{id}"
  ENTRENAMIENTOS ||--o{ ASISTENCIA : "asistencia/{jugador}"
  PARTIDOS ||--o{ ASISTENCIA : "asistencia/{jugador}"
  PARTIDOS ||--o{ INCIDENCIAS : tiene
  PARTIDOS ||--o{ ESTADISTICAS_JUGADOR : "al cerrar acta"
  CONVOCATORIAS }o--|| EQUIPOS : equipo_uid
  CONVOCATORIAS ||--o{ RESPUESTAS : "respuestas/{jugador}"
  CONVOCATORIAS }o--|| PARTIDOS : "evento_uid"
  BIENESTAR }o--|| PERSONAS : jugador_uid
  BIENESTAR ||--o| CICLO : "privado/ciclo"
  SALUD }o--|| PERSONAS : jugador_uid
  SALUD ||--o{ SEGUIMIENTO : tiene
  SANCIONES }o--|| PERSONAS : jugador_uid
  DOCUMENTOS_MEDICOS }o--|| PERSONAS : jugador_uid
  CLUBS ||--o{ AUDITORIA : registra
```

## Colecciones

### Cuenta

| Ruta                                 | Campos                                                                                                                                                                                                                                 | Notas                                                                                                                                          |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `users/{authUid}`                    | `email, nombre, apellidos, telefono?, foto_url?, idioma (es/en/null), tema, club_ids[], club_activo_uid?, rol_activo?, perfil_completo, email_verificado, biometria_activada, preferencias_notificacion{…}, creado_en, actualizado_en` | Solo el propio usuario. Sin auditoría completa: es un documento propio, no de dominio                                                          |
| `users/{uid}/dispositivos/{tokenId}` | `expo_push_token, plataforma (ios/android), idioma? (es/en: el del móvil, para los push si el perfil sigue al dispositivo, BL-27), actualizado_en`                                                                                     | ID = token saneado. Lo escribe la app al tener permiso y lo borra al cerrar sesión; las funciones lo borran si Expo dice `DeviceNotRegistered` |
| `users/{uid}/notificaciones/{id}`    | `club_uid, tipo, titulo_key, cuerpo_key, params, ref{tipo,uid}, prioridad, leida, creado_en`                                                                                                                                           | La crean las Cloud Functions con un ID determinista (ADR-0060); el usuario solo cambia `leida`                                                 |
| `codigos_invitacion/{codigo}`        | `club_uid, club_nombre, creado_en, creado_por`                                                                                                                                                                                         | Solo `get` (no se puede listar). El ID único garantiza códigos irrepetibles (ADR-0014)                                                         |
| `push_recibos/{ticketId}`            | `ticket_id, dispositivo (ruta), creado_en`                                                                                                                                                                                             | Tickets de Expo pendientes de recibo. Solo las Cloud Functions (las reglas lo niegan todo al cliente, ADR-0060)                                |

### Club y personas

| Ruta                                   | Campos                                                                                                                                                                                                                                                                |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clubs/{c}`                            | `nombre, nombre_corto, codigo_invitacion, nif?, email?, telefono?, direccion?, logo_url?, equipaciones?{principal, secundaria}, configuracion{max_jugadores_equipo, amarillas_para_sancion, partidos_sancion_roja, horas_cierre_convocatoria}, temporada_activa_uid?` |
| `clubs/{c}/miembros/{authUid}`         | `persona_uid, roles[], estado (pendiente/activo/bloqueado), equipos_entrenador[], equipos_ayudante[], equipos_jugador[], jugadores_tutelados[], equipos_familiar[]`                                                                                                   |
| `clubs/{c}/solicitudes/{authUid}`      | `email, nombre, estado, persona_sugerida_uid?`                                                                                                                                                                                                                        |
| `clubs/{c}/personas/{p}`               | `user_uid (o null), email?, nombre, apellidos, roles[], estado, bloqueado, foto_url?, numero_camiseta?, posicion_habitual?, pie_dominante?, familiares_uids[], tutelados_uids[], equipo_uid?`                                                                         |
| `clubs/{c}/personas/{p}/privado/datos` | `fecha_nacimiento, telefono?, direccion?, contacto_emergencia?, alergias_y_observaciones?, consentimiento?{otorgado_por, fecha, version}, registrar_fase_menstrual?`                                                                                                  |

### Estructura

| Ruta                  | Campos                                                                                                                                                                                   |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `temporadas/{t}`      | `nombre, slug, fecha_inicio, fecha_fin, estado (abierta/cerrada), es_activa`                                                                                                             |
| `categorias/{id}`     | `nombre, edad_min, edad_max, genero, modalidad (F11/F8/F7/FS), orden`                                                                                                                    |
| `divisiones/{id}`     | `temporada_uid, categoria_uid, nombre, nivel, es_activa`                                                                                                                                 |
| `equipos/{id}`        | `temporada_uid, categoria_uid, division_uid?, nombre, entrenador_principal_uid?, entrenadores_uids[], ayudantes_uids[], jugadores_uids[], max_jugadores?, sistema_juego_uid?, es_activo` |
| `sistemas_juego/{id}` | `nombre, modalidad, num_jugadores, posiciones[{posicion, x, y}], predefinido`                                                                                                            |
| `recursos/{id}`       | `tipo, nombre, ubicacion?, notas?, es_activo`                                                                                                                                            |

### Actividad

| Ruta                                              | Campos                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entrenamientos/{id}`                             | `equipo_uid, temporada_uid, fecha_inicio, fecha_fin, lugar, recurso_uids[], titulo?, descripcion?, objetivos?, estado, motivo_cancelacion?, convocatoria_uid?, asistencia_registrada_en/por?, asistencia_resumen?, cambio_importante_en?`                                                                                                                                                                                                                            |
| `…/{evento}/asistencia/{jugadorUid}`              | `equipo_uid, estado (presente/ausente/justificado), motivo?, nota?, registrado_por, registrado_en`                                                                                                                                                                                                                                                                                                                                                                   |
| `partidos/{id}`                                   | `equipo_uid, temporada_uid, rival, condicion, fecha_inicio, hora_concentracion?, lugar, recurso_uids[], competicion, jornada?, configuracion{partes, minutos_por_parte}, estado, parte_actual, reloj{parte_iniciada_en?, pausado_desde?, segundos_pausados}, marcador{propio, rival}, sistema_juego_uid?, alineacion[], convocatoria_uid?, asistencia_validada, asistencia_resumen?, acta_cerrada, acta_cerrada_en/por?, motivo_cancelacion?, cambio_importante_en?` |
| `agenda/{tipo}_{eventoUid}`                       | `evento_tipo, evento_uid, equipo_uid, temporada_uid, fecha_inicio, fecha_fin, recurso_uids[], cancelado` (ADR-0034)                                                                                                                                                                                                                                                                                                                                                  |
| `partidos/{id}/incidencias/{incId}`               | `equipo_uid, tipo, equipo (propio/rival), parte, minuto, minuto_anadido, jugador_uid?, entra_uid?, sale_uid?, asistencia_uid?, dorsal_rival?, anulada, registrado_por, registrado_en`                                                                                                                                                                                                                                                                                |
| `partidos/{id}/estadisticas_jugador/{jugadorUid}` | `equipo_uid, jugador_uid, convocado, titular, minutos, goles, goles_propia, asistencias, amarillas, rojas`                                                                                                                                                                                                                                                                                                                                                           |
| `convocatorias/{id}`                              | `evento_tipo, evento_uid, equipo_uid, temporada_uid, titulo, mensaje?, fecha_evento, lugar, estado, jugadores_uids[], jugadores_externos_uids[], cierre_respuestas_en?, publicada_en?, notificacion_fallida_uids[]`                                                                                                                                                                                                                                                  |
| `convocatorias/{id}/respuestas/{jugadorUid}`      | `equipo_uid, jugador_uid, estado, motivo?, comentario?, respondido_por (o null), respondido_en (o null)`                                                                                                                                                                                                                                                                                                                                                             |

### Bienestar, salud y documentos

| Ruta                              | Campos                                                                                                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bienestar/{evento_jugador_fase}` | Base: `jugador_uid, equipo_uid, evento_tipo, evento_uid, fase, fecha`. Pre: `calidad_sueno, horas_sueno?, estres, fatiga, dolor_muscular, molestias?[]`. Post: `rpe, duracion_min, recuperacion_percibida?, comentario?` |
| `bienestar/{id}/privado/ciclo`    | `jugador_uid, equipo_uid, evento_uid, fase_menstrual` (ADR-0015)                                                                                                                                                         |
| `salud/{id}`                      | `jugador_uid, equipo_uid, tipo, zona?, gravedad, descripcion?, fecha_inicio, fecha_alta_prevista?, fecha_alta?, estado, origen_evento_uid?, reportado_por, revisada`                                                     |
| `salud/{id}/seguimiento/{segId}`  | `fecha, nota, progreso_pct, registrado_por`                                                                                                                                                                              |
| `sanciones/{id}`                  | `jugador_uid, equipo_uid, motivo, partidos_restantes, origen_partido_uid?`                                                                                                                                               |
| `documentos_medicos/{id}`         | `jugador_uid, equipo_uid (o null), tipo, nombre, storage_path, content_type, tamano_bytes, fecha_documento, caduca_en?, subido_por`                                                                                      |
| `auditoria/{id}`                  | `actor_uid, accion, entidad, entidad_uid, resumen?, timestamp` (solo se crea)                                                                                                                                            |

## Campos añadidos o desnormalizados respecto a §6

| Campo                                                                                         | Motivo                                                                                                                                                     |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `equipo_uid` en asistencia, incidencias, respuestas, estadísticas, salud y documentos médicos | Reglas y consultas sin `get()` extra (ADR-0013). Las estadísticas no usan consultas _collection group_ (ADR-0055)                                          |
| `miembros.equipos_familiar`                                                                   | El familiar lee los eventos de los equipos de sus tutelados (ADR-0013)                                                                                     |
| `personas.equipo_uid`                                                                         | Equipo del jugador en la temporada activa (§8.2); lo usan las reglas de `privado` y de Storage. Lo mantienen CU-06 y la activación de temporada (ADR-0028) |
| `salud.revisada`                                                                              | Reportes de jugador o familiar y los creados automáticamente quedan «en borrador» para el staff (§8.4)                                                     |
| `privado.registrar_fase_menstrual`                                                            | Opt-in de la jugadora en equipos mixtos (§8.6)                                                                                                             |
| `entrenamientos.objetivos`, `motivo_cancelacion`                                              | §8.3 (objetivos, cancelar con motivo)                                                                                                                      |
| `codigos_invitacion/`                                                                         | Unirse con código sin poder enumerar clubes (ADR-0014)                                                                                                     |
| `agenda/{tipo}_{eventoUid}`                                                                   | Ocupación de cada evento (franja, equipo, recursos, cancelado) para que el staff detecte conflictos con otros equipos (ADR-0034)                           |
| `bienestar/{id}/privado/ciclo`                                                                | La fase del ciclo solo la ve el staff del equipo (ADR-0015)                                                                                                |
| `entrenamientos.asistencia_resumen`, `partidos.asistencia_resumen`                            | Estado de cada jugador en la lista, sin motivos: media y ranking de asistencia para todo el equipo (ADR-0055)                                              |

## IDs y convenciones de la Fase 3

| Documento                          | ID                                                                      | Motivo                                          |
| ---------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------- |
| `temporadas/{t}`                   | slug del nombre (`2025-26`)                                             | Único por club y legible (ADR-0027)             |
| Divisiones y equipos copiados      | `{temporadaDestino}--{idOrigen}`                                        | El asistente de copia es idempotente (ADR-0031) |
| `sistemas_juego/{id}` predefinidos | `predef-{modalidad}-{nombre}` (`predef-f11-1-4-4-2`)                    | La siembra no duplica (ADR-0031)                |
| Club Demo                          | `clubs/demo-club-2025`, equipo `infantil-preferente`, usuarios `demo-*` | Dataset determinista de §16 (ADR-0033)          |

- Una temporada `cerrada` es de solo lectura: las reglas impiden crear o editar sus divisiones y equipos, y la temporada solo admite cambiar `es_activa` (ADR-0027).
- `codigos_invitacion/{codigo}.club_nombre` se actualiza al renombrar el club (ADR-0030).
- Los opcionales vaciados en un formulario se guardan como `null` (ADR-0029).
- `auditoria.resumen` guarda nombres propios y datos, no textos traducibles. La acción se traduce al mostrarla.

## IDs y convenciones de la Fase 4

| Documento                     | ID                                                                        | Motivo                                                      |
| ----------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Entrenamiento o partido nuevo | Generado en el cliente al abrir el formulario; series `{id}`, `{id}-002`… | Reintentar el guardado no duplica (ADR-0038)                |
| `agenda/{id}`                 | `{tipo}_{eventoUid}` (`entrenamiento_abc`)                                | Un documento por evento, validado por las reglas (ADR-0034) |
| Eventos demo                  | `ent-{equipo}-{yyyymmdd}`, `par-{equipo}-{yyyymmdd}`                      | El seed es idempotente (ADR-0039)                           |

- `agenda` la leen el coordinador y el staff; la escriben, junto al evento, el coordinador y el entrenador del equipo (el ayudante solo marca `cancelado`).
- `cambio_importante_en` se marca con hora de servidor al cambiar la fecha, la hora o el lugar de un evento con convocatoria publicada (ADR-0038).
- Los eventos de un equipo de una temporada anterior también los leen quienes figuraban en el documento del equipo, o sus familias (`wasInTeam`, ADR-0036).

## IDs y convenciones de la Fase 5

| Documento                                                    | ID                                                                           | Motivo                                                                              |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `convocatorias/{id}`                                         | `{tipo}_{eventoUid}` (una por evento), enlazada en `evento.convocatoria_uid` | Publicar o editar repetido no duplica (ADR-0040)                                    |
| `…/respuestas/{jugadorUid}` y `…/asistencia/{jugadorUid}`    | persona_uid del jugador                                                      | §5 idempotencia                                                                     |
| `salud/{id}` creada por una respuesta o por el pase de lista | ID nuevo (`revisada: false`, `origen_evento_uid`)                            | Se crea una sola vez según la respuesta o el registro anterior (ADR-0041, ADR-0043) |
| Convocatoria demo                                            | `partido_par-infantil-preferente-{yyyymmdd}`                                 | Primer partido del seed                                                             |

- La convocatoria guarda una copia de `fecha_evento` y `lugar` del evento, que se actualiza al editar el evento. Cancelar el evento la cancela.
- Una convocatoria publicada cuyo `cierre_respuestas_en` ya pasó se trata como cerrada (reglas y UI). `cerrada` solo se guarda con el cierre manual.
- El ayudante crea incidencias sin revisar al pasar lista y puede cancelar la convocatoria de su equipo (ADR-0042).

## Convenciones de la Fase 9

- **Bandeja** (`users/{uid}/notificaciones/{id}`):
  - `titulo_key` y `cuerpo_key` son claves `push.*` de la i18n de la app; `params` lleva valores neutros (`fecha_ms`, `evento_tipo`, `titulo`, `tipo_salud`, `jugador`, `equipo`, `marcador`…) y la app deriva `{evento}`, `{fecha}` y `{tipo_salud}` en su idioma (ADR-0059).
  - `ref.tipo` ∈ `convocatoria`, `entrenamiento`, `partido`, `equipo`, `salud`, `solicitud`, `documento_medico`; con `club_uid` forman el deep link `futbolgestor://n/{club}/{tipo}/{uid}`.
  - `prioridad: alta` solo en `cambio_evento` y `evento_cancelado`.
  - IDs deterministas (los caracteres no válidos pasan a `-`):
    - cambios que pueden repetirse: tipo, entidad, jugador si lo hay y el ID del evento de Cloud Functions, que se repite en los reintentos (`convocatoria_publicada_{conv}_{jugador}_{eventoId}`, `cambio_evento_{tipo}_{evento}_{eventoId}`, `respuesta_…`, `asignacion_equipo_…`, `solicitud_…`);
    - una vez por entidad: `inicio_partido_{partido}`, `acta_cerrada_{partido}`, `gol_{partido}_{incidencia}`, `lesion_{salud}`;
    - recordatorios: `recordatorio_convocatoria_{conv}_{jugador}`, `recordatorio_bienestar_{fase}_{evento}_{jugador}` y `recordatorio_manual_{conv}_{jugador}_{hora}`;
    - caducidad de un documento médico (Fase 10): `documento_caduca_{documento}_{caduca_en en ms}`, una vez por documento y fecha (ADR-0063).
- **Push:** `data` lleva `url` (deep link), `club_uid`, `tipo`, `ref_tipo`, `ref_uid`, `notificacion_uid` y, si se refiere a un jugador, `jugador_uid`. Canales de Android `default` y `urgente`; categoría `convocatoria` con las acciones `confirmar` y `no_puedo`.
- **Respuestas desde la notificación:** la callable `responderConvocatoria` escribe la respuesta con `respondido_por` = persona del miembro, `actualizado_por` = UID de Auth y, en «No puedo», `motivo` y `comentario` a `null` (ADR-0062).
- **`notificacion_fallida_uids`** lo escribe la función de la convocatoria tras publicarla: los convocados sin ningún push aceptado (ADR-0060).

## Convenciones de la Fase 8

- **Resumen de asistencia:** `asistencia_resumen` (`persona_uid → presente | ausente | justificado`) se escribe en la misma transacción que el pase de lista o la validación del partido, con toda la lista (también las filas sin cambios). Solo cuentan para las estadísticas los eventos que lo tienen (ADR-0055).
- **Lecturas de las estadísticas:**
  - `estadisticas_jugador/{jugador}` de cada partido con el acta cerrada (jugador y familia) o la subcolección entera (staff y coordinador);
  - formularios de bienestar del club con una agregación `count` por equipo.
- **Fecha de referencia:** hoy o, si la temporada activa terminó, el final del día de su `fecha_fin` (ADR-0057).
- **Actividad demo** (`backfill-demo-activity`): IDs como los del seed (`ent-…`, `par-…`), convocatoria `{tipo}_{evento}`, bienestar con `bienestarId` y sanciones `{partido}_{jugador}_{motivo}`. Así repetir el script no duplica nada (ADR-0058).

## Convenciones de la Fase 7

- **Partido:**
  - `alineacion[].orden` es el índice del puesto en `sistema_juego.posiciones` para los titulares y el orden del banquillo para los reservas.
  - `marcador` es una copia del marcador derivado de las incidencias no anuladas. Se actualiza en el mismo batch que cada incidencia o anulación y se fija al cerrar el acta.
  - `reloj.parte_iniciada_en` y `reloj.pausado_desde` son horas del servidor. `segundos_pausados` acumula las pausas de la parte.
  - `configuracion` y `sistema_juego_uid` solo cambian en `programado`. Al cambiar la configuración se actualiza el fin de su `agenda`.
- **Incidencias:**
  - `inicio-parte-N` y `fin-parte-N` tienen ID determinista; el resto, automático.
  - `minuto` es el reglamentario (sin pasar del límite de la parte) y `minuto_anadido`, el exceso.
  - La segunda amarilla es una sola incidencia `segunda_amarilla` (implica la expulsión).
- **Sanciones:** las del cierre del acta tienen ID `{partido}_{jugador}_{motivo}` y `origen_partido_uid`.
- **Usuarios:**
  - `users/{uid}.actualizado_en` también lo escribe la medición del desfase del reloj (ADR-0050).
  - `preferencias_notificacion.partidos` es nueva (ADR-0054).
- **Seed:** el partido jugado `par-infantil-preferente-{sábado anterior}` con su acta.

## Convenciones de la Fase 6

- **Bienestar:**
  - `bienestar/{evento_jugador_fase}` lleva `fecha` = inicio del evento (la carga cuenta el día de la sesión) y `equipo_uid` = equipo del evento, comprobado por las reglas. Lo ve el staff del evento aunque el jugador sea externo.
  - Un formulario inexistente se puede consultar (sin datos) para crearlo o editarlo en una transacción (ADR-0045).
  - `bienestar/{id}/privado/ciclo` solo se escribe si se pregunta por la fase. Al quitarla queda en `prefiero_no_decir`.
  - La preferencia de las jugadoras de equipos mixtos está en `personas/{p}/privado/datos.registrar_fase_menstrual`.
- **Salud:**
  - `salud.revisada: false` en los reportes del jugador o su familia, en las respuestas «No puedo» por lesión y en el pase de lista. El staff las revisa.
  - El seguimiento (`salud/{id}/seguimiento`) pasa una incidencia activa a `en_recuperacion` cuando registra progreso.
  - Seed: `salud/demo-lesion-1`.

## Datos en el dispositivo (Fases 11 y 12, BL-12 y BL-22)

AsyncStorage, en el área privada de la app y sin copia de seguridad de Android (ADR-0066). La caché y la cola van cifradas (AES-256-GCM, ADR-0075): el valor es `fgc1:` seguido del base64 de nonce, texto cifrado y etiqueta, con la clave de AsyncStorage como datos asociados. La llave está en el almacén seguro del sistema (`expo-secure-store`, entrada `futbolgestor.clave-datos`, solo en este dispositivo). Los ajustes van en claro:

| Clave                                               | Contenido                                                              | Se borra                        |
| --------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------- |
| `futbolgestor:cache:{clave}`                        | Caché de lecturas con su fecha (TTL 7 días, ADR-0064), cifrada         | Al cerrar sesión                |
| `futbolgestor:cola:{uid}`                           | Cola offline del usuario (ADR-0065), cifrada                           | Al sincronizarse cada operación |
| `futbolgestor:ajustes:biometria:{uid}`              | `si` si el usuario activó el bloqueo con biometría en este dispositivo | Al desactivarlo                 |
| `futbolgestor:ajustes:salida-segundo-plano`         | Última salida a segundo plano (ms), para el bloqueo al arrancar        | Al desbloquear                  |
| `futbolgestor:ajustes:introduccion:{uid}:{rol}`     | `si` si ya vio la introducción de ese rol (ADR-0067)                   | Con «Ver la introducción»       |
| `futbolgestor:ajustes:equipo-activo:{uid}:{clubId}` | Último equipo activo que eligió el entrenador en ese club (ADR-0073)   | Se sustituye al elegir otro     |

## Exportar mis datos (Fase 12)

JSON `futbolgestor.mis-datos.v1` (ADR-0068 y ADR-0074): `generado_en`; `cuenta` (`perfil`, `dispositivos` sin el token del push y `notificaciones`); `clubs[]` con `club_uid`, `club.nombre`, `miembro`, `propio` y `tutelados[]`, cada uno con `persona`, `privado`, `bienestar[]` (`formulario` y `ciclo`), `salud[]` (`incidencia` y `seguimiento`), `sanciones`, `documentos_medicos`, `convocatorias[]` (`convocatoria`, `respuesta`, `asistencia`, `estadisticas` e `incidencias` del partido en las que aparece) y `eventos[]` (los de sus equipos sin convocatoria con su registro: `evento` resumido sin pase de lista ni alineación, `asistencia`, `estadisticas` e `incidencias`); y `no_disponible[]` con los apartados que no se pudieron leer. Las fechas van en ISO 8601 y los campos con sus nombres de Firestore.

## Storage

| Ruta                                 | Lectura                                                          | Escritura                                                                              |
| ------------------------------------ | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `users/{authUid}/avatar.jpg`         | Usuarios autenticados                                            | El propio usuario; `image/*` < 5 MB                                                    |
| `clubs/{c}/personas/{p}/avatar.jpg`  | Miembros activos                                                 | Coordinador o la propia persona; `image/*` < 5 MB                                      |
| `clubs/{c}/logo.png`                 | Miembros activos                                                 | Coordinador; `image/*` < 5 MB                                                          |
| `clubs/{c}/medico/{jugador}/{docId}` | Coordinador, entrenador del jugador, el jugador y sus familiares | Suben coordinador y familiares (PDF o imagen < 10 MB); borra el coordinador (ADR-0017) |
| Cualquier otra                       | —                                                                | Denegado                                                                               |

Los ficheros de `clubs/{c}/medico/` sin metadatos o con borrado lógico se borran cada semana pasadas 24 horas (`limpiezaHuerfanos`, ADR-0069).

## Índices compuestos

En [firestore.indexes.json](../firestore.indexes.json). Son los de §6 con `eliminado_en` como igualdad antes del orden, porque toda consulta excluye los eliminados (ADR-0018). Además hay uno `convocatorias(jugadores_uids CONTAINS, estado, eliminado_en, fecha_evento)` para «mis convocatorias publicadas» y, desde la Fase 3, `partidos(temporada_uid, eliminado_en, fecha_inicio)` para los eventos de un rango de fechas (dashboard y disponibilidad de recursos). La Fase 4 añade `agenda(temporada_uid, eliminado_en, fecha_inicio)` (conflictos), `entrenamientos(equipo_uid, eliminado_en, fecha_inicio ASC)` (calendario por equipo) y `entrenamientos|partidos(eliminado_en, fecha_inicio)` (calendario del coordinador e historial). La Fase 5 añade `convocatorias(jugadores_externos_uids CONTAINS, estado, eliminado_en, fecha_evento)` (convocatorias como externo), `salud(revisada, eliminado_en)` y `salud(equipo_uid, revisada, eliminado_en)` (lesiones sin revisar). La Fase 6 añade `bienestar(equipo_uid, evento_uid, eliminado_en)` (formularios de un evento), `bienestar(equipo_uid, eliminado_en, fecha ASC)` (historial del equipo para la carga) y `bienestar(jugador_uid, eliminado_en, fecha ASC)` (historial del jugador, Fase 8). La Fase 8 añade `bienestar(equipo_uid, jugador_uid, eliminado_en, fecha ASC)` (bienestar del jugador en las estadísticas). El recuento de formularios del club usa `bienestar(equipo_uid, eliminado_en, fecha)`. La Fase 9 añade índices de campo con ámbito _collection group_ para los recordatorios de las funciones: `convocatorias.fecha_evento`, `entrenamientos.fecha_inicio`, `entrenamientos.fecha_fin` y `partidos.fecha_inicio` (ADR-0061). La Fase 10 añade `documentos_medicos.caduca_en` (_collection group_) para el aviso de caducidad (ADR-0063); las listas de documentos solo filtran por igualdad (`jugador_uid` y `eliminado_en`). Las fases siguientes añaden los que pidan sus consultas reales.
