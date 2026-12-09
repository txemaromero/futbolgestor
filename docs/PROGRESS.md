# Progreso

| Fase                          | Estado        | Fecha      |
| ----------------------------- | ------------- | ---------- |
| 0. Bootstrap                  | ✅ Completada | 2026-11-27 |
| 1. Núcleo de datos            | ✅ Completada | 2026-11-27 |
| 2. Auth y shell               | ✅ Completada | 2026-11-27 |
| 3. Coordinador                | ✅ Completada | 2026-11-28 |
| 4. Calendario y eventos       | ✅ Completada | 2026-11-28 |
| 5. Convocatorias y asistencia | ✅ Completada | 2026-11-28 |
| 6. Bienestar y salud          | ✅ Completada | 2026-11-28 |
| 7. Partido en vivo            | ✅ Completada | 2026-12-02 |
| 8. Estadísticas               | ✅ Completada | 2026-12-03 |
| 9. Notificaciones push        | ✅ Completada | 2026-12-03 |
| 10. Documentos médicos        | ✅ Completada | 2026-12-05 |
| 11. Offline                   | ✅ Completada | 2026-12-05 |
| 12. Cierre                    | ✅ Completada | 2026-12-05 |

---

## Backlog (después del plan)

### Fallo: la familia veía identificadores y un panel vacío (2026-12-09)

- **Encontrado** al grabar el tour de la app: en los documentos médicos, el selector de hijos mostraba `p-alevin-a-01` en lugar del nombre; el panel de Inicio de la familia decía «Aún no hay información que mostrar»; y su menú de Gestión tenía «Jugador seleccionado · Disponible próximamente». Los nombres salen de la lista de personas del club, que las reglas no dejan listar entera al jugador ni al familiar.
- **Hecho** (ADR-0094):
  - el jugador y el familiar piden solo las personas con rol de staff o de jugador, que es lo que pueden listar (`subscribePersonasVisibles`); el staff sigue con la lista entera;
  - fuera la entrada «Jugador seleccionado» del menú de la familia.
- **Verificación:**
  - `personas-visibles.test.ts`: la consulta de la app pasa con el familiar y el jugador, trae a sus hijos y al staff y no a otras familias; sin el filtro, se rechaza;
  - `useClubData.test.tsx`: qué consulta escucha cada miembro; `rutas-gestion.test.ts`: ninguna sección de Gestión sin pantalla;
  - 1.402 tests de la app, 336 de reglas en 27 ficheros, typecheck, lint y formato.

### Fallo: el entrenador no podía crear convocatorias (2026-12-07)

- **Encontrado** al ejecutar la app en un emulador de Android: publicar o guardar una convocatoria nueva como entrenador daba «No tienes permiso para realizar esta acción». La transacción lee la convocatoria, que aún no existe, y la regla de lectura dependía del documento.
- **Hecho** (ADR-0093): las reglas dejan a un miembro activo saber que una convocatoria aún no existe, como con los formularios de bienestar (ADR-0045).
- **Verificación:**
  - `convocatorias-nueva.test.ts`: la transacción de la app como entrenador falla con la regla anterior y pasa con la nueva; quién puede saber que no existe y que las existentes siguen protegidas;
  - en la app, el entrenador publica una convocatoria nueva;
  - 332 tests de reglas en 26 ficheros.

### CI: tests de la app independientes de la zona horaria (2026-12-06)

- **Problema:** la CI de GitHub estaba en rojo desde la Fase 9 (ejecución #13). Corre en UTC, y un test de la bandeja esperaba la hora de Madrid (18:30; en UTC, 17:30). En local, con el ordenador en Madrid, pasaba.
- **Hecho** (ADR-0092): los tests de la app fijan `TZ = 'Europe/Madrid'` en `vitest.config.mts`.
- **Verificación:**
  - con el ordenador en UTC, los mismos pasos que la CI: lint, formato, typecheck, 1.391 tests de la app, 329 de reglas y 74 de funciones; también los de la app en la hora de Nueva York;
  - comprobado lo que solo fallaría en Linux: ningún import con mayúsculas distintas del fichero y las dependencias de `package-lock.json` al día;
  - confirmado en GitHub Actions: la ejecución #39 pasa todos los pasos, también las reglas y las funciones, que no se ejecutaban allí desde la Fase 9 (la CI se paraba antes, en los tests de la app).

### Dataset demo regenerado (2026-12-06)

- `npm run demo:export`: `emulator-data/` no se regeneraba desde la Fase 10 y le faltaban los cambios de los scripts de demo de BL-14 y BL-15.
- Comprobado al cargarlo en los emuladores: los mismos 8 usuarios, 102 personas, 37 entrenamientos, 20 partidos, 319 formularios de bienestar y 3 documentos médicos que antes; ahora con el resumen de la lesión del demo (`disponibilidad/p-infantil-preferente-05`, `lesion_activa: true`) y la zona como código (`isquiotibiales_der`, antes «Isquiotibial»).
- Las fechas no cambian: fuera de la temporada 2025/26, la actividad cae en mayo y junio de 2026 (ADR-0057).

### BL-27 · Push y correos de Firebase en el idioma que ve el usuario (2026-12-06)

- **Hecho** (ADR-0090):
  - el dispositivo guarda el idioma del móvil (`idioma`, `es` o `en`) al registrar el token, y otra vez si cambia (`deviceLanguage` de `useI18n` en `PushContext`); las reglas lo admiten opcional y solo con esos dos valores;
  - las funciones pintan cada push en el idioma del perfil o, si sigue al dispositivo, en el de ese móvil (`idiomaDelPush`); sin dato, en español;
  - con la app cerrada en Android, el aviso de error de la acción rápida sale en el idioma del perfil, que `PushContext` deja en los ajustes del móvil (`clavesAjustes.idiomaPerfil`); si sigue al dispositivo, en el del móvil;
  - los correos de Firebase Auth (verificación y restablecimiento) salen en el idioma de la app: `AuthContext` fija `auth.languageCode` al arrancar y cada vez que cambia (`fijarIdiomaCorreos`);
  - «Exportar mis datos» incluye el idioma del dispositivo.
- **Verificación:**
  - funciones: la regla del idioma en el texto (`puros.test.ts`) y en el emulador (`notificar.emulador.test.ts`): dos móviles de la misma cuenta en idiomas distintos, el perfil que manda sobre el móvil y un móvil sin idioma;
  - app: el registro con el idioma del móvil y no el de la app, y otra vez si cambia, y el idioma del perfil que queda en el móvil (`PushContext.test.tsx`); el aviso de error de la tarea en el idioma del perfil o del móvil (`push.service.test.ts`); los correos siguen al idioma de la app (`contexts.test.tsx`, `auth.service.test.ts`); el registro y la exportación con el idioma;
  - reglas (`dispositivos-bl27.test.ts`): español, inglés o ninguno; otro idioma u otro usuario, no;
  - los tests detectan todos los errores que he probado a meter a propósito (y luego quitado): ignorar el idioma del móvil, que el móvil mande sobre el perfil, reglas que admiten cualquier idioma o ninguno, registrar el idioma de la app, no volver a registrarlo si cambia, no guardarlo, correos que no siguen al idioma o no lo fijan, la exportación sin él, y una tarea que no lee el idioma del perfil o un perfil que no lo deja, lo borra sin estar cargado o no lo borra al pasar a automático;
  - 1.391 tests de la app, 329 de reglas en 25 ficheros y 74 de funciones; typecheck, lint y formato limpios;
  - casos NP-11 y HP-05 (paso 5) de `QA_MANUAL.md`.

### BL-26 · Sesión de Firebase Auth cifrada en el dispositivo (2026-12-06)

- **Hecho** (ADR-0089):
  - `almacenSesion` (`src/firebase/sesion.ts`): el almacenamiento que recibe `getReactNativePersistence`, con el cifrado de la caché y la cola (`guardarCifrado` / `leerCifrado`, ADR-0075);
  - guardar falla sin llave (nunca en claro); leer devuelve «sin sesión» si no puede descifrar, para no romper el arranque de Auth (un fallo pasajero no borra la sesión).
- **Verificación:**
  - `sesion.test.ts`: Firebase usa este almacenamiento; la sesión se guarda sin el email ni los tokens en claro y se lee tras reiniciar; la comprobación de Firebase (`__sak`); una sesión en claro o copiada a otra clave no se lee y se borra; sin llave, leer da «sin sesión» sin borrar y guardar falla sin escribir;
  - los tests detectan todos los errores que he probado a meter a propósito (y luego quitado): guardar en claro, leer sin protección, no borrar y volver a pasar a Firebase el AsyncStorage sin cifrar;
  - 1.384 tests de la app; typecheck, lint y formato limpios;
  - caso SE-06 de `QA_MANUAL.md` (en un _development build_ de Android).

### BL-25 · Molestias repetidas en la misma zona (2026-12-06)

- **Hecho** (ADR-0088):
  - `molestiasRepetidas`: zonas de la lista que aparecen en al menos 3 formularios previos de los últimos 14 días (`thresholds.alertas.molestiasRepetidas`), cada formulario una vez;
  - alerta nueva `molestias_repetidas`: en el resumen de bienestar con la zona y las veces («Molestias repetidas: Rodilla derecha (3) en 14 días»), en el análisis del jugador de Estadísticas y en la ficha del equipo; el riesgo no cambia.
- **Verificación:**
  - dominio (`molestias.test.ts`, `stats.test.ts`): el umbral, un formulario por zona, la ventana (también por horas y sin los futuros), el texto libre fuera, el orden, la alerta y el análisis del jugador;
  - pantallas (`bienestar-salud-screens.test.tsx`): la alerta con la zona en el resumen y la marca en la ficha solo para quien las tiene;
  - comprobado que los tests fallan si se cuenta cada molestia en vez de cada formulario, si entra el texto libre, si la ventana se amplía o incluye los futuros, si el resumen, las estadísticas o la ficha no la calculan, o si la alerta salta sin molestias;
  - 1.379 tests de la app; typecheck, lint y formato limpios;
  - caso BI-06 de `QA_MANUAL.md`.

### BL-18 · Arrastrar los puestos del campo en el LineupEditor (2026-12-06)

- **Hecho** (ADR-0087):
  - los puestos ocupados del campo se arrastran: a otro puesto se intercambian (o lo ocupan si está libre) y debajo del campo, al banquillo, pasan a reservas; fuera de todo no cambia nada;
  - `FootballPitch` toma el gesto solo si el dedo se mueve más de 8 px, así que un toque sigue seleccionando e intercambiando (y es la alternativa accesible); la pantalla no se desplaza mientras se arrastra;
  - la ayuda del editor lo explica.
- **Verificación:**
  - pantalla (`partido-screens.test.tsx`): intercambiar, ocupar un puesto libre, un arrastre largo de un extremo al otro, al banquillo, la pantalla bloqueada mientras se arrastra, el umbral del toque, un puesto libre que no se arrastra y soltar lejos o en el mismo puesto;
  - comprobado que los tests fallan si no se pasa a reservas, si se arrastran los puestos libres, si no hay umbral, si la pantalla se desplaza, si el punto de destino no se escala bien en cualquiera de los dos ejes o si el editor no atiende el soltar;
  - 1.371 tests de la app; typecheck, lint y formato limpios;
  - caso PV-11 de `QA_MANUAL.md` (en un dispositivo real).

### BL-21 · Motivo de «No puedo» desde la notificación (2026-12-06)

- **Hecho** (ADR-0086):
  - tercer botón del push de convocatoria, «No puedo (motivo)», con campo de texto en la notificación (`textInput`); «No puedo» sigue siendo de un toque;
  - lo escrito se guarda como comentario con el motivo «Otro» (`respuestaDeAccion`), con la app abierta (y en la cola sin conexión), desde la tarea de Android (`userText`) y desde iOS;
  - la callable `responderConvocatoria` acepta el comentario, y un comentario distinto actualiza la respuesta.
- **Verificación:**
  - dominio (`bandeja.test.ts`): la respuesta de cada acción, con texto, recortado, vacío y con «Confirmar»;
  - servicio push: la categoría con las tres acciones y el campo de texto, y la callable con lo escrito, también desde la tarea de Android;
  - `PushContext`: con la app abierta, la respuesta con el motivo «Otro» y el texto;
  - funciones: la validación del comentario y, en el emulador, guardarlo, repetirlo, cambiarlo y borrarlo al confirmar;
  - comprobado que los tests fallan si el texto no llega o no se guarda en cualquiera de los caminos, si falta el botón o su campo, o si la callable no lo valida, no lo escribe o no actualiza un comentario nuevo;
  - 1.369 tests de la app y 72 de funciones; typecheck, lint y formato limpios;
  - caso NP-10 de `QA_MANUAL.md` (en un _development build_).

### BL-20 · Zona horaria de cada club en los avisos push (2026-12-06)

- **Hecho** (ADR-0085):
  - `configuracion.zona_horaria` del club, opcional: la peninsular (por defecto) o la de Canarias, en «Club e identidad» → Configuración;
  - `notificar` lee la zona de cada club (`zonaDelClub`) y pinta con ella las fechas de los push (`renderizar(…, zona)`); los horarios de las funciones programadas y la bandeja no cambian;
  - reglas: solo esas dos zonas, o ninguna.
- **Verificación:**
  - funciones: la zona del club (también una que no es de la lista) y el mismo entrenamiento a las 18:00 peninsulares y a las 17:00 en Canarias, en el texto y en el emulador;
  - app: el formulario del club con la zona por defecto, la guardada y la elegida, y la pantalla que la cambia;
  - reglas (`club-bl20.test.ts`): las dos zonas o ninguna; otra zona, otro tipo, el entrenador u otro club, no;
  - comprobado que los tests fallan si las reglas admiten otra zona o no admiten el campo, si `notificar` o `renderizar` no usan la zona, si se acepta una zona fuera de la lista, si no se guarda o no se carga, o si la pantalla no la cambia;
  - 1.366 tests de la app, 327 de reglas en 24 ficheros y 71 de funciones; typecheck, lint y formato limpios;
  - caso NP-09 de `QA_MANUAL.md`.

### BL-08 · Género del jugador en su ficha (2026-12-06)

- **Hecho** (ADR-0084):
  - `genero` opcional (masculino o femenino) en `privado/datos`, con la misma lectura y escritura que la fecha de nacimiento; en la ficha del coordinador, solo para jugadores;
  - «Disponibles» agrupa y filtra por la categoría de su edad y su género (una mixta admite a cualquiera; sin género, como antes);
  - asignar a un equipo de otro género avisa como la edad fuera de rango (un solo aviso si fallan las dos), deja el chip «Otro género» y registra `excepcion_genero` en la auditoría.
- **Verificación:**
  - dominio (`edad.test.ts`, `asignacion.test.ts`): la categoría por edad y género, el aviso (solo género, edad y género, mixta, sin género), forzarlo, quitarlo y el plan con las dos excepciones; agrupar y filtrar «Disponibles»;
  - servicios: la auditoría `excepcion_genero` y los datos para asignar con el género;
  - pantallas: la ficha con el género solo para jugadores (y sin indicar) y la asignación a un equipo femenino con el aviso, el chip y las excepciones;
  - reglas (`personas-bl08.test.ts`): quién lo escribe y lo lee, solo los dos valores y la acción de auditoría;
  - comprobado que los tests fallan si las reglas aceptan otro valor, no admiten el campo o la acción, si el género no cuenta al proponer, avisar o filtrar, si no se audita, no se lee, no se guarda o no se muestra en el aviso o la plantilla;
  - 1.365 tests de la app y 324 de reglas en 23 ficheros; typecheck, lint y formato limpios;
  - caso CO-09 de `QA_MANUAL.md`.

### BL-14 · Lesiones de los jugadores externos (2026-12-06)

- **Hecho** (ADR-0083):
  - resumen `disponibilidad/{jugador}` con solo `lesion_activa`, que recalcula una función al escribir la salud del jugador (`disponibilidadSalud`, en una transacción) y lee el staff de cualquier equipo;
  - la convocatoria lo usa para los externos: indicador «● Lesión», la lista para añadirlos y el aviso al publicar un partido; el resumen de bienestar, para el riesgo del externo convocado;
  - las sanciones no cambian: las que cuentan para un externo son las de este equipo, que su entrenador ya veía (ADR-0052);
  - el seed y el backfill del demo escriben el resumen de sus lesiones.
- **Verificación:**
  - dominio: los lesionados del resumen en los indicadores y en los conflictos;
  - servicios: la consulta del resumen (sin filtro de borrado lógico) y que sin conexión no impida convocar; el contexto de la convocatoria con los lesionados;
  - pantallas: el externo lesionado en la lista, en su fila y en el aviso al publicar, y su riesgo alto en el resumen de bienestar;
  - reglas (`disponibilidad-bl14.test.ts`): la lee el staff de cualquier equipo y el coordinador (también como lista); no la leen jugadores, familias, pendientes, bloqueados ni otros clubes; nadie la escribe; el seed con sus resúmenes;
  - funciones: el criterio de lesión activa y, en el emulador, el resumen al crear, dar de alta y borrar incidencias;
  - comprobado que los tests fallan si las reglas dejan leer a cualquiera, no dejan al ayudante o dejan escribir; si el criterio olvida el alta; si la convocatoria o el resumen de bienestar no usan el resumen; si se filtra por borrado lógico o si un fallo de lectura impide convocar;
  - 1.360 tests de la app, 319 de reglas en 22 ficheros y 69 de funciones; typecheck, lint y formato limpios;
  - caso CV-09 de `QA_MANUAL.md`.

### BL-15 · Zonas del cuerpo predefinidas (2026-12-06)

- **Hecho** (ADR-0082):
  - lista de 36 zonas en cuatro regiones, con lado izquierdo y derecho donde aplica (`domain/salud/zonas.ts`), y «Otra zona» para escribirla;
  - un selector con buscador (`ZonaField`) en el reporte del jugador o su familia, el formulario del staff y cada molestia del formulario de bienestar; en una enfermedad, «Sin zona»;
  - se guarda el código en el mismo campo `zona` (modelo y reglas sin cambios) y se muestra su nombre en es/en (`useTextoZona`): en las listas y el detalle de salud, en «Mi salud» y en el resumen del entrenador;
  - lo escrito antes de la lista se ve tal cual y se edita como «Otra zona»; el seed y el backfill del demo ya escriben códigos.
- **Verificación:**
  - dominio (`zonas.test.ts`, `salud.test.ts`, `bienestar.test.ts`): el catálogo y sus nombres en los dos idiomas, de lo guardado al formulario y vuelta, y los errores (falta, fuera de la lista, «Otra» sin texto o demasiado largo);
  - pantallas (`bienestar-salud-screens.test.tsx`): elegir y buscar la zona (por nombre y por región), «Otra zona» con su texto, editar una zona escrita antes, una enfermedad sin zona y los nombres en el detalle, «Mi salud» y el resumen;
  - comprobado que los tests fallan si se guarda «otra» en vez del texto, si se acepta una zona fuera de la lista, si se muestra el código en vez del nombre, si «Otra zona» no deja escribir, si lo de antes no se abre como «Otra» o si una enfermedad no puede ir sin zona;
  - 1.355 tests de la app; tests de reglas del seed y de bienestar y salud en verde; typecheck, lint y formato limpios;
  - caso SA-06 de `QA_MANUAL.md`.

### BL-10 · Historial de eventos por tramos (2026-12-06)

- **Hecho** (ADR-0081):
  - el historial lee hacia atrás tramos de días consecutivos (14 días que se duplican mientras salen pocos, hasta 112) y para al reunir 30 eventos o llegar al principio (`cargarPorTramos`, `cargarTramoHistorial`);
  - al llegar al final de la lista, o con «Cargar eventos anteriores», carga el siguiente tramo; al pie, desde qué día se ven los eventos o «No hay eventos más antiguos…»; si falla, se reintenta sin perder lo cargado;
  - el equipo y el tipo filtran en la consulta (`cargarEventos` admite los tipos); las reglas y los índices no cambian.
- **Verificación:**
  - dominio (`historial.test.ts`): tramos que se duplican sin huecos, el mínimo, el máximo de 112 días, el cambio de hora y el rango vacío;
  - servicio (`eventos.service.test.ts`): una sola colección con un tipo y los tramos de `cargarTramoHistorial`;
  - pantalla (`calendario-screens.test.tsx`): primero los recientes y los anteriores al llegar al final (una sola lectura aunque se avise dos veces), el botón con un fallo y su reintento, y los filtros en la consulta;
  - comprobado que los tests fallan si el equipo o el tipo no van en la consulta, si la siguiente carga no sigue donde lo dejó la anterior, si el final de la lista reintenta tras un fallo, si un doble aviso lee dos veces, si «Reintentar» empieza desde cero o si los tramos no crecen o no paran en el mínimo;
  - 1.348 tests de la app; typecheck, lint y formato limpios;
  - caso CA-11 de `QA_MANUAL.md`.

### Corrección · Reintento y carga de la cola offline (2026-12-06)

- **Hecho** (ADR-0065):
  - si falla la red al enviar una operación con conexión, entra en la cola con el primer reintento a los 5 s; antes se reenviaba al momento;
  - la lectura de la cola guardada al iniciar sesión va en el mismo turno que los cambios: lo que se encola mientras tanto ya no la pisa, ni en memoria ni en el dispositivo.
- **Verificación:**
  - el test «si la red falla al enviar, se encola…» fallaba a veces en la suite completa: miraba la cola cuando el reintento inmediato ya la había vaciado;
  - ese test comprueba ahora que el reintento espera, y otro nuevo, que una operación encolada mientras se lee la cola guardada se suma a ella; los dos fallan sin su arreglo;
  - la suite completa pasa 3 de 3 veces (1.337 tests), cuando antes fallaba en la mitad de las ejecuciones.

### BL-11 · Editar o cancelar una serie de entrenamientos (2026-12-06)

- **Hecho** (ADR-0080):
  - los entrenamientos de una repetición semanal llevan `serie_uid`, el ID del primero; los sueltos, no;
  - al editar o cancelar uno de una serie con otros programados después se elige «Solo este entrenamiento» (por defecto) o «Este y los siguientes de la serie (N)»; el detalle dice cuántos quedan;
  - editar los siguientes lleva a cada uno solo lo que cambia: el día (todos se mueven los mismos días), el horario, el lugar, los recursos y los textos; sin salirse de la temporada y sin chocar con las franjas de antes de la propia serie;
  - en una transacción (`actualizarSerieEntrenamientos`, `cancelarSerie`): cada uno con su agenda, su convocatoria y, al editar con la convocatoria publicada, su cambio de última hora; se saltan los que ya no siguen programados;
  - cancelar los siguientes: el mismo motivo, la marca `cancelacion_serie` y una sola entrada en la auditoría;
  - un solo aviso por persona: los triggers comparten el ID de la notificación («Entrenamientos cancelados · N sesiones canceladas desde el …»), y el aviso dentro de la app dice lo mismo;
  - reglas: `serie_uid` no cambia y `cancelacion_serie` solo vale en un cancelado, con la forma exacta y de 2 a 120.
- **Verificación:**
  - dominio (`serie.test.ts`): los siguientes de la serie, qué cambia en la edición, cómo queda cada uno (también al cruzar el cambio de hora), la temporada y el resumen de la auditoría;
  - servicio (`eventos.service.test.ts`): `serie_uid` al crear, la consulta de la serie, editar y cancelar los siguientes (saltándose los que no siguen programados) y los conflictos;
  - pantallas (`calendario-screens.test.tsx`): cancelar y editar solo este o los siguientes, los conflictos con la propia serie, la temporada y quién carga la serie; aviso dentro de la app (`contexts.test.tsx`);
  - reglas (`eventos-bl11.test.ts`): positivos y negativos de `serie_uid` y `cancelacion_serie`; 316 tests en 21 ficheros;
  - funciones: el detector y los textos, y en el emulador tres cancelaciones que dan un solo aviso y un solo push por persona;
  - comprobado que los tests fallan si:
    - las reglas dejan cambiar `serie_uid`, poner la marca a un programado, con un total de 1 o con otros campos;
    - el trigger no comparte el ID;
    - un entrenamiento suelto lleva `serie_uid`;
    - se cuelan los de otra serie o falta la marca;
    - no se excluye la propia serie de los conflictos o no se comprueba la temporada;
    - el jugador carga la serie o se cancela la serie sin elegirlo;
    - se pisan los textos propios de cada entrenamiento;
  - 1.336 tests de la app; typecheck, lint y formato limpios;
  - caso CA-10 de `QA_MANUAL.md`.

### BL-16 · Anular una incidencia con el acta cerrada (2026-12-06)

- **Hecho** (ADR-0079):
  - en el resumen de un partido con el acta cerrada, el coordinador toca un gol, una tarjeta o un cambio y lo anula, con la temporada del partido abierta;
  - si otra incidencia depende de ella (el gol de quien entró en el cambio, la segunda amarilla de la primera), se dice cuál hay que anular antes;
  - en un batch (`anularConActaCerrada`): la incidencia, el marcador, las estadísticas del partido que cambian, las sanciones de los afectados y la auditoría «Corrección de acta»;
  - las sanciones se reproducen con todas las actas del equipo en la temporada, en el orden del cierre, y se aplica la diferencia a lo guardado (se respetan los ajustes a mano); la que ya no corresponde se anula y la que ahora corresponde se crea con los descuentos de después;
  - reglas: con el acta cerrada y la temporada abierta, el coordinador marca `anulada` (no la quita), baja el marcador y recalcula las estadísticas sin subir goles, asistencias ni tarjetas.
- **Verificación:**
  - dominio (`correccionActa.test.ts`): anular sin dejar el partido incoherente, filas que cambian, afectados, si jugó otro partido, orden del cierre, reproducción de las sanciones y sus ajustes (roja, segunda amarilla, sanción que nacería cumplida, ciclo de amarillas que se desplaza y restauración, cambio anulado con un ajuste a mano y sanciones a mano);
  - servicio (`partido.service.test.ts`): el batch de la segunda amarilla (con un suplente que entró sin minutos en otro partido), la sanción que ya estaría cumplida, un gol y los conflictos;
  - pantalla (`partido-screens.test.tsx`): anular desde el resumen, el aviso de la que depende, el entrenador y la temporada cerrada sin la opción;
  - reglas (`partido-bl16.test.ts`): el batch, la restauración y los negativos; 308 tests en 20 ficheros;
  - comprobado que los tests fallan si:
    - las reglas dejan subir goles o tarjetas, recuperar una incidencia anulada, tocar una temporada cerrada, subir el marcador o cambiar `titular`;
    - un suplente sin minutos cuenta como que no jugó;
    - se pisa lo ajustado a mano o se descuenta aunque haya jugado;
    - se anula sin comprobar la coherencia o con la temporada cerrada;
    - cambian las sanciones a mano creadas después del cierre;
  - 1.306 tests de la app; typecheck, lint y formato limpios;
  - caso PV-10 de `QA_MANUAL.md`.

### BL-19 · Elegir la temporada en las estadísticas (2026-12-05)

- **Hecho** (ADR-0078):
  - chips «Temporada» (la activa y las 2 anteriores, como el historial) en «Mis estadísticas», las del tutelado, las del equipo y las del club;
  - en otra temporada se usa el equipo en el que la persona figuraba con su rol; si fueron varios, chips «Equipo»; si no hubo ninguno, se dice y se puede volver;
  - el equipo abierto desde la tabla del club y el jugador abierto desde el ranking llegan con su temporada (`temporadaUid`);
  - una temporada pasada se calcula a su último día (ADR-0057). Las lesiones cuentan si estaban abiertas ese día (`lesionActivaEn`) y el bienestar posterior no entra;
  - la temporada aparece bajo el título de la vista que se comparte y en el subtítulo del PDF;
  - reglas: el staff de un equipo de otra temporada lee las estadísticas de sus partidos (`wasStaffOf`). Su bienestar y su salud no, y la pantalla lo explica en su lugar.
- **Verificación:**
  - dominio (`stats.test.ts`): lesiones abiertas en una fecha, con el alta después, el mismo día o sin alta;
  - pantallas (`estadisticas-screens.test.tsx`):
    - jugador que elige 2024/25 (equipo, fechas cargadas, datos, sus lesiones, PDF) y vuelve;
    - sin equipo aquella temporada;
    - entrenador con dos equipos de entonces, sin bienestar ni salud;
    - el staff con un jugador de otra temporada;
    - la tabla del club de 2024/25 con las lesiones abiertas al terminar;
    - el equipo de otra temporada visto por el coordinador;
  - reglas (`estadisticas-bl19.test.ts`): positivos del entrenador y el ayudante de entonces y negativos (otro entrenador, rol distinto, jugador, bloqueado, otro club, bienestar y salud); 300 tests en 19 ficheros;
  - comprobado que los tests fallan si:
    - el bienestar posterior entra en el cálculo;
    - el staff ve la salud de otra temporada;
    - las lesiones se cuentan con la fecha de hoy;
    - la regla no comprueba el rol;
    - falta la regla nueva;
  - 1.285 tests de la app; typecheck, lint y formato limpios;
  - caso ES-09 de `QA_MANUAL.md`.

### BL-17 · Corregir el minuto de una incidencia (2026-12-05)

- **Hecho** (ADR-0077):
  - en el timeline del partido en vivo, el entrenador o el ayudante tocan un gol, una tarjeta o un cambio y eligen otro minuto, con el partido empezado o terminado y el acta abierta;
  - el minuto queda dentro de su parte, hasta el final si ya terminó;
  - no se guarda si deja el partido incoherente (un gol antes de que entre quien lo marca, una segunda amarilla antes de la primera…), y se dice qué incidencia no cuadra; solo cuenta lo que estropea el cambio;
  - `partido.service.corregirMinutoIncidencia` escribe solo `minuto` y `minuto_anadido`;
  - el aviso de gol a quien sigue el partido salta con un gol nuevo, no al reordenarse los goles ni al deshacer el último (antes daba un aviso falso).
- **Verificación:**
  - dominio (`partido.test.ts`): qué se corrige, límites de la parte, ajuste a los límites, gol antes de entrar, cambio después de un gol, amarillas y expulsión (también del rival) y un partido que ya no cuadraba;
  - servicio: solo minuto, añadido y auditoría;
  - pantalla (`partido-screens.test.tsx`): corregir y guardar (y sin cambios no escribe), el aviso de incoherencia, con el acta abierta tras el partido, el jugador y el coordinador sin poder corregir, y el aviso de gol solo con un gol nuevo;
  - reglas (`partido-fase7.test.ts`): positivos del entrenador y el ayudante, y negativos de la parte u otro campo, otro equipo, el jugador y el acta cerrada (297 tests entonces);
  - saltarse la validación o avisar con cualquier cambio de los goles rompe los tests;
  - typecheck, lint y formato limpios;
  - caso PV-09 de `QA_MANUAL.md`.

### Corrección · Progreso de una incidencia de salud (2026-12-05)

- **Hecho:** el detalle de una incidencia espera también al seguimiento antes de pintarse. Antes enseñaba un momento «0 %» de progreso, y el test «detalle del staff…» fallaba de forma intermitente al leer ese «0 %».
- **Verificación:** test nuevo (sin el seguimiento no se enseña el progreso), que falla sin el arreglo; el fichero pasa 10 de 10 veces, cuando antes fallaba entre una de cada cuatro y dos de cada tres.

### BL-13 · Convocatoria propuesta sin lesionados ni sancionados (2026-12-05)

- **Hecho** (ADR-0076):
  - una convocatoria nueva propone la plantilla sin los lesionados y, si es un partido, sin los sancionados (`propuestaConvocatoria`, los mismos criterios que los indicadores);
  - el formulario espera a las lesiones y sanciones antes de enseñar la lista; si no se pueden leer, propone toda la plantilla;
  - una nota dice a quién se ha dejado sin marcar y desaparece al volver a marcarlos;
  - al editar una convocatoria guardada se respeta su selección.
- **Verificación:**
  - dominio (`convocatorias.test.ts`): partido, entrenamiento y sin datos;
  - pantalla (`convocatorias-screens.test.tsx`):
    - en un entrenamiento, sin el lesionado pero con la sancionada;
    - en un partido, sin los dos, con la nota que cambia al marcar y el aviso de conflicto si se publica con ellos;
    - publicar lo propuesto sin avisos;
    - la espera y el fallo de la carga;
    - una convocatoria guardada;
  - proponer toda la plantilla, o no esperar a la carga, rompe los tests;
  - typecheck, lint y formato limpios;
  - caso CV-01 de `QA_MANUAL.md` actualizado.

### BL-22 · Caché offline y cola cifradas en el dispositivo (2026-12-05)

- **Hecho** (ADR-0075):
  - `almacen-seguro.service` cifra con AES-256-GCM (`expo-crypto`) todo lo de la caché y la cola antes de AsyncStorage. Cada valor lleva un nonce nuevo y su clave como datos asociados, y se guarda como `fgc1:` + base64;
  - la llave es del dispositivo: se crea la primera vez y va al almacén seguro del sistema (`expo-secure-store`, `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`). El plugin la excluye de la copia y de la transferencia de Android;
  - nunca se escribe en claro: sin almacén seguro, la caché no se guarda y la cola se queda en memoria. Leer en ese caso no borra nada;
  - lo que no se puede descifrar (sin cifrar, de otra llave o dañado) se borra y cuenta como vacío;
  - UTF-8 propio en `domain/offline/cifrado`;
  - dependencias con `npx expo install` (`expo-crypto` y `expo-secure-store`), y el plugin de `expo-secure-store` en `app.config.ts` con el mismo texto de Face ID.
- **Verificación:**
  - dominio (`offline/cifrado.test.ts`): UTF-8 igual que `TextEncoder` y `TextDecoder` (acentos, emojis, sustitutos sueltos, textos largos) y la marca del formato;
  - servicio (`almacen-seguro.service.test.ts`, con AES-GCM real de `node:crypto` en el mock):
    - nada en claro y otro nonce cada vez;
    - una sola llave aunque se pida a la vez, que sigue sirviendo tras reiniciar;
    - un valor copiado a otra clave no se lee;
    - lo sin cifrar, dañado o de otra llave se borra;
    - una llave dañada se sustituye;
    - sin almacén seguro no se escribe ni se borra nada;
  - quitar los datos asociados, o crear una llave nueva cuando falla el almacén seguro, rompe los tests;
  - `offline.service.test.ts` y `ConnectivityContext.test.tsx` comprueban la caché y la cola cifradas;
  - 1.259 tests de la app en verde;
  - typecheck, lint y formato limpios;
  - `expo config` con `allowBackup: false`, las reglas de copia de `expo-secure-store` y el texto de Face ID;
  - `expo-doctor` 20/20 y `expo export` de Android;
  - caso SE-05 de `QA_MANUAL.md` para el dispositivo.

### BL-23 · Exportar los eventos sin convocatoria y las incidencias de partido (2026-12-05)

- **Hecho** (ADR-0074):
  - `eventos[]` de cada jugador: entrenamientos y partidos de sus equipos de cualquier temporada que no están en sus convocatorias, con su asistencia, las estadísticas del partido y un resumen del evento sin el pase de lista ni la alineación;
  - `incidencias[]` de los partidos en los que estuvo presente: las que lo señalan (gol, tarjeta, cambio, asistencia de gol), en el orden del partido;
  - reglas: el jugador y su familia leen las incidencias en las que aparece el jugador, también de temporadas anteriores o como externo;
  - los apartados que fallan (`eventos`, `incidencias_partido`) quedan una sola vez en `no_disponible`.
- **Verificación:**
  - dominio (`rgpd/exportacion.test.ts`): resumen del evento sin datos de compañeros, cuándo buscar la asistencia e incidencias propias sin repetir y ordenadas;
  - servicio (`exportacion.service.test.ts`): eventos de dos temporadas, evento cubierto por la convocatoria, sin registro en el pase de lista, incidencias solo si estuvo presente y fallo parcial;
  - reglas (`tests/rules/exportacion-bl23.test.ts`): positivos del jugador y la familia por cada campo, y negativos de otro jugador, otra familia, otro staff, la incidencia ajena y el partido entero;
  - typecheck, lint y formato limpios;
  - QA RG-01 actualizado.

### BL-12 · Equipo activo del entrenador entre sesiones (2026-12-05)

- **Hecho** (ADR-0073):
  - `EquipoActivoProvider`, con el hook `useEquipoPreferido`, guarda el equipo elegido en los ajustes del dispositivo (`ajustes.service`, `equipo-activo:{uid}:{clubId}`) y lo recupera al abrir la app, también tras cerrar sesión;
  - es por usuario y club;
  - si el equipo ya no es suyo (otra temporada u otro staff), vuelve al primero;
  - una elección hecha antes de terminar la lectura no se pisa;
  - con otro rol no se lee ni se escribe nada.
- **Verificación:**
  - tests de `entrenador/entrenador-inicio.test.tsx`: se guarda al elegir, se recupera, equipo que ya no es suyo, otro club u otro usuario, elección antes de la lectura y otro rol;
  - el de la elección antes de la lectura falla si se invierte la prioridad;
  - typecheck, lint y formato limpios;
  - caso CA-09 de `QA_MANUAL.md` para el dispositivo.

---

## Fase 12 · Cierre

### Hecho

- **Accesibilidad** (ADR-0070):
  - auditoría de contraste de todas las parejas de colores en los dos temas (`ui/tokens.test.ts`: texto ≥ 4,5:1 y controles ≥ 3:1). Se ajustaron el rojo y el ámbar del tema claro y el fondo de error y las pestañas del oscuro, y se añadieron los tokens `control`, `overlay`, `onError` y `onSuccess`;
  - auditoría de áreas táctiles (≥ 44 px), rol y nombre accesible de cada elemento pulsable y etiqueta de cada campo, al final de **cada test** de la app (`test/utils/accesibilidad.ts`, en `vitest.setup.ts`).
- **Modo oscuro completo:** ningún color fijo en vistas y componentes (lo comprueba un test), velos de los modales y texto sobre rojo o verde del tema, calendario que cambia con el tema, barra de estado que sigue al fondo y bandeja con la cabecera de marca.
- **Rendimiento** (RNF-001, ADR-0071):
  - solo los 4 pesos de Inter y la familia Ionicons: los recursos del bundle de Android pasan de 10 MB a 1,8 MB y los módulos, de 1.886 a 1.819;
  - `VirtualList` (FlatList) en personas del club, bandeja e historial.
- **Biometría** (ADR-0066): `expo-local-authentication`, ajuste por dispositivo y usuario en el Perfil, bloqueo al volver de segundo plano tras más de 5 minutos o al arrancar con la sesión guardada, pantalla de bloqueo que tapa la app sin desmontarla y «Cerrar sesión» siempre disponible.
- **Exportar mis datos** (ADR-0068): JSON `futbolgestor.mis-datos.v1` compartible desde el Perfil, con la cuenta, la pertenencia a cada club, la ficha propia y la de los tutelados (bienestar con el ciclo, salud, sanciones, documentos y convocatorias con respuesta, asistencia y estadísticas). Lo que no se puede leer se indica sin que falle el resto.
- **Introducción de primer uso** (ADR-0067): tres pantallas por rol que se pueden saltar, una vez por usuario y rol en cada dispositivo, y «Ver la introducción» en el Perfil.
- **Política de privacidad y términos** (§14): pantallas con texto provisional, enlazadas al completar el perfil y desde el Perfil.
- **Limpieza de ficheros huérfanos** de documentos médicos (ADR-0069): función programada semanal `limpiezaHuerfanos`; `npm run test:functions` arranca también el emulador de Storage.
- **Build y despliegue** (ADR-0072):
  - `minSdkVersion` 29 con `expo-build-properties`;
  - icono y splash provisionales de marca;
  - EAS Update (`runtimeVersion` por versión de la app);
  - `eas.json` final con un entorno de variables por perfil y el envío a Google Play;
  - `google-services.json` opcional para el push en Android;
  - texto del permiso de Face ID en ES/EN;
  - sin copia de seguridad de Android.
- **Dependencias:** las nuevas con `npx expo install` (`expo-local-authentication`, `expo-build-properties`, `expo-splash-screen` y `expo-updates`). `npm audit fix` sin `--force` deja las funciones sin avisos y la app en 7 (ver «Pendiente»).
- **Ajustes:** los destinos de notificaciones pendientes se abren cuando el panel ya está montado. `.env.example` deja vacío `EXPO_PUBLIC_EMULATOR_HOST`: así funciona a la primera en el emulador de Android y en el simulador de iOS.
- **Documentación:** `QA_MANUAL.md` cerrado (casos de la Fase 12 y tabla de ejecución), `SETUP.md`, `DEPLOY.md` completo (credenciales, EAS Build y Update, build `preview`, Google Play y App Store), `ARCHITECTURE.md` con los diagramas definitivos, `DATA_MODEL.md` (datos en el dispositivo y formato de la exportación), RNF de `TRACEABILITY.md`, `README.md` y backlog (BL-22…BL-24).

### Verificación (criterios de aceptación de la fase y §19)

| Criterio                                                   | Resultado                                                                                                                                                                                                                                          |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accesibilidad: auditoría de contraste y tamaños            | ✅ 95 comprobaciones de contraste y de colores fijos (`ui/tokens.test.ts`) y auditoría de accesibilidad al final de cada uno de los 1.228 tests. Solo encontró infracciones en el test del propio mock, que monta pulsables sin estilo a propósito |
| Rendimiento (RNF-001)                                      | 🟨 Medidas aplicadas y medidas con `expo export` (recursos de 10 MB a 1,8 MB). La medida de ≤ 2 s en 4G se hace en el dispositivo (RN-01)                                                                                                          |
| Modo oscuro completo                                       | ✅ Test sin colores fijos; QA AC-03                                                                                                                                                                                                                |
| Biometría, exportar mis datos y onboarding                 | ✅ `App.test.tsx` (introducción y bloqueo de principio a fin), `contexts/seguridad-introduccion.test.tsx`, `perfil/privacidad.test.tsx`, servicios y dominio; reglas `exportacion-fase12.test.ts`                                                  |
| `QA_MANUAL.md`, `SETUP.md`, `DEPLOY.md`, `ARCHITECTURE.md` | ✅ Completos                                                                                                                                                                                                                                       |
| `eas.json` final y build `preview` documentado             | ✅ `DEPLOY.md` 2.4–2.5. La configuración nativa se comprobó con `expo prebuild` (`minSdkVersion=29`, `allowBackup=false`, permisos de biometría, splash). El build en la nube necesita una cuenta de EAS (QA BU-01)                                |
| RF-001…RF-022 trazados                                     | ✅ `TRACEABILITY.md`                                                                                                                                                                                                                               |
| RNF-001…RNF-011 con evidencia o justificación              | ✅ Todos; RNF-001 en 🟨 hasta la medida en el dispositivo                                                                                                                                                                                          |
| `npm test`                                                 | ✅ Typecheck + 1.228 tests en 79 ficheros (136 nuevos). Cobertura: 96,5 % de líneas; `domain/` 99,7 %, `services/` 98,5 %, ViewModels 95,5 %                                                                                                       |
| Reglas                                                     | ✅ 282 tests en 17 ficheros (10 nuevos)                                                                                                                                                                                                            |
| Funciones                                                  | ✅ 64 tests en 9 ficheros (3 nuevos, uno con el emulador de Storage)                                                                                                                                                                               |
| Bundle y `expo-doctor`                                     | ✅ `expo export` de Android (1.819 módulos) y 20/20                                                                                                                                                                                                |
| Ninguna View importa Firebase; i18n ES/EN completo         | ✅ ESLint `no-restricted-imports` y test de completitud de claves                                                                                                                                                                                  |
| Lint, typecheck y formato                                  | ✅ En raíz, app y funciones                                                                                                                                                                                                                        |
| App en Expo Go y en un _development build_ con el emulador | ⬜ QA en dispositivo (HP-00 y la tabla «Ejecución» de `QA_MANUAL.md`)                                                                                                                                                                              |

### Desviaciones

- **iOS 16.4+** en lugar de iOS 14+: lo impone el SDK 58 (ADR-0011).
- **Biometría por dispositivo**, no por cuenta, y bloqueo también al arrancar con la sesión guardada (ADR-0066).
- **Sin cifrado propio** de la caché y la cola: se usan el cifrado del sistema y la exclusión de la copia de seguridad (ADR-0066, BL-22; resuelto después de la Fase 12 con ADR-0075).
- **Exportación:** la asistencia y las estadísticas salen de los eventos convocados (ADR-0068, BL-23; resuelto después de la Fase 12 con ADR-0074).
- **Icono, splash y textos legales provisionales** (BL-24).

### Pendiente o deuda conocida

- **QA en dispositivo real:** todos los casos de la tabla «Ejecución» de `QA_MANUAL.md`, incluida la medida en 4G (RN-01) y el build `preview` (BU-01). Necesita un proyecto de EAS (`eas init`) y, para el push en Android, el `google-services.json`.
- **Publicación:** proyecto de Firebase real, variables de EAS, credenciales y fichas de las tiendas (`DEPLOY.md`, lista de comprobación).
- **Dependencias** (`npm audit`, nada en el bundle de la app):
  - en la app quedan `@grpc/grpc-js` (lo usa el build de Node de Firestore, no el de React Native) y `minimatch` (de `@expo/fingerprint`, herramienta de build); su arreglo exige bajar de versión `firebase` o `expo` (`--force`);
  - en la raíz, las de `firebase-tools` y `@firebase/rules-unit-testing` (desarrollo);
  - se revisan al actualizar Expo o Firebase.

---

## Fase 11 · Offline

### Hecho

- **Decisión sobre la caché de Firestore** (ADR-0064): en React Native, `@firebase/firestore` 4.20 solo tiene caché en memoria (la persistente necesita IndexedDB y LocalStorage). Lo que hay que ver sin conexión tras reiniciar la app lo guarda un `CacheService` propio.
- **`CacheService`** (`services/cache.service.ts`): AsyncStorage con TTL de 7 días y JSON que conserva las fechas (`domain/offline/serializacion`).
  - `suscribirConCache`: primero lo guardado y después el servidor; solo se guarda lo que confirma el servidor. Hasta esa confirmación, lo que saca la caché en memoria (vacío o «no existe» sin conexión) no sustituye a lo guardado. Las suscripciones base pasan `meta.fromCache`.
  - Con caché: perfil, miembro, solicitud, club y temporada (se abre la app sin conexión con sesión previa), personas y equipos, mis convocatorias, cada convocatoria y la respuesta propia, el calendario (rangos que tocan ±30 días) y cada evento. `cargarConCache` para las estadísticas propias (jugador y familia).
  - Se borra al cerrar sesión. El cierre de sesión sin conexión ya no se queda esperando al borrado del dispositivo del push.
- **`OfflineSyncService`** (`services/offline-sync.service.ts`) y dominio puro `domain/offline/cola` (ADR-0065):
  - cola persistente por usuario de las cinco operaciones: responder a una convocatoria, pasar lista, validar la asistencia del partido, formularios de bienestar y reportes de salud;
  - una operación por objetivo (la última manda), envío en orden, backoff exponencial (5 s → 5 min) ante fallos de red, rechazo con motivo de lo que no admite el servidor, y hasta 8 intentos ante errores desconocidos;
  - last-write-wins con la fecha de la acción (`accionEn`) en las respuestas (`respondido_en`), la asistencia (`registrado_en` por fila, y el resumen del evento refleja lo que queda) y el bienestar (`actualizado_en`);
  - reporte de salud con ID fijo e idempotente; la respuesta fuera de plazo se rechaza en el servicio («Las respuestas están cerradas.»).
- **`ConnectivityContext`**: NetInfo, `ejecutar` (al momento con conexión, como antes; a la cola sin conexión o si falla la red), sincronización al reconectar y en cada reintento, avisos de lo sincronizado y de lo rechazado, `pendienteDe(clave)` para los marcadores.
- **UI:**
  - `OfflineBanner` bajo la cabecera: «Modo offline · Datos actualizados el {fecha}», los cambios pendientes y «Sincronizando…»;
  - `PendienteChip` «Pendiente de sincronización» en la respuesta a la convocatoria, el pase de lista (con la lista guardada), los formularios de bienestar (sin «Rellenar») y los reportes de «Mi salud»;
  - `useSubmit` no intenta sin conexión lo que no está en la cola y avisa («Sin conexión: esta acción necesita internet…»): estructura, publicar convocatorias, partido en vivo, acta y el resto de escrituras;
  - la acción rápida de la notificación con la app abierta también pasa por la cola.

### Verificación (criterios de aceptación de la fase)

| Criterio                                            | Resultado                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tests de la cola (reintento, idempotencia, rechazo) | ✅ `offline.service.test.ts` (17 tests): sustitución por objetivo, orden, backoff 5 s → 10 s → 20 s y parada tras un fallo de red, rechazo con su motivo, error desconocido hasta el máximo, reenvío con el mismo ID, cola por usuario con fechas; caché con TTL, primero lo guardado, dato sin confirmar en espera, carga puntual      |
| Dominio                                             | ✅ `offline.test.ts` (11 tests): serialización, claves, backoff, decisión tras error, last-write-wins y ventana del calendario                                                                                                                                                                                                          |
| Contexto y UI sin conexión                          | ✅ `ConnectivityContext.test.tsx` (14 tests): encolar sin conexión, enviar al momento, encolar si falla la red, sincronizar al reconectar con aviso, rechazo con motivo, reintento pendiente, cola al abrir la app, banner y `useSubmit`; pantallas de respuesta, pase de lista, bienestar, «Mi salud» y bloqueo sin conexión (9 tests) |
| Last-write-wins en los servicios                    | ✅ respuesta (servidor posterior, fuera de plazo), asistencia por fila con el resumen, bienestar y reporte idempotente                                                                                                                                                                                                                  |
| `npm test` (typecheck + Vitest)                     | ✅ 1092 tests en 72 ficheros (55 nuevos); cobertura global del 96,6 % de líneas (dominio offline, 100 %; `cache.service`, 98,2 %; `offline-sync.service`, 97,3 %; `ConnectivityContext`, 98 %)                                                                                                                                          |
| `npm run test:rules`                                | ✅ 272 tests en 16 ficheros (2 nuevos: el reporte con ID fijo se crea, un reenvío se deniega y el jugador lo puede leer)                                                                                                                                                                                                                |
| HP-08 y CL-01                                       | ⏳ Guion en `QA_MANUAL.md`: necesita un dispositivo o emulador con modo avión                                                                                                                                                                                                                                                           |
| Bundle                                              | ✅ `expo export --platform android` (1868 módulos)                                                                                                                                                                                                                                                                                      |
| Lint, typecheck y formato                           | ✅ En raíz, app y funciones                                                                                                                                                                                                                                                                                                             |

### Desviaciones

- La persistencia de Firestore no existe en React Native; la caché persistente es propia y cubre la lista de §13 más la sesión, para abrir la app sin conexión (ADR-0064).
- Last-write-wins compara la hora del dispositivo al actuar con la del servidor al guardar, porque las reglas exigen `request.time` en `registrado_en` y `respondido_en` (ADR-0065).
- Sin conexión no se intenta ninguna escritura fuera de la cola, no solo las que §13 prohíbe: se quedarían esperando hasta reconectar (ADR-0065).
- Las estadísticas de otros jugadores no se guardan en el móvil del staff (privacidad, ADR-0064).

### Pendiente o deuda conocida

- **QA en dispositivo real:** HP-08 y CL-01 (modo avión y red inestable), además de los pendientes de fases anteriores.
- **Cifrado** de la caché y de la cola en el dispositivo (AsyncStorage no cifra): valorado en la Fase 12 (ADR-0066, BL-22). Resuelto con ADR-0075.

---

## Fase 10 · Documentos médicos

### Hecho

- **Reglas** (ADR-0017 y ADR-0063):
  - Firestore: el entrenador lee los documentos de los jugadores de su equipo **actual** (`persona.equipo_uid`, como Storage), no los del equipo de la subida; nueva acción de auditoría `descarga_documento`;
  - Storage: un fichero subido no se sobrescribe (`resource == null`); PDF o imagen de menos de 10 MB; borra solo el coordinador.
- **Dominio puro** (`domain/documentos/documentos.ts`, 100 % de líneas): tipos, formatos admitidos, tamaño para mostrar, caducidad (caduca pronto a 30 días o menos, `thresholds.documentos.diasAvisoCaducidad`; el día de la caducidad aún vale), formulario con su validación, orden de las listas (primero lo que requiere atención), estado por jugador y nombre seguro del fichero temporal.
- **Servicios:**
  - `documentos.service`: lecturas por jugador (una consulta por igualdad para cada uno; `unirSuscripciones` pasa a `firestore-base`) y del club (coordinador); subida idempotente (ID fijado al elegir el fichero, primero Storage y después los metadatos; en un reintento no vuelve a subir el fichero); edición de metadatos; borrado lógico en Firestore y real en Storage; **ver y descargar** registran el acceso en la auditoría a la vez que se genera la URL (si el registro falla, no se abre);
  - `ficheros.service` (`expo-file-system` 58, nuevo): cámara o galería (foto reducida a 2048 px, JPEG 0,8) o PDF (`File.pickFileAsync`); descarga a una carpeta temporal de la caché que se vacía antes de cada apertura y al salir de la pantalla; visor del sistema (`File.preview`: Quick Look en iOS, `ACTION_VIEW` en Android) o, si no hay, la hoja de compartir.
- **Pantallas** (`shared/documentos/`, en la pila de Gestión):
  - **Documentos** de un jugador: «Mis documentos» (jugador), «Documentos» del tutelado con selector (familiar) y los de un jugador para el entrenador y el coordinador; tarjetas con tipo, fecha, tamaño, formato y caducidad («Caduca en N días», «Caducado el…»); «Ver» y «Descargar»; «Subir documento» (coordinador y familia); «Editar» y «Eliminar» con confirmación (coordinador); con `documentoId` (notificación) busca el jugador y destaca el documento;
  - **Subir o editar**: cámara, galería o PDF con el fichero elegido y su tamaño, nombre propuesto, tipo, fecha (no futura) y caducidad opcional con «Quitar la caducidad»;
  - **Documentos del equipo** (entrenador, equipo activo) y **Documentos médicos** (coordinador, todo el club con filtro de equipo): jugadores con su número de documentos y su estado, primero los caducados, y el filtro «Requieren atención».
  - Secciones nuevas en Gestión: `documentosMedicos` (coordinador) y `documentosEquipo` (entrenador); se habilitan «Mis documentos» y «Documentos» del familiar. El ayudante no tiene la sección.
- **Aviso de caducidad** (`functions/src/scheduled/caducidad.ts`, función `caducidadDocumentos` diaria a las 09:00 `Europe/Madrid`): consulta _collection group_ de los documentos que caducan en los próximos 30 días (índice de campo `documentos_medicos.caduca_en`) y aviso a la familia del jugador y a los coordinadores con la preferencia `recordatorios`, una vez por documento y fecha. Textos `push.documento_caduca` (con `{dia}`, solo la fecha) en la app y en las funciones; la notificación abre los documentos del jugador.
- **Datos demo:** tres documentos médicos con su PDF en Storage (uno caducado, otro a punto de caducar y uno vigente); el escritor de los scripts sube ficheros al emulador de Storage y `emulator-data/` se ha regenerado con ellos.

### Verificación (criterios de aceptación de la fase)

| Criterio                                 | Resultado                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reglas de Storage, positivos y negativos | ✅ `documentos-fase10.test.ts` (14 tests): listados por jugador de cada rol (y los que no), entrenador según el equipo actual en Firestore y en Storage, metadatos solo del coordinador, subida de familia y coordinador, nadie sobrescribe un fichero, solo el coordinador borra, auditoría de accesos a nombre propio |
| `npm run test:rules`                     | ✅ 270 tests en 15 ficheros (17 nuevos, con los documentos del seed demo)                                                                                                                                                                                                                                               |
| Subida, listado, visor, caducidad        | ✅ `documentos-screens.test.tsx` (22 tests): orden y caducidad, ver y descargar con su registro, error, selector de tutelado, notificación, permisos por rol, subida con ID fijo y reintento, edición, eliminación con confirmación, listas del equipo y del club                                                       |
| Dominio y servicios                      | ✅ `documentos.test.ts` (22 tests) y `documentos.service.test.ts` (25 tests): caducidad con cambio de hora, validación, subida idempotente, borrado lógico y real, auditoría antes de abrir, visor o compartir, elección de foto o PDF                                                                                  |
| `npm test` (typecheck + Vitest)          | ✅ 1037 tests en 69 ficheros (69 nuevos); cobertura global del 96,6 % de líneas (dominio y servicios de documentos, 100 %; pantallas y ViewModels, 98–99 %)                                                                                                                                                             |
| Funciones con emulador                   | ✅ 61 tests en 8 ficheros (4 nuevos): aviso de caducidad a familia y coordinación, sin repetir, con la caducidad cambiada, con la preferencia desactivada; `{dia}` en la zona del club                                                                                                                                  |
| Seed y export                            | ✅ `npm run demo:export`: 384 + 693 documentos y 3 ficheros en Storage                                                                                                                                                                                                                                                  |
| Bundle y dependencias                    | ✅ `expo export --platform android` (1861 módulos); `expo-doctor` 20/20                                                                                                                                                                                                                                                 |
| Lint, typecheck y formato                | ✅ En raíz, app y funciones                                                                                                                                                                                                                                                                                             |

### Desviaciones

- El entrenador accede según el equipo actual del jugador, no el de la subida; `equipo_uid` del documento queda como dato informativo (ADR-0063).
- Los documentos se abren con el visor del sistema tras descargarlos a una carpeta temporal (no hay visor propio); «Descargar» usa la hoja de compartir (ADR-0063).
- El aviso de caducidad va a la familia y a la coordinación (§8.10), no al jugador, una vez por documento y fecha; un documento subido ya dentro del plazo se avisa a la mañana siguiente (ADR-0063).
- Una subida o un borrado cortados a medias pueden dejar un fichero sin metadatos, invisible para la app (ADR-0063).

### Pendiente o deuda conocida

- **QA en dispositivo real:** DM-01…DM-07 (visor del sistema y hoja de compartir en Android e iOS, cámara y selector de PDF), además de los pendientes de fases anteriores.
- **Ficheros huérfanos** de una subida o un borrado interrumpidos: limpieza semanal desde la Fase 12 (ADR-0069).

---

## Fase 9 · Notificaciones push

### Hecho

- **Cloud Functions** (`functions/src/`, 2.ª gen en `europe-west1`):
  - `lib/catalogo` (tipos, preferencias, prioridad y acciones), `lib/textos` + `lib/render` (textos en el idioma del destinatario, fechas en `Europe/Madrid`), `lib/destinatarios` (jugador, familia, staff y coordinadores vía `miembros`) y `lib/detectores` (cambios notificables, puros), ADR-0059 y ADR-0061;
  - `notifications/notificar`: bandeja con ID determinista, preferencias y un push por dispositivo en un único envío; `notifications/expo`: Expo Push API con `expo-server-sdk` 8; tickets y `push_recibos` (ADR-0060);
  - triggers: `notificarConvocatoria` (publicada, editada, cancelada y `notificacion_fallida_uids`), `notificarRespuesta`, `notificarEntrenamiento` y `notificarPartido` (cambio de última hora y cancelación con prioridad alta; inicio y acta cerrada), `notificarGol`, `notificarEquipo`, `notificarSalud` y `notificarSolicitud`;
  - programadas: `recordatorios` (cada 15 minutos: convocatoria 24 h antes, bienestar pre 2 h antes y post 1 h después) y `recibosPush` (cada 30 minutos: recibos y limpieza de tokens);
  - callables: `responderConvocatoria` (acción rápida con la app cerrada, mismas condiciones que las reglas) y `recordarConvocatoria` («Recordar a pendientes» por push, como mucho uno por jugador y hora).
- **App:**
  - `services/push.service`: permiso, canales de Android (`default` y `urgente` con `urgente.wav`), categoría `convocatoria` con «Confirmar» / «No puedo», token de Expo, primer plano sin banner, contador del icono y tarea de `expo-task-manager` para las acciones en segundo plano (Android). Sin push en Expo Go;
  - `services/notifications.service`: bandeja (lista, marcar leída, marcar todas), registro y borrado del dispositivo (al cerrar sesión) y la callable de respuesta;
  - `contexts/PushContext`: estado del permiso, registro del token, respuestas a las notificaciones y destino pendiente de los deep links; `shared/bandeja/useDestinoNotificaciones` cambia de club y de rol y navega (ADR-0062);
  - deep links `futbolgestor://n/{club}/{tipo}/{uid}` en el linking de React Navigation (`crearLinking`), resueltos en `domain/bandeja.ts` (destino por rol, datos del push, parámetros de la bandeja);
  - pantallas: **Bandeja** (campana con contador en la cabecera, lista con «Urgente» y «No leída», marcar todas), tarjeta **«Activa las notificaciones»** en el panel de cada rol y estado del push en el Perfil;
  - panel de la convocatoria: «Recordar a pendientes» envía el push y «Compartir recordatorio» mantiene la hoja nativa (ADR-0044);
  - `expo-dev-client`, `expo-notifications` (plugin con color, canal por defecto y sonido), `expo-constants` y `expo-task-manager` en las versiones del SDK 58.
- **Reglas e índices:** `push_recibos` solo para las funciones; validación de `dispositivos` (plataforma, borrar solo el propio); índices de campo para las consultas _collection group_ de los recordatorios.
- **Tests de funciones con el emulador:** `npm run test:functions` arranca el emulador de Firestore (`firebase emulators:exec`) con un servicio de push falso; CI ya lo ejecuta con Java 21.

### Verificación (criterios de aceptación de la fase)

| Criterio                        | Resultado                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tests de funciones con emulador | ✅ 57 tests en 8 ficheros (55 nuevos): detectores, textos y catálogo sin emulador; con el emulador, bandeja idempotente, preferencias, idioma, tokens inválidos y recibos, cada trigger con sus destinatarios, recordatorios programados sin duplicados, acción rápida (jugador, familia, permisos, convocatoria cerrada), la callable con `HttpsError` y «Recordar a pendientes» |
| Bandeja, permiso y deep links   | ✅ `bandeja.test.tsx` (21 tests): bandeja, campana con contador, marcar todas, tarjeta de permiso, estado en el Perfil, cambio de club y de rol antes de navegar, `crearLinking`; `bandeja.test.ts` (11 tests, dominio)                                                                                                                                                           |
| Push y acciones rápidas         | ✅ `push.service.test.ts` (21 tests): permiso, canales, categoría, token, primer plano, tarea de Android, callable, registro y borrado del dispositivo; `PushContext.test.tsx` (7 tests): registro del token, contador, toque y acciones con las credenciales del usuario, error y otro club                                                                                      |
| `npm test` (typecheck + Vitest) | ✅ 968 tests en 66 ficheros (63 nuevos); cobertura global del 96,5 % de líneas (dominio de la bandeja, 100 % de sentencias; servicios de push y bandeja, ≥ 93 %)                                                                                                                                                                                                                  |
| `npm run test:rules`            | ✅ 253 tests en 14 ficheros (dispositivos ampliado y `push_recibos`)                                                                                                                                                                                                                                                                                                              |
| HP-07 en un _development build_ | ⏳ Guion en `QA_MANUAL.md` (HP-07, NP-01…NP-08). Necesita el proyecto EAS y un dispositivo físico: no se puede ejecutar en este entorno                                                                                                                                                                                                                                           |
| Bundle y dependencias           | ✅ `expo export --platform android` (1837 módulos); `expo-doctor` 20/20                                                                                                                                                                                                                                                                                                           |
| Lint, typecheck y formato       | ✅ En raíz, app y funciones                                                                                                                                                                                                                                                                                                                                                       |

### Desviaciones

- Los recordatorios de documentos médicos que caducan (§12) pasan a la Fase 10, con su módulo (ADR-0061).
- En primer plano no se muestra el banner del sistema: el aviso inline y la bandeja ya lo cuentan (ADR-0062).
- En iOS, «Confirmar» / «No puedo» abren la app, que escribe con las credenciales del usuario; la callable con la app cerrada solo se usa en Android (ADR-0062).
- «No puedo» desde la notificación se guarda sin motivo y no crea incidencia de salud (ADR-0062).
- `notificacion_fallida_uids` sale de los tickets del envío, no de los recibos (ADR-0060).

### Pendiente o deuda conocida

- **QA en dispositivo real:** HP-07 y NP-01…NP-08 en un _development build_ Android e iOS (requiere `eas init` y `EXPO_PUBLIC_EAS_PROJECT_ID`), además de los pendientes de fases anteriores.
- **Dependencias:** `npm audit` informa de vulnerabilidades en dependencias transitivas de herramientas (`cross-spawn`, `websocket-driver`, `minimatch`, `terser`, `@grpc/grpc-js`) en la app (10) y en las funciones (2). Se revisan en la Fase 12, sin `--force`.
- **Zona horaria:** las fechas del push van en `Europe/Madrid`; un club de otra zona necesitaría un campo propio (ADR-0059; resuelto después de la Fase 12 con ADR-0085).

---

## Fase 8 · Estadísticas

### Hecho

- **Dominio puro** (`domain/stats/`, cobertura del 100 % de líneas):
  - `asistencia` (§9.1): eventos con lista, conteos por jugador, tasa, valoración, ranking con empates, media del equipo, extremos, asistencia mensual y últimos eventos;
  - `competitivas`: las del jugador (convocado, titular, minutos, goles, tarjetas) y las del equipo (PJ, G, E, P, GF, GC, TA, TR) con las actas cerradas;
  - `forma` (§9.2): análisis deportivo (Hooper, ACWR con su etiqueta, carga muscular, riesgo y alertas), estado de forma de los últimos 5 registros, evolución del RPE y forma del grupo;
  - `equipo`: resumen del equipo, formularios esperados y completados, lesiones activas y tabla del club por categoría con totales;
  - `rango`: temporada, último trimestre y último mes, ventanas de carga y fecha de referencia «a fin de temporada» (ADR-0057);
  - `informe`: HTML escapado del PDF.
- **Resumen de asistencia en el evento** (ADR-0055): `asistencia_resumen` (estado de cada jugador, sin motivos) se escribe en la misma transacción que el pase de lista o la validación del partido. Las reglas solo admiten los tres estados y que lo escriba el staff.
- **Servicios:**
  - `stats.service`: solo lecturas, filtradas por los campos con los que autorizan las reglas, sin _collection group_, y `count` en el servidor para los formularios del club;
  - `share.service`: imagen (`react-native-view-shot`) y PDF (`expo-print`) con la hoja nativa (`expo-sharing`), ADR-0056.
- **Pantallas** (`app/shared/estadisticas/`), en la pila de Gestión:
  - **Jugador** («Mis estadísticas», y «Estadísticas» del familiar con selector de tutelado; el staff llega desde el ranking): asistencia con media, tendencia y puesto; competitivas; análisis deportivo; alertas; estado de forma; gráficas de asistencia mensual, minutos, RPE y donut; últimos 5 eventos;
  - **Equipo** (entrenador y ayudante; el coordinador desde la tabla del club): jugadores, entrenamientos, asistencia media con valoración, mejores y peores, ranking de la plantilla, estado de forma del grupo y competitivas con leyenda;
  - **Club** (coordinador): tabla por categoría y equipo con % de asistencia, PJ/G/E/P, lesiones activas y bienestar completado, más el total del club;
  - en todas: filtro de rango, compartir como imagen o PDF, estados vacíos con mensaje motivador, error con reintento y aviso de fin de temporada.
- **Design system:** `GraficaBarras`, `GraficaLinea` y `GraficaDonut` (`ui/components/Charts.tsx`) sobre `react-native-gifted-charts`, con colores del tema y resumen accesible. Tendencias y niveles siempre con icono y texto.
- **Bienestar:** el resumen del entrenador calcula la alerta de asistencia baja con las listas de los últimos 30 días (pendiente de la Fase 6).
- **Índices:** `bienestar(equipo_uid, jugador_uid, eliminado_en, fecha)`.
- **Datos demo** (ADR-0058):
  - `scripts/backfill-demo-activity.ts` + `scripts/lib/demo-actividad.ts`: 30 días de entrenamientos con lista, 4 partidos jugados (con el del seed), bienestar y la lesión en seguimiento, con perfiles de jugador que activan las alertas;
  - `npm run demo:export` genera `emulator-data/` y `npm run emulators:demo` lo carga.

### Verificación (criterios de aceptación de la fase)

| Criterio                                                           | Resultado                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tests de Hooper, ACWR (con crónica = 0), riesgo, alertas y ranking | ✅ `stats.test.ts` (31 tests): Hooper con el último pre, ACWR con crónica 0 → «Sin datos suficientes», ACWR fuera de rango, riesgo = máximo de ACWR, Hooper y lesión, alertas (carga baja, Hooper alto, asistencia < 60 % y formularios pendientes) y ranking con empates |
| Pantallas de jugador, equipo y club                                | ✅ `estadisticas-screens.test.tsx` (20 tests): datos por rol, filtro de rango sin recargar, gráficas, compartir (también el error y «no disponible»), vacío, sin equipo, error con reintento, familiar con tutelados y fin de temporada                                   |
| Servicios                                                          | ✅ `stats-share.service.test.ts` (11 tests): lecturas por equipo y jugador, `count` en el servidor, imagen y PDF                                                                                                                                                          |
| Reglas                                                             | ✅ `estadisticas-fase8.test.ts` (8 tests): resumen solo con estados y escrito por el staff, lecturas de cada rol, resumen fijo con el acta cerrada; `seed-demo.test.ts` (7 tests nuevos del backfill)                                                                     |
| `npm test` (typecheck + Vitest)                                    | ✅ 905 tests en 62 ficheros (63 nuevos); cobertura global del 96,3 % de líneas (`domain/stats`, 100 %; pantallas y ViewModels de estadísticas, 96 %; servicios, 98,7 %)                                                                                                   |
| `npm run test:rules`                                               | ✅ 252 tests en 14 ficheros (15 nuevos)                                                                                                                                                                                                                                   |
| Seed, backfill y export                                            | ✅ `seed-demo-club` + `backfill-demo-activity` dos veces seguidas: 381 + 693 documentos cada vez (idempotente); `npm run demo:export` → `emulator-data/` (641 KB)                                                                                                         |
| Bundle                                                             | ✅ `expo export --platform android` (1764 módulos)                                                                                                                                                                                                                        |
| Lint, typecheck y formato                                          | ✅ En raíz, app y funciones                                                                                                                                                                                                                                               |

### Desviaciones

- §8.8 no dice quién ve la media y el ranking de asistencia. Los ve también el jugador y su familia, así que el estado de cada jugador (sin motivos) va en el evento (ADR-0055).
- Pasada la fecha de fin de la temporada activa, las estadísticas se calculan a esa fecha, con aviso (ADR-0057).
- El README de `emulator-data/` se sustituye por una sección de `SETUP.md`, porque el export vacía la carpeta (ADR-0058).

### Pendiente o deuda conocida

- **Backlog:** BL-19, elegir la temporada en las estadísticas (también las cerradas). Resuelto después de la Fase 12 con ADR-0078.
- **Dependencias:** `expo-doctor` pide `expo` 58.1.1 (hay 58.1.0). Es un parche publicado después de la Fase 7; las dependencias nuevas de esta fase ya están en las versiones del SDK.
- **QA en dispositivo real:** ES-01…ES-08, sobre todo compartir imagen y PDF y la lectura de las gráficas con el lector de pantalla, además de los pendientes de fases anteriores.

---

## Fase 7 · Partido en vivo

### Hecho

- **Dominio puro** (`domain/partido/`):
  - `stateMachine`: estados, acciones, transiciones válidas (las mismas que las reglas) y gating del inicio;
  - `reloj` (§9.3): minuto, `30'+5'`, pausas, minuto editable;
  - `incidencias`: marcador derivado, situación de cada jugador, segunda amarilla automática, expulsados, sustituciones, candidatos de cada paso, deshacer y goles;
  - `estadisticas` (§9.3): minutos jugados sin añadido, quién jugó y `estadisticas_jugador`;
  - `sanciones`: roja, doble amarilla, ciclo de amarillas y descuentos;
  - `alineacion`: secciones por dorsal, puestos, intercambio, banquillo, sistema, dorsales y punto de soltar.
- **Servicios:**
  - `partido.service`:
    - acciones de estado en transacción con su incidencia automática;
    - configuración con la `agenda`;
    - alineación;
    - incidencias y anulación con el marcador en el mismo batch;
    - cierre del acta en un batch con estadísticas, sanciones, descuentos y auditoría.
  - `reloj.service`: desfase con la hora del servidor.
- **Pantallas** (`app/shared/partido/`):
  - `PartidoEnVivoScreen`:
    - cabecera LOCAL–VISITANTE con «Club Equipo», estado, parte y reloj;
    - preparación (configuración con `Stepper`, alineación y gating con enlaces a «Validar asistencia» y a la alineación);
    - controles: hidratación, fin de parte, siguiente parte, dos columnas de incidencias y deshacer;
    - jugadores en el campo, banquillo y expulsados;
    - timeline;
    - cierre del acta con doble confirmación y resumen del partido.
  - `LineupEditor`: sistema, contador «Titulares (n/N)», campo SVG, banquillo arrastrable, secciones por dorsal, dorsal por partido y validación.
  - Bloque «Partido en curso» de Inicio y accesos desde el detalle del evento y los eventos de hoy.
- **Design system:** `Stepper`; `FootballPitch` exporta `PITCH_RATIO`.
- **Perfil:** preferencia de avisos «Partidos que sigues» (ADR-0054).
- **Reglas** (ADR-0049):
  - transiciones de estado;
  - parte ≤ partes;
  - configuración y sistema solo en `programado`;
  - correcciones con el partido finalizado y el acta abierta.
- **Datos demo:** el partido del sábado anterior del equipo demo, con el acta cerrada (2-1), alineación, incidencias, asistencia, estadísticas y la sanción de una roja, calculadas con el dominio.

### Verificación (criterios de aceptación de la fase)

| Criterio                                              | Resultado                                                                                                                                                                                      |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HP-04                                                 | 📝 Guion en `QA_MANUAL.md` (PV-01…PV-08); pendiente en dispositivo real                                                                                                                        |
| Tests de estado                                       | ✅ Cada estado × cada acción, partidos de 1 y 4 partes y transiciones de las reglas (`partido.test.ts`); servicio en transacción (`partido.service.test.ts`); reglas (`partido-fase7.test.ts`) |
| Reloj (`30'+5'`)                                      | ✅ Minuto 1 al empezar, `30'+5'`, segunda parte desde 31, pausas y minuto editado                                                                                                              |
| Minutos jugados                                       | ✅ Titular, sustituido, suplente, expulsado (también en el banquillo), reentrada; el añadido no cuenta                                                                                         |
| Marcador                                              | ✅ Derivado de las no anuladas, con goles en propia; la cabecera ignora el marcador guardado                                                                                                   |
| Gating                                                | ✅ Asistencia, titulares de la modalidad, dorsales y ausentes; pantalla por estado y por rol (preparación, en juego, entre partes, finalizado, acta cerrada, seguimiento)                      |
| «LineupEditor ordena titulares y reservas por dorsal» | ✅ `partido-screens.test.tsx`, además de botones, intercambio, arrastre y dorsales repetidos                                                                                                   |
| `npm test` (typecheck + Vitest)                       | ✅ 842 tests en 59 ficheros; cobertura global del 96 % de líneas (dominio del partido, 99,6 %)                                                                                                 |
| `npm run test:rules`                                  | ✅ 237 tests (11 nuevos: 10 del partido y 1 del seed)                                                                                                                                          |
| Seed y bundle                                         | ✅ `seed-demo-club` dos veces (381 documentos); `expo export --platform android`                                                                                                               |
| Lint, typecheck y formato                             | ✅ En raíz, app y funciones                                                                                                                                                                    |

### Desviaciones

- Iniciar exige en las reglas la asistencia validada; los titulares, los dorsales y los ausentes los comprueba la app (ADR-0049).
- El coordinador sigue el partido en solo lectura en la app, aunque las reglas le permitan registrar (ADR-0051).
- El sustituido puede volver a entrar (fútbol base); el expulsado no (ADR-0051).
- La notificación «Acta cerrada» al equipo y los avisos de inicio y goles con la app cerrada llegan con la Fase 9; en esta fase son avisos inline para quien sigue el partido (ADR-0052, ADR-0054).
- Arrastre sin librería de gestos; las mismas acciones tienen botones (ADR-0053).

### Pendiente o deuda conocida

- **Notificaciones (Fase 9):** «Acta cerrada», inicio y goles por push y en la bandeja, con la preferencia `partidos`.
- **Backlog:**
  - BL-16: recalcular el acta si el coordinador anula una incidencia tras cerrarla (resuelto después de la Fase 12 con ADR-0079);
  - BL-17: corregir el minuto de una incidencia ya registrada (resuelto después de la Fase 12 con ADR-0077);
  - BL-18: arrastrar también entre puestos del campo (resuelto después de la Fase 12 con ADR-0087).
- **QA en dispositivo real:** PV-01…PV-08 (HP-04), sobre todo el arrastre y el reloj en dos dispositivos, además de los pendientes de fases anteriores.

---

## Fase 6 · Bienestar y salud

### Hecho

- **Dominio puro** (cobertura del 100 % de líneas en `domain/bienestar`):
  - `bienestar/formularios`: ventanas pre y post, estados, edición 24 h, fase del ciclo condicional, validación y datos de los formularios;
  - `bienestar/resumen`: resumen por evento y formularios pendientes;
  - `stats/bienestar` (§9.2): Hooper, sRPE, ACWR, carga muscular, riesgo y alertas (ADR-0047);
  - `salud/salud`: reporte, incidencia, seguimiento, progreso, orden y estado del jugador.
  - Umbrales en `config/thresholds.ts`.
- **Servicios:**
  - `bienestar.service`: guardar pre o post en transacción con `privado/ciclo`, formularios del evento, historial del equipo y ciclos para el staff.
  - `salud.service`: incidencias por club, equipo o jugador; reporte privado; edición y revisión del staff; seguimiento; alta.
  - `personas.service`: preferencia del ciclo.
- **Pantallas** (`app/shared/bienestar/`, `app/shared/salud/`):
  - formularios pre y post con `Escala` 0–10, horas, molestias, fase del ciclo y RPE CR-10 con descriptores;
  - sección «Bienestar» del detalle;
  - resumen del entrenador (medias, semáforo, sRPE, ACWR, riesgo, molestias y alertas);
  - salud del equipo, detalle con seguimiento y gráfica de progreso, formulario del staff, «Mi salud», reporte privado y ficha del equipo.
- **Inicio y perfil:**
  - formularios pendientes del jugador y en la tarjeta de cada tutelado;
  - enlace al bienestar previo desde la respuesta a la convocatoria;
  - preferencia del ciclo en el perfil de la jugadora;
  - el indicador de lesiones del coordinador abre la salud del club.
- **Design system:** `Escala` (selector 0–10) y `ProgressChart` (SVG).
- **Reglas e índices** (ADR-0045):
  - lectura de formularios inexistentes para miembros activos;
  - el formulario va con el equipo del evento;
  - índices `bienestar(equipo_uid, evento_uid, eliminado_en)`, `bienestar(equipo_uid, eliminado_en, fecha ASC)` y `bienestar(jugador_uid, eliminado_en, fecha ASC)`.
- **Datos demo:** una lesión en recuperación con dos seguimientos en Infantil Preferente.
- **Tests:** un test de reglas de sistemas de juego que fallaba de forma intermitente (dos escrituras con la misma hora de servidor) se ha hecho determinista.

### Verificación (criterios de aceptación de la fase)

| Criterio                                           | Resultado                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tests de ventanas                                  | ✅ `bienestar.test.ts`: límites `[inicio, fin)` del pre y del post al minuto, editable 24 h desde la creación aunque la ventana haya cerrado, evento cancelado; pantallas: «Se abre el …», abierto, editable                                                                                                   |
| Tests de visibilidad                               | ✅ Fase del ciclo (femenino, mixto con y sin preferencia, masculino); el coordinador ve el resumen pero no el ciclo; un jugador no ve el resumen; el jugador y su familia ven su salud en solo lectura; un jugador no edita incidencias; la ficha y el detalle por rol                                         |
| Reglas de privacidad de bienestar y salud          | ✅ `rules/bienestar-salud.test.ts` y `rules/bienestar-salud-fase6.test.ts` (10 nuevos): formulario inexistente, bloqueados y otros clubes, equipo del evento y externo, listados del staff, salud por jugador y familia, edición solo del entrenador, reporte sin revisar, seguimiento y preferencia del ciclo |
| §9.2 (Hooper, ACWR con crónica 0, riesgo, alertas) | ✅ Casos límite en `bienestar.test.ts` (adelantados de la Fase 8)                                                                                                                                                                                                                                              |
| `npm test` (typecheck + Vitest)                    | ✅ 775 tests en 56 ficheros; cobertura global del 96 % de líneas                                                                                                                                                                                                                                               |
| `npm run test:rules`                               | ✅ 226 tests (12 nuevos, con el seed)                                                                                                                                                                                                                                                                          |
| Seed y bundle                                      | ✅ `seed-demo-club` dos veces (337 documentos); `expo export --platform android`                                                                                                                                                                                                                               |
| Lint, typecheck y formato                          | ✅ En raíz, app y funciones                                                                                                                                                                                                                                                                                    |

### Desviaciones

- Las ventanas temporales del bienestar las aplica la app, no las reglas, por el modo sin conexión (ADR-0045).
- El bienestar previo se abre desde la respuesta con un enlace, no como formulario desplegable (ADR-0046).
- La gráfica de progreso es un componente SVG propio; la librería de gráficas se elige en la Fase 8 (ADR-0048).

### Pendiente o deuda conocida

- **Notificaciones:** los recordatorios de bienestar (2 h antes y 1 h después) y el aviso push del reporte de salud llegan con la Fase 9.
- **Fase 8:** la alerta de asistencia baja (necesita las estadísticas de asistencia) y las gráficas de tendencia del jugador.
- **QA en dispositivo real:** BI-01…BI-05 y SA-01…SA-05 de `QA_MANUAL.md`, además de los pendientes de fases anteriores.

---

## Fase 5 · Convocatorias y asistencia

### Hecho

- **Dominio puro** (`app/domain/convocatorias/`, cobertura del 100 % de líneas):
  - `convocatoria`:
    - ID por evento, cierre por defecto, admite respuestas y estado visible;
    - validación y aviso de pocos jugadores por modalidad;
    - resumen de respuestas;
    - normalización de la respuesta e incidencia por lesión (una sola vez);
    - indicadores por jugador (lesión, sanción, faltó al evento anterior).
  - `asistencia` (CU-04): orden y valores por defecto, alternar y fijar estado, resumen, «nadie presente», lesiones nuevas y filas cambiadas.
  - `domain/notificaciones.ts`: avisos de convocatorias (nueva, editada, cancelada) y de lesiones nuevas sin revisar.
- **Servicios:**
  - `convocatorias.service`:
    - guardar y publicar en transacción con respuestas `pendiente` (ADR-0040);
    - cancelar y cerrar;
    - responder con incidencia de salud por lesión (ADR-0041);
    - lecturas de convocatoria, respuestas y «mis convocatorias» (del equipo y como externo).
  - `asistencia.service`: pase de lista y validación de partido en transacción, con escalado de lesiones (ADR-0043).
  - `salud.service`: incidencias sin revisar.
  - `share.service`.
  - `eventos.service`: cancelar un evento cancela su convocatoria; editar mantiene la copia de fecha y lugar.
- **Pantallas** (`app/shared/convocatorias/`, `app/shared/asistencia/`):
  - formulario de convocatoria (CU-02) con indicadores 🔴 🟡 ⚪ (con texto), externos, mensaje, cierre, «Guardar borrador» y «Publicar» con los avisos de pocos jugadores y de conflictos;
  - panel de respuestas (confirmados, rechazados con motivo, pendientes y %), «Recordar a pendientes», cerrar y cancelar;
  - respuesta del jugador o del familiar (CU-03): dos botones de 60 px, motivo y comentario, «Ya respondiste el … · Cambiar respuesta»;
  - «Mis convocatorias» y «Convocatorias de tus jugadores»;
  - pase de lista y validación de asistencia (CU-04) en lista o uno a uno.
  - Secciones «Convocatoria» y «Asistencia» en el detalle del evento.
  - Respuesta del jugador en las tarjetas del calendario.
- **Inicio:**
  - entrenador: convocatorias con su % de respuesta;
  - ayudante: «Pasar lista» en los eventos de hoy;
  - jugador: próximo evento y convocatorias abiertas, con confirmación rápida;
  - familiar: confirmación en la tarjeta de cada tutelado.
- **Avisos inline:** convocatorias nuevas, editadas y canceladas (jugador y familiar), y lesiones nuevas sin revisar (coordinador y entrenador) (ADR-0044).
- **Reglas e índices:**
  - el ayudante crea incidencias en borrador al pasar lista y cancela la convocatoria al cancelar el entrenamiento (ADR-0042);
  - índices `convocatorias(jugadores_externos_uids CONTAINS, estado, eliminado_en, fecha_evento)`, `salud(revisada, eliminado_en)` y `salud(equipo_uid, revisada, eliminado_en)`.
- **Datos demo:** convocatoria publicada del primer partido de Infantil Preferente, con 6 confirmados, 1 rechazo y el resto pendientes, incluidos `jugador1` y el tutelado de `familiar1`.
- **Design system:** variante `success` de `Button`.

### Verificación (criterios de aceptación de la fase)

| Criterio                          | Resultado                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CU-02 con sus flujos alternativos | ✅ Dominio (`convocatorias.test.ts`: validación, pocos jugadores, cierre pasado), servicio (borrador, publicar, editar sin tocar respuestas existentes, conflicto si el evento no está programado o la convocatoria está cerrada o cancelada) y pantalla (indicadores, externos, aviso de pocos jugadores, conflicto de un externo con «Guardar de todos modos», borrador, edición) |
| CU-03 con sus flujos alternativos | ✅ Confirmar en un toque, «No puedo» con motivo y lesión, cambiar respuesta, familiar por su tutelado, cerrada, cancelada y no convocado. Servicio: respuesta nueva o existente e incidencia una sola vez. Reglas: externo, familiar y lesión en la misma transacción                                                                                                               |
| CU-04 con sus flujos alternativos | ✅ Orden y valores por defecto, alternar, motivo, registro existente editable, uno a uno con gestos, «nadie presente» → cancelar entrenamiento, ayudante, sin permiso y evento cancelado. Servicio: solo filas cambiadas, evento marcado y lesión escalada. Reglas: batch del ayudante con 18 registros                                                                             |
| HP-03 (convocatoria completa)     | ✅ Cubierto por tests de extremo a extremo de cada paso (crear → publicar → responder → panel → pasar lista). En dispositivo: QA CV-01…CV-08                                                                                                                                                                                                                                        |
| CL-03 (idempotencia)              | ✅ IDs deterministas (convocatoria por evento, respuesta y asistencia por jugador); botones deshabilitados durante `submitting`; la incidencia por lesión no se duplica con un doble toque                                                                                                                                                                                          |
| `npm test` (typecheck + Vitest)   | ✅ 708 tests en 52 ficheros; cobertura global del 96 % de líneas (dominio de convocatorias 100 %)                                                                                                                                                                                                                                                                                   |
| `npm run test:rules`              | ✅ 214 tests (14 nuevos): publicación en transacción con 20 respuestas, externos, «No puedo» por lesión, pase de lista del ayudante, cancelación por el ayudante, validación del partido, lesiones sin revisar y convocatoria demo                                                                                                                                                  |
| Seed y bundle                     | ✅ `seed-demo-club` dos veces (334 documentos, idempotente); `expo export --platform android`                                                                                                                                                                                                                                                                                       |
| Lint, typecheck y formato         | ✅ En raíz, app y funciones                                                                                                                                                                                                                                                                                                                                                         |

### Desviaciones

- El ayudante puede crear incidencias en borrador y cancelar la convocatoria de su equipo (ADR-0042).
- «Recordar a pendientes» comparte el texto con la hoja nativa hasta que haya push (ADR-0044).
- El cierre por fecha no se guarda como `cerrada`: se aplica por reglas y se muestra así (ADR-0040).

### Pendiente o deuda conocida

- **Notificaciones:**
  - El aviso al entrenador por cada respuesta, los envíos fallidos (`notificacion_fallida_uids`), la bandeja, el push y el recordatorio de 24 h llegan en la Fase 9.
  - El escalado de lesiones es, de momento, inline.
- **Bienestar:** el formulario _pre_ desplegable dentro de la respuesta llega con la Fase 6, igual que la revisión de las incidencias sin revisar.
- **Partido:** el CTA «Validar asistencia» desde Partido en vivo llega con la Fase 7 (la regla que impide iniciar sin validar ya existe).
- **QA en dispositivo real:** CV-01…CV-08 y HP-03 de `QA_MANUAL.md`, además de los pendientes de fases anteriores.

---

## Fase 4 · Calendario y eventos

### Hecho

- **Dominio puro** (`app/domain/eventos/`, cobertura del 100 % de líneas):
  - `conflictos`: `detectarConflictos` con recurso, staff, jugador, lesión y sanción, agrupado para el modal y para series (ADR-0035);
  - `repeticion`: ocurrencias semanales por días hasta una fecha, con un máximo de 120 y la hora local conservada al cambiar la hora oficial;
  - `calendario`: claves de día, rango de las vistas, marcas, filtros, próximos eventos, cambio reciente e historial de 2 temporadas (ADR-0036);
  - `validacion`: formularios de entrenamiento y partido, partes por modalidad, cambio de última hora y resumen neutro para la auditoría;
  - `evento`: normalización y estados (en curso, pasado, gestionable).
  - `domain/notificaciones.ts` detecta cancelaciones y cambios de última hora entre lecturas.
- **Servicio** `eventos.service`:
  - lecturas por rango en tiempo real (por colección o por equipo) y puntuales (historial);
  - alta de series en un batch con su agenda;
  - edición en transacción, con detección del cambio de última hora y auditoría;
  - cancelación con motivo y agenda (ADR-0034, ADR-0038).
- **Pantallas** (`app/shared/calendario/`, MVVM):
  - calendario semanal y mensual con `react-native-calendars`, con filtros por categoría, equipo y tipo para el coordinador (ADR-0037);
  - tarjetas del día con tipo, horario, lugar, estado, «En curso» y «Cambio de última hora»;
  - detalle con editar y cancelar (motivo obligatorio);
  - formularios de entrenamiento (con repetición semanal) y de partido (partes por modalidad, concentración, competición, jornada y sistema), con el modal de conflictos «Guardar de todos modos / Revisar» y su indicador;
  - historial con filtros por temporada, equipo, tipo y fechas.
- **Entrenador** (`app/entrenador/`): Gestión → equipo activo, entrenamientos y partidos (toggle «Ocultar pasados» y badge «En curso»).
- **Inicio:** próximos eventos (entrenador), eventos de hoy (ayudante), próximo evento (jugador) y una tarjeta por tutelado con su próximo evento (familiar).
- **Avisos inline** de cambio de última hora y cancelación para staff, jugadores y familias (Journey 2, canal inline).
- **Design system:** `TimeField` (selector de hora); nombres de días y meses con `Intl`.
- **Reglas e índices:**
  - colección `agenda` (lectura del staff, escritura junto al evento);
  - lectura de eventos de equipos anteriores (`wasInTeam`, ADR-0036);
  - acción de auditoría `cancelacion_evento`;
  - índices `agenda(temporada_uid, eliminado_en, fecha_inicio)`, `entrenamientos(equipo_uid, eliminado_en, fecha_inicio ASC)` y `entrenamientos|partidos(eliminado_en, fecha_inicio)`.
- **Datos demo:** 4 semanas de entrenamientos y partidos sin conflictos (ADR-0039). La disponibilidad de recursos y los solapamientos de staff de la Fase 3 ya muestran datos.
- **Dependencia** (`npx expo install`): `react-native-calendars` ^1.1314.0, mockeado en `test/mocks/libraries.tsx`.

### Verificación (criterios de aceptación de la fase)

| Criterio                                                         | Resultado                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tests de conflictos (recurso, staff, jugador; intervalos límite) | ✅ `conflictos.test.ts`: recurso, staff solo entre equipos distintos, jugadores (plantilla o convocados explícitos), lesión y sanción en partidos, cancelados y el propio evento ignorados, `[inicio, fin)` en los extremos (justo al terminar, 1 min de solape, contenido, idéntico) y partido sin hora de fin (partes × minutos + 30); también agrupación y series |
| Calendario semanal y mensual por rol                             | ✅ `calendario-screens.test.tsx` (coordinador con filtros, entrenador, jugador, sin equipos, inglés) y `entrenador-inicio.test.tsx`                                                                                                                                                                                                                                  |
| CRUD de entrenamientos (con repetición) y partidos               | ✅ Dominio (`validacion.test.ts`, `repeticion-calendario.test.ts`), servicio (`eventos.service.test.ts`) y pantallas                                                                                                                                                                                                                                                 |
| Cambio de última hora y cancelación                              | ✅ Servicio: marca y auditoría solo con convocatoria publicada; motivo, agenda liberada. Avisos inline en `contexts.test.tsx`                                                                                                                                                                                                                                        |
| Historial de 2 temporadas                                        | ✅ Dominio, pantalla (coordinador y jugador de un equipo anterior) y reglas (`agenda-historial.test.ts`)                                                                                                                                                                                                                                                             |
| `npm test` (typecheck + Vitest)                                  | ✅ 638 tests en 49 ficheros; cobertura global del 96 % de líneas (dominio de eventos 100 %)                                                                                                                                                                                                                                                                          |
| `npm run test:rules`                                             | ✅ 200 tests (17 nuevos): agenda (lectura y escritura por rol, forma, serie de 60 eventos en un batch), historial de equipos anteriores, nueva acción de auditoría y calendario demo                                                                                                                                                                                 |
| Seed y bundle                                                    | ✅ `seed-demo-club` dos veces en los emuladores (315 documentos, idempotente); `expo export --platform android` con `react-native-calendars`                                                                                                                                                                                                                         |
| Lint, typecheck y formato                                        | ✅ En raíz, app y funciones                                                                                                                                                                                                                                                                                                                                          |

### Desviaciones

- Colección `agenda` no prevista en §6, para que el staff detecte conflictos con otros equipos sin leer sus eventos (ADR-0034).
- Las reglas admiten la lectura de eventos de equipos de temporadas anteriores en los que el usuario figuraba (ADR-0036).
- Las fechas de temporada y las duraciones se validan en el cliente, no en las reglas (ADR-0038).
- Nueva acción de auditoría `cancelacion_evento` (ADR-0038).

### Pendiente o deuda conocida

- **Notificaciones:** el aviso inline llega a todos los miembros de los equipos del evento. El aviso solo a los convocados, la bandeja y el push con prioridad alta llegan en las Fases 5 y 9. `cambio_importante_en` solo se marca con convocatoria publicada (Fase 5).
- **Detalle del historial:** asistencia, convocatoria y acta se añaden con las Fases 5 y 7. El historial no está paginado (BL-10, resuelto después de la Fase 12 con ADR-0081).
- **Series:** cada ocurrencia se edita y se cancela por separado (BL-11, resuelto después de la Fase 12 con ADR-0080). El equipo activo no se recuerda entre sesiones (BL-12, resuelto después de la Fase 12 con ADR-0073).
- **QA en dispositivo real:** CA-01…CA-08 de `QA_MANUAL.md`, además de los pendientes de fases anteriores. En especial, el `WeekCalendar` dentro del `ScrollView` y los selectores de hora nativos.

---

## Fase 3 · Coordinador

### Hecho

- **Dominio puro** (`app/domain/coordinador/`, cobertura ≥ 98 %):
  - `edad` (año natural, ADR-0026);
  - `asignacion` (CU-06: validaciones, cambios pendientes, plan y conflictos);
  - `staff` (cambios y solapamientos);
  - `temporadas` (validación, propuesta, activación y plan de copia);
  - `estructura` (categorías, divisiones, equipos y recursos);
  - `personas` (formulario, filtros, vínculo familiar, propuesta por email);
  - `sistemas` (las 9 semillas de §6, validación y editor);
  - `recursos` (ocupación semanal y dobles reservas);
  - `kpis`, `club` (equipaciones y contraste) y `auditoria`.
  - Además: `domain/intervalos.ts` (`[inicio, fin)`, partido sin fin = partes × minutos + 30), `domain/stats/asistencia.ts` + `domain/config/thresholds.ts` (§9.1), `domain/texto.ts` y `domain/notificaciones.ts`.
- **Servicios:**
  - `estructura.service`: temporadas, con activación en transacción, recálculo de membresías por lotes y copia de estructura; categorías, divisiones, sistemas (con siembra) y recursos.
  - `equipos.service`: transacción común con recálculo de `miembros` y `persona.equipo_uid`; `asignarJugadores` (CU-06), `asignarStaff`, edición y baja.
  - `personas.service`: alta con `privado/datos`, edición con recálculo y auditoría de roles, bloqueo, vínculos y foto.
  - `solicitudes.service`: aprobar (persona existente o nueva) y rechazar.
  - `club-admin.service`: datos, escudo y código de invitación.
  - `auditoria.service` y `dashboard.service`.
- **Pantallas** (`app/coordinator/`, MVVM con un ViewModel por pantalla):
  - dashboard: KPIs, accesos rápidos e identidad con escudo y equipaciones en SVG;
  - club e identidad, con colores, escudo y código;
  - temporadas: lista, formulario y asistente de copia;
  - categorías (con buscador), divisiones, equipos (lista, formulario y ficha);
  - asignación de jugadores (CU-06) y de staff;
  - personas: lista con filtros y ficha con datos privados, roles, foto, vínculos y bloqueo;
  - sistemas de juego con el editor visual sobre `FootballPitch`;
  - recursos con su vista de disponibilidad;
  - solicitudes y auditoría.
  - La pestaña Gestión es una pila con la temporada seleccionada (ADR-0032).
- **Design system:** `SearchBar`, `FilterChips`, `ListRow`, `StatusChip`, `KpiCard`, `SectionHeader`, `DateField` (datetimepicker), `SelectField` + `SearchableSelectModal`, `ColorField`, `Escudo`, `KitIcon` y `FootballPitch` (react-native-svg); `i18n/format.ts` (fechas y números con `Intl`).
- **Avisos inline:** el usuario recibe un aviso cuando lo añaden o lo quitan de un equipo (`NotificationContext`).
- **Reglas:**
  - las temporadas cerradas son de solo lectura para divisiones y equipos (ADR-0027);
  - renombrar el club actualiza `codigos_invitacion.club_nombre` (ADR-0030);
  - índice `partidos (temporada_uid, eliminado_en, fecha_inicio)`.
- **Datos demo:** `scripts/init-firestore.ts` y `scripts/seed-demo-club.ts` (`--emulator`, idempotentes) sobre `scripts/lib/demo-dataset.ts` (ADR-0033). Club Demo con 2 temporadas, 4 categorías, 4 equipos de 16–18 jugadores con staff, familias, recursos y sistemas, y los 8 usuarios de §16.
- **Dependencias** (`npx expo install`, SDK 58): `react-native-svg` 15.16.0 y `@react-native-community/datetimepicker` 9.2.1. En la raíz, `firebase-admin` ^14.5.1 para los scripts.

### Verificación (criterios de aceptación de la fase)

| Criterio                                   | Resultado                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CU-06 completo con sus flujos alternativos | ✅ Dominio: `asignacion.test.ts` (edad con «Asignar de todos modos», sin fecha, duplicados, otro equipo, límite, deshacer y conflictos por plantilla, por otro equipo y por `equipo_uid`). Servicio: `equipos.service.test.ts` (transacción con familiares; un conflicto no escribe nada). UI: `equipos-personas-screens.test.tsx`. Reglas: `coordinador.test.ts` |
| Tests de dominio de las validaciones       | ✅ `app/domain/coordinador/*.test.ts`: categorías, divisiones, equipos, recursos, temporadas, personas, sistemas, club y staff                                                                                                                                                                                                                                    |
| `npm test` (typecheck + Vitest)            | ✅ 511 tests en 43 ficheros; cobertura global del 95 % de líneas (dominio ≥ 98 %, servicios 98 %, ViewModels > 90 %)                                                                                                                                                                                                                                              |
| `npm run test:rules`                       | ✅ 183 tests (35 nuevos): escrituras exactas de la fase, temporada cerrada, nombre del código y dataset demo contra las reglas                                                                                                                                                                                                                                    |
| Seed en los emuladores                     | ✅ `firebase emulators:exec --only auth,firestore` con `seed-demo-club` (dos veces, idempotente) e `init-firestore`. Sin `--emulator`, los scripts se niegan a escribir                                                                                                                                                                                           |
| Bundle                                     | ✅ `expo export --platform android` genera el bundle Hermes con las dependencias nuevas                                                                                                                                                                                                                                                                           |
| Lint, typecheck y formato                  | ✅ En raíz, app y funciones                                                                                                                                                                                                                                                                                                                                       |

### Desviaciones

- La «D» del CRUD de personas es el estado `baja`/`inactivo` (ADR-0029).
- Editor de sistemas con tocar para mover y flechas, en lugar de arrastrar (ADR-0032).
- Las categorías no se filtran por género: la ficha de la persona no lo recoge (ADR-0026, BL-08, resuelto después de la Fase 12 con ADR-0084).

### Pendiente o deuda conocida

- **Notificaciones de asignación:** el aviso inline al jugador o al staff afectado ya funciona; el aviso al entrenador por cambios en su plantilla, la bandeja y el push llegan con los triggers de la Fase 9.
- **Datos que llegan en otras fases:** los solapamientos del staff y la disponibilidad de recursos se calculan con los entrenamientos y partidos de la Fase 4 (sin eventos, todo aparece libre). El KPI de asistencia necesita las listas de la Fase 5.
- **Datos demo:** el export a `emulator-data/` llega con `backfill-demo-activity` (Fase 8).
- **QA en dispositivo real:** siguen pendientes los casos CO-01…CO-08 de `QA_MANUAL.md` y HP-01, HP-02, HP-05 y HP-06.

---

## Fase 2 · Auth y shell

### Hecho

- **Sesión (§8.1):**
  - `authReducer` (`restoring → signed_out → signing_in → signed_in`), gobernado por `onAuthStateChanged`.
  - `deriveSessionGate` con los subestados `email_no_verificado`, `sin_club`, `pendiente_aprobacion`, `solicitud_rechazada`, `bloqueado`, `perfil_incompleto` y `listo` (ADR-0021).
  - Auth con persistencia en AsyncStorage (ADR-0020).
- **Pantallas de auth y onboarding:**
  - Login (email normalizado, mostrar/ocultar contraseña, aviso de primer login sin conexión), registro (email y contraseña repetidos, requisitos en vivo), recuperar contraseña (mensaje neutro) y verificación de email (reenviar con espera, «ya lo he verificado»).
  - Crear club (batch de §7.1), unirse con código (solicitud), perfil pendiente, rechazado o bloqueado, y completar perfil (datos + aceptación RGPD).
- **`mapAuthError`** con claves i18n; el CA «Credenciales inválidas…» está verificado.
- **Perfil:** foto desde la cámara o la galería (recorte cuadrado, ≤ 512 px, subida a Storage), datos personales, idioma, tema, preferencias de notificación, cambio de contraseña con reautenticación, cerrar sesión y eliminar cuenta (frase + contraseña; bloqueado si es el único coordinador).
- **Shell:**
  - Cabecera «Hola, {nombre} · Temporada activa {nombre}» con selector de rol (check en el activo) y de club.
  - Barra inferior Inicio · Calendario · Gestión · Perfil.
  - Panel de Inicio por rol con carga diferida y Gestión por rol (§8.9).
- **Contextos:** `AuthContext`, `ClubContext`, `RoleContext` y `NotificationContext` (avisos inline con `showProfileNotification`, cierre automático y bandeja de no leídas).
- **Design system base:**
  - Tema claro y oscuro según `users.tema`; tipografía Inter con escalado del sistema.
  - Botones de 44 y 60 px, campos con validación inline, campo de contraseña, tarjetas, banner, modal de confirmación, listas de selección, interruptor, casilla, avatar, etiqueta de rol, estado vacío y carga.
- **Permisos** de cámara y fotos con textos es/en (`locales/`).
- **Pruebas de reglas** de las escrituras reales de la fase (`tests/rules/cuenta.test.ts`); índice de `miembros` para la consulta de coordinadores.

### Verificación

| Criterio                                                        | Resultado                                                                                                                                                       |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HP-01, HP-02, HP-05                                             | ✅ Automatizados en `App.test.tsx` y en los tests de pantallas (navegación por subestado, panel por rol, idioma del perfil); pasos manuales en `QA_MANUAL.md`   |
| Tests de `mapAuthError`, normalización y transiciones de estado | ✅ `auth.service.test.ts`, `validation.test.ts`, `session.test.ts`, `contexts.test.tsx`                                                                         |
| Pantallas de auth y los 5 paneles                               | ✅ Tests de componentes de todas las pantallas de auth; snapshot de Inicio y Gestión por rol que comprueba además que no aparecen menús de otros roles (RF-011) |
| `npm test`                                                      | ✅ Typecheck + 300 tests; cobertura: `domain/` ≥ 95 %, `services/` 97 %, ViewModels ≥ 82 % de líneas                                                            |
| Reglas                                                          | ✅ 148 tests (138 de la Fase 1 + 10 de la Fase 2)                                                                                                               |
| Bundle                                                          | ✅ `expo export` para iOS y Android; el bundle de Android incluye el build de React Native de Firebase Auth                                                     |

### Desviaciones

- Subestado adicional `solicitud_rechazada` (ADR-0021).
- Eliminar cuenta pide también la contraseña, por la reautenticación (ADR-0022).
- La biometría y el onboarding de primer uso quedan para la Fase 12, como indica §18.

### Pendiente o deuda conocida

- Sin probar en un dispositivo real: falta la sesión de QA manual (HP-01, HP-02, HP-05 y HP-06) en Expo Go o en un _development build_.
- Las secciones de Gestión y los bloques de Inicio son esqueletos que llenan las Fases 3 a 8.
- Política de privacidad y términos: textos placeholder en la Fase 12 (la casilla de aceptación ya está).
- Listeners inline de convocatorias, eventos y asignaciones: con sus fases (§12).

---

## Fase 1 · Núcleo de datos

### Hecho

- **Modelos (`apps/mobile/src/models/`):** tipos completos de §6. Fechas como `Date` (ADR-0012). Enumeraciones con listas de valores (posiciones y grupo POR/DEF/CEN/DEL, modalidades, jugadores en campo, partes por defecto) y catálogo de tipos de notificación.
- **Firebase en la app (`src/firebase/`):**
  - Configuración por `EXPO_PUBLIC_*`, validada (en proyecto real las seis variables son obligatorias; en el emulador, ninguna).
  - Conexión a los emuladores de Firestore, Storage y Functions con host de LAN o por plataforma (Android → `10.0.2.2`). Functions en `europe-west1`.
  - Auth queda para la Fase 2.
- **Servicios:**
  - `firestore-base.service.ts`: `createDoc`, `updateDoc`, `softDelete` y `restore` con auditoría `serverTimestamp()`; helpers para batch y transacción; lecturas y suscripciones (`onSnapshot`) que excluyen eliminados (ADR-0018).
  - Mapeo DTO↔modelo y rutas tipadas (`paths.ts`).
  - Errores tipados `AppError` + `mapFirebaseError` con claves i18n `errors.*`.
- **Membresía:** cálculo puro `domain/membership.ts::computeMembership` y `membership.service.ts::recomputeMembership`, que escribe en el mismo batch o transacción.
- **Dominio:** IDs deterministas y códigos de invitación (`domain/ids.ts`); permisos en cliente `ensureRole` / `ensureCoordinatorPermission` alineados con las reglas (`domain/permissions.ts`).
- **`firestore.rules` (matriz §7.2 completa):**
  - Helpers de rol y equipo; validadores estructurales por entidad; auditoría con timestamps de servidor.
  - Alta de club en batch; acceso con código sin enumerar clubes; privacidad entre familias (RF-021).
  - Alineación solo en `programado`; arranque del partido con la asistencia validada; acta inmutable (el coordinador solo puede anular incidencias); respuestas solo con la convocatoria publicada y antes del cierre.
  - Bienestar editable 24 h y fase del ciclo en un subdocumento privado; auditoría solo `create`.
- **`storage.rules`:** avatares, escudo y documentos médicos con reglas entre servicios (consultan `miembros` y `personas` en Firestore); denegación final.
- **Índices:** los de §6 con `eliminado_en` y uno más para «mis convocatorias publicadas».
- **Mocks globales de `firebase/*`** (app, firestore, storage, functions) en Vitest.

### Verificación

| Criterio                    | Resultado                                                                                                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tests de reglas §7.3        | ✅ 138 tests en 6 ficheros contra los emuladores de Firestore y Storage. Cubren los 8 casos obligatorios y cada fila de la matriz §7.2 con casos positivos y negativos |
| Tipos sin `any`             | ✅ `tsc --noEmit` en raíz, app y funciones; ESLint `no-explicit-any` en error                                                                                          |
| Tests de la app             | ✅ 140 tests; cobertura: `domain/` 100 %, `services/` 99 % y `firebase/` 100 % de líneas                                                                               |
| Firebase JS SDK 13 en Metro | ✅ `expo export` genera los bundles de iOS y Android con Firebase importado (prueba temporal, sin cambiar `index.ts`)                                                  |

### Desviaciones

Todas están documentadas en `DECISIONS.md` y `DATA_MODEL.md`:

- **Campos añadidos o desnormalizados respecto a §6** (ADR-0013):
  - `equipo_uid` en los subdocumentos, salud y documentos;
  - `miembros.equipos_familiar`;
  - `salud.revisada`;
  - `privado.registrar_fase_menstrual`;
  - `codigos_invitacion/` (ADR-0014);
  - `bienestar/{id}/privado/ciclo` (ADR-0015).
- **Documentos médicos:** se aplica la matriz §7.2 frente a la tabla de Storage de §6 (ADR-0017).
- **Personas que solo son familiares:** solo las ven el staff, el coordinador, la propia persona y sus tutelados (ADR-0016).

### Pendiente o deuda conocida

- **Comprobaciones que van en cliente o dominio en fases posteriores:**
  - temporada cerrada de solo lectura (Fase 3);
  - transiciones de estado del partido y número de titulares (Fase 7);
  - ventanas de apertura de los formularios de bienestar (Fase 6).
- Pase de lista hecho por un ayudante con motivo `lesion`: la incidencia de salud la creará una Cloud Function (Fases 5 y 9; ADR-0019).
- Consultas _collection group_ (estadísticas por jugador en varios partidos) y sus reglas: Fase 8.
- npm 11 avisa de dos scripts de instalación sin aprobar (`@firebase/util` y `protobufjs`). Ninguno es necesario aquí (ver `SETUP.md`).

---

## Fase 0 · Bootstrap

### Hecho

- **Repositorio:** tres paquetes npm independientes (ADR-0002): raíz, `apps/mobile` y `functions`. Configuración común:
  - `.editorconfig`, `.gitattributes` (LF) y `.nvmrc` (Node 24);
  - Prettier compartido;
  - `.gitignore` (secretos, carpetas nativas, `lib/`, logs y los PDF de `docs/`).
- **App (`apps/mobile`):**
  - Base: Expo SDK 58 (plantilla oficial), TypeScript strict, `app.config.ts` (nombre, `scheme: 'futbolgestor'`, IDs configurables, tema automático), `eas.json` con los perfiles `development`, `preview` y `production`, y `.env.example` documentado.
  - i18n propio tipado (ADR-0008) y tokens del design system (§10) con paleta clara y oscura.
  - Pantalla de bootstrap (View + ViewModel) que muestra el idioma del dispositivo y permite cambiar ES↔EN.
- **Tests de la app:** Vitest 5 + RNTL 14 + `test-renderer`, con mock estricto de `react-native` («Text must be within <Text>») y mocks de Expo (ADR-0006).
- **Lint:** ESLint 9 (`eslint-config-expo`) con `no-restricted-imports` que impide que las Views importen Firebase o servicios y que `domain/` importe React, RN o Firebase. Verificado con ficheros de prueba.
- **Firebase:**
  - `firebase.json` con todos los emuladores y los puertos de §4, `.firebaserc` (`demo-futbolgestor`) y reglas de Firestore y Storage que deniegan todo.
  - `firestore.indexes.json` vacío (los índices llegan en la Fase 1).
  - `emulator-data/` con su README.
- **Cloud Functions:** esqueleto TypeScript de 2.ª gen (Node 24, `europe-west1`) con las carpetas de §4 y una callable autenticada `ping` con su test.
- **Tests de reglas:** `tests/rules/` con un helper de entorno y un test de bootstrap (denegar todo en Firestore y Storage).
- **CI:** `.github/workflows/ci.yml` con instalación → lint → formato → typecheck → tests de la app → tests de reglas con emulador (Java 21) → tests de funciones.
- **Documentación:**
  - `README.md`;
  - `docs/` con `DECISIONS` (ADR-0001…0011), `PROGRESS`, `TRACEABILITY`, `BACKLOG` y `SETUP`;
  - esqueletos iniciales de `ARCHITECTURE`, `DATA_MODEL`, `DEPLOY` y `QA_MANUAL`.

### Verificación (criterios de aceptación de la fase)

| Criterio                                    | Resultado                                                                                                                                                                                     |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test` pasa                             | ✅ Typecheck + 26 tests (i18n, pantalla de bootstrap con RNTL y mock estricto de RN)                                                                                                          |
| Tests de reglas con emulador                | ✅ `npm run test:rules`: 3 tests contra los emuladores de Firestore y Storage                                                                                                                 |
| Tests de funciones                          | ✅ `npm run test:functions`: typecheck + 2 tests; `npm run build` compila                                                                                                                     |
| `firebase emulators:start` arranca          | ✅ `npm run emulators`: Auth 9099, Functions 5001 (con `ping` cargada), Firestore 8080, Storage 9199 y UI 4000. `ping` sin autenticar responde `UNAUTHENTICATED`                              |
| La app abre mostrando una pantalla con i18n | ✅ en lo verificable desde CLI: `expo-doctor` 20/20 y `expo export` genera los bundles Hermes de iOS y Android. ⚠️ No se ha abierto en un dispositivo con Expo Go: queda como QA manual HP-00 |
| Lint, typecheck y formato                   | ✅ En raíz, app y funciones                                                                                                                                                                   |

### Desviaciones

- Se usa `test-renderer` en lugar de `react-test-renderer`, obsoleto en React 19 y sustituido en RNTL 14 (ADR-0006).
- Los ficheros de configuración de Vitest son `vitest.config.mts` en lugar de `.ts` (ADR-0006).
- RNF-003: el mínimo de iOS es 16.4 (lo impone el SDK 58) en lugar de 14 (ADR-0011).
- Los PDF de `docs/` no se versionan (ADR-0009).

### Pendiente o deuda conocida

- Abrir la app en Expo Go en un dispositivo real (HP-00). Depende de que el Expo Go del SDK 58 esté en las tiendas (ADR-0001).
- `minSdkVersion: 29` con `expo-build-properties`, permisos con textos ES/EN y splash definitivo: Fase 12.
- Fuente Inter (`expo-font`), componentes base del design system, navegación y contextos: Fase 2.
- Firebase JS SDK en la app (`src/firebase/`, conexión a emuladores) y mocks globales de `firebase/*`: Fases 1 y 2.
- Husky + lint-staged (opcional en §3): no se ha añadido; la CI cubre lint, formato y tests.
