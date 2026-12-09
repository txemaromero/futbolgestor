# Arquitectura

> **Estado:** definitiva (Fase 12). Cada módulo tiene su sección, de la más reciente a la más antigua. Las decisiones están en `docs/DECISIONS.md` y el modelo de datos en `docs/DATA_MODEL.md`.

## Visión general

```mermaid
flowchart LR
  subgraph Dispositivo["Dispositivo (Android 10+ / iOS 16.4+)"]
    subgraph App["apps/mobile (Expo SDK 58 + React Native)"]
      V[View<br/>XxxScreen.tsx · ui/components] --> VM[ViewModel<br/>useXxxViewModel.ts]
      VM --> CTX[Contextos<br/>Auth · Club · Rol · Tema · Avisos · Conectividad · Bloqueo · Introducción · Push]
      VM --> D[Domain<br/>funciones puras]
      VM --> S[Service<br/>xxx.service.ts]
      CTX --> S
      S --> M[Model<br/>models/*.ts]
      D --> M
    end
    S <--> AS[(AsyncStorage<br/>caché, cola offline y ajustes)]
    S --> SO[Sistema<br/>biometría, ficheros, compartir, cámara]
  end
  S -->|Firebase JS SDK| FS[(Cloud Firestore)]
  S --> ST[(Cloud Storage)]
  S --> AU[Firebase Auth]
  S -->|callables| CF[Cloud Functions<br/>europe-west1]
  CF -->|triggers / programadas| FS
  CF --> ST
  CF -->|Expo Push API| PUSH[FCM / APNs]
  PUSH --> Dispositivo
  EAS[EAS Build · Update] -.->|builds y JS| Dispositivo
```

### Seguridad en profundidad

```mermaid
flowchart TB
  U[Usuario] -->|email + contraseña| AU[Firebase Auth]
  U -->|huella o cara, opcional| BIO[Bloqueo de la app<br/>ADR-0066]
  AU --> TOK[Token JWT]
  TOK --> R{Reglas de Firestore y Storage<br/>miembros/authUid · rol · equipo}
  R -->|mínimo privilegio| FS[(Firestore)]
  R -->|documentos médicos · avatares| ST[(Storage)]
  FS --> AUD[auditoria · campos de auditoría · borrado lógico]
  CF[Cloud Functions<br/>admin SDK] -->|triggers y programadas| FS
```

- Todo pasa por las reglas: la app no tiene credenciales privilegiadas. Las funciones son las únicas que escriben la bandeja de otros usuarios y los recibos del push.
- Los datos sensibles viven en subdocumentos y colecciones con reglas propias (`privado/datos`, `bienestar/…/privado/ciclo`, `salud`, `documentos_medicos`).
- En el dispositivo: caché y cola en el área privada de la app, sin copia de seguridad de Android, borradas al cerrar sesión (ADR-0064, ADR-0066).

## Capas (MVVM estricto)

| Capa      | Ubicación                           | Responsabilidad                                              | Prohibido (lo impone ESLint)                                                |
| --------- | ----------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------- |
| View      | `src/**/XxxScreen.tsx`, `src/ui/**` | Renderizar y emitir eventos                                  | Importar `firebase/*`, `@firebase/*`, `src/firebase/**` o `src/services/**` |
| ViewModel | `src/**/useXxxViewModel.ts`         | Estado, orquestación, validación de formularios              | Cálculos complejos (van a `domain/`)                                        |
| Domain    | `src/domain/**`                     | Reglas de negocio puras y testeadas                          | Efectos secundarios; importar React, React Native, Firebase o servicios     |
| Service   | `src/services/**`                   | Firestore/Storage/Functions, mapeo DTO↔modelo, suscripciones | Estado de UI                                                                |
| Model     | `src/models/**`                     | Tipos e enums de dominio                                     | —                                                                           |

## Paquetes del repositorio

| Paquete       | Propósito                                                                      | Herramientas                                                 |
| ------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `/` (raíz)    | Configuración de Firebase, reglas, índices, scripts de datos y tests de reglas | firebase-tools, Vitest, `@firebase/rules-unit-testing`       |
| `apps/mobile` | App Expo                                                                       | Expo SDK 58, Vitest + RNTL 14, ESLint (`eslint-config-expo`) |
| `functions`   | Cloud Functions 2.ª gen                                                        | firebase-functions 7, firebase-admin 14, Vitest              |

Son paquetes npm independientes (sin workspaces): ver ADR-0002 en `docs/DECISIONS.md`.

## Tests de la app

Vitest no puede ejecutar el código Flow de React Native, así que `react-native` se resuelve a un **mock estricto** (`apps/mobile/test/mocks/react-native.mts`, ADR-0006) que renderiza _host components_ con los nombres que espera React Native Testing Library. `View`, `ScrollView`, `Pressable` y el resto de contenedores lanzan «Text must be within <Text>» si reciben texto crudo, igual que en un dispositivo.

## Cierre (Fase 12)

### Raíz de la app

```mermaid
flowchart TB
  APP[App] --> NAV[RootNavigator]
  APP --> LOCK{¿Bloqueada?}
  LOCK -->|sí| BP[BloqueoPantalla<br/>tapa la app sin desmontarla]
  NAV -->|listo| SP[SignedInPanel]
  SP --> INTRO{¿Introducción pendiente<br/>para este rol?}
  INTRO -->|sí| IS[IntroduccionScreen · 3 pasos]
  INTRO -->|no| TABS[Tabs: Inicio · Calendario · Gestión · Perfil]
  TABS --> DEST[DestinoNotificaciones<br/>abre el push pendiente]
  NAV -->|perfil_incompleto o listo| LEGAL[LegalScreen<br/>privacidad · términos]
```

- **Bloqueo con biometría** (`BloqueoContext`, ADR-0066): ajuste por dispositivo y usuario; se bloquea al volver de segundo plano tras más de 5 minutos o al arrancar con la sesión guardada. `domain/seguridad/bloqueo` decide y `biometria.service` habla con `expo-local-authentication`.
- **Introducción** (`IntroduccionContext`, ADR-0067): una vez por usuario y rol en el dispositivo (`ajustes.service`).
- **Exportar mis datos** (ADR-0068 y ADR-0074): `exportacion.service` lee con las credenciales del usuario, `domain/rgpd/exportacion` da la forma al JSON y `ficheros.service` lo comparte.
- **Accesibilidad y modo oscuro** (ADR-0070): tokens auditados (`ui/tokens.test.ts`) y auditoría de áreas táctiles y nombres accesibles al final de cada test (`test/utils/accesibilidad.ts`).
- **Rendimiento** (ADR-0071): `VirtualList` para las listas que crecen con el club, solo las fuentes e iconos que se usan y carga desde la caché del dispositivo.
- **Limpieza de huérfanos** (ADR-0069): función programada semanal sobre `clubs/{c}/medico/`.

## Offline (Fase 11)

```mermaid
flowchart LR
  VM[ViewModel] -->|ejecutar| CC[ConnectivityContext]
  CC -->|con conexión| SRV[servicio: transacción]
  CC -->|sin conexión o fallo de red| COLA[(AsyncStorage cifrado: cola por usuario)]
  NET[NetInfo] --> CC
  CC -->|al reconectar · backoff| SYNC[sincronizar] --> SRV
  SRV -->|accionEn: last-write-wins| FS[(Firestore)]
  FS -->|onSnapshot + meta.fromCache| CACHE[suscribirConCache]
  CACHE <-->|TTL 7 días| AS[(AsyncStorage cifrado: caché)]
  CACHE --> VM
```

- Firestore en React Native solo tiene caché en memoria (ADR-0064): `cache.service` guarda en AsyncStorage la sesión, la plantilla, las convocatorias, el calendario (±30 días) y las estadísticas propias; la UI muestra primero lo guardado.
- Cinco operaciones admiten el modo offline (ADR-0065); el resto de escrituras avisa de que necesita conexión (`useSubmit`).
- La caché y la cola se cifran con AES-256-GCM (`almacen-seguro.service`, BL-22, ADR-0075); la llave del dispositivo está en el almacén seguro del sistema (`expo-secure-store`).
- `OfflineBanner` bajo la cabecera y `PendienteChip` en lo que espera a sincronizarse.

## Notificaciones push (Fase 9)

```mermaid
flowchart LR
  FS[(Firestore)] -->|triggers| T[notificarConvocatoria · notificarRespuesta<br/>notificarEntrenamiento · notificarPartido · notificarGol<br/>notificarEquipo · notificarSalud · notificarSolicitud]
  SCH[recordatorios · cada 15 min] --> N
  CAD[caducidadDocumentos · diaria 09:00] --> N
  T --> N[notificar<br/>preferencias · idioma · ID determinista]
  N -->|create| B[(users/uid/notificaciones)]
  N -->|un envío| EXPO[Expo Push API]
  EXPO --> APP[App: PushContext]
  APP -->|toque / deep link| DEST[useDestinoNotificaciones<br/>club → rol → pantalla]
  APP -->|acción con la app abierta| CV[convocatorias.service]
  APP -->|acción en segundo plano · Android| CALL[callable responderConvocatoria]
  REC[recibosPush · cada 30 min] -->|DeviceNotRegistered| DISP[(users/uid/dispositivos)]
```

- **Funciones** (`functions/src/`):
  - `lib/`: catálogo, textos y render (idioma del destinatario), destinatarios (vía `miembros`) y detectores puros;
  - `notifications/`: `notificar` (bandeja + push), `expo` (Expo Push API), `acciones` (respuesta desde la notificación) y `recordar` («Recordar a pendientes»);
  - `triggers/` (convocatorias, eventos, club) y `scheduled/` (recordatorios, recibos y, desde la Fase 10, caducidad de documentos médicos);
  - `index.ts` solo declara las funciones y les pasa un contexto (`db`, servicio de push) que los tests sustituyen.
- **App:**
  - `services/push.service` (permiso, canales, categoría, token, primer plano, tarea de Android) y `services/notifications.service` (bandeja, dispositivos, callable);
  - `contexts/PushContext`: permiso, registro del token, contador del icono, respuestas a las notificaciones y destino pendiente;
  - `domain/bandeja.ts`: deep links, datos del push, destino por rol y parámetros de la bandeja (puro);
  - `shared/bandeja/`: `BandejaScreen` (ruta `Bandeja` de la pila raíz), `PushPermiso` (tarjeta del panel y estado del Perfil) y `useDestinoNotificaciones` (en `SignedInPanel`);
  - `index.ts` registra el manejador de primer plano y la tarea de las acciones antes de montar la app, para que existan con la app cerrada.
- **Deep links:** `crearLinking` (`RootNavigator`) manda a `PushContext` las URL de entidades (`futbolgestor://n/…`) y deja el resto a React Navigation.

## Estadísticas (Fase 8)

- `src/shared/estadisticas/`:
  - `EstadisticasJugadorScreen`, `EstadisticasEquipoScreen` y `EstadisticasClubScreen` (rutas de `EstadisticasParamList` en la pila de Gestión de cada rol);
  - sus ViewModels (`useEstadisticasViewModels`);
  - `componentes` (selector de periodo con el aviso de fin de temporada, compartir, datos y etiquetas con icono y texto).
- Dominio en `src/domain/stats/`: `asistencia` (§9.1), `bienestar` (§9.2), `competitivas`, `forma`, `equipo` (equipo y tabla del club), `rango` (filtros y fecha de referencia) e `informe` (HTML del PDF).
- Servicios: `stats.service` (solo lecturas puntuales, ADR-0055) y `share.service` (imagen y PDF, ADR-0056).
- Gráficas: `ui/components/Charts.tsx` sobre `react-native-gifted-charts`.
- Cada pantalla carga una vez (jugador y equipo, la temporada; club, el periodo) y el cambio de periodo recalcula en memoria.

## Partido en vivo (Fase 7)

- `src/shared/partido/`:
  - `PartidoEnVivoScreen` (ruta `PartidoEnVivo` de `EventosParamList`, en las pilas de Calendario y Gestión);
  - `componentes` (marcador, botones de incidencias, timeline, registro);
  - `LineupEditor`;
  - bloque `PartidoEnCurso` de Inicio.
- Dominio en `src/domain/partido/`: `stateMachine`, `reloj`, `incidencias`, `estadisticas`, `sanciones` y `alineacion`.
- Servicios: `partido.service` (transacciones de estado, batches de incidencias y cierre del acta) y `reloj.service` (desfase con el servidor).
- Listeners de la pantalla: partido, incidencias, asistencia (staff), convocatoria y equipo, más el tic de un segundo del reloj mientras se juega.

## Bienestar y salud (Fase 6)

- `src/shared/bienestar/`: formulario pre o post, sección del detalle del evento, formularios pendientes de Inicio y resumen del entrenador.
- `src/shared/salud/`: salud del equipo, detalle con seguimiento, formulario del staff, «Mi salud», reporte y ficha del equipo (pila de Gestión, `SaludParamList`).
- Dominio:
  - `src/domain/bienestar/` (ventanas, formularios, resumen);
  - `src/domain/stats/bienestar.ts` (§9.2);
  - `src/domain/salud/`.
- Servicios: `bienestar.service` (transacción con el ciclo) y `salud.service`.
- Design system: `Escala` y `ProgressChart`.

## Convocatorias y asistencia (Fase 5)

- `src/shared/convocatorias/`:
  - formulario (CU-02);
  - panel de respuestas;
  - `RespuestaCard` (CU-03; se reutiliza en el detalle, en Inicio y en «Mis convocatorias»);
  - secciones del detalle del evento y bloques de Inicio;
  - `useConvocatoriaDatos.ts`: convocatoria, respuestas, permisos del staff y jugadores propios.
- `src/shared/asistencia/`: pase de lista y validación de partido (CU-04).
- `src/domain/convocatorias/`: cálculo puro. Servicios: `convocatorias.service` (transacciones de publicar y responder), `asistencia.service` (pase de lista con escalado), `salud.service` (sin revisar) y `share.service`.

```mermaid
sequenceDiagram
  participant E as Entrenador (formulario)
  participant VM as useConvocatoriaFormViewModel
  participant D as domain
  participant S as convocatorias.service
  participant F as Firestore
  participant J as Jugador (RespuestaCard)
  E->>VM: Publicar
  VM->>D: validarConvocatoria · pocosJugadores
  VM->>D: detectarConflictos (agenda, lesiones, sanciones)
  VM->>S: guardarConvocatoria(publicar)
  S->>F: tx: evento + convocatoria + respuestas pendientes
  F-->>J: convocatoria publicada (aviso inline)
  J->>S: responderConvocatoria (Confirmar / No puedo)
  S->>F: tx: respuesta (+ salud sin revisar si es lesión)
  F-->>E: panel en tiempo real
```

## Calendario y eventos (Fase 4)

- `src/shared/calendario/`: `CalendarioStack` (pestaña Calendario), `CalendarScreen` + `CalendarioVista` (`react-native-calendars`), `EventoDetalleScreen`, `EventoFormScreens` (entrenamiento y partido), `HistorialScreen`, `InicioEventos` (bloques de Inicio) y sus ViewModels. `useEventos.ts` da el alcance del rol y los eventos de un rango en tiempo real.
- `src/entrenador/`: `EquipoActivoProvider` (en `SignedInPanel`; recuerda el equipo elegido en el dispositivo, ADR-0073) y las pantallas de Gestión del entrenador (equipo activo, entrenamientos y partidos). Comparten las pantallas de eventos a través de `EventosParamList`.
- `src/domain/eventos/`: cálculo puro (conflictos, repetición, calendario, validación). `src/services/eventos.service.ts`: lecturas por rango y escrituras con su `agenda` en el mismo batch o transacción (ADR-0034, ADR-0038).

```mermaid
sequenceDiagram
  participant V as EntrenamientoFormScreen
  participant VM as useEntrenamientoFormViewModel
  participant D as domain/eventos
  participant S as eventos.service
  participant F as Firestore
  V->>VM: Guardar
  VM->>D: validarEntrenamiento · ocurrencias (repetición)
  VM->>S: cargarAgenda(temporada, franja ±1 día)
  S->>F: agenda (lectura del staff)
  VM->>D: detectarConflictosSerie
  alt hay conflictos
    VM-->>V: modal «Guardar de todos modos / Revisar»
  end
  VM->>S: crearEntrenamientos (batch: eventos + agenda)
  Note over S,F: Al editar: transacción que lee evento, convocatoria y agenda;<br/>marca cambio_importante_en y audita si procede
```

## Módulo del coordinador (Fase 3)

- `src/coordinator/`: una carpeta por sección (`club`, `temporadas`, `estructura`, `equipos`, `personas`, `sistemas`, `recursos`, `solicitudes`, `auditoria`), cada una con sus pantallas y su `useXxxViewModel.ts`.
- `GestionStack.tsx`: pila de la pestaña Gestión. Declara las pantallas del coordinador solo con su rol activo, dentro de `TemporadaSeleccionProvider` (temporada con la que se trabaja).
- `useClubData.ts`: colecciones del club en tiempo real (`useSubscription`) para los ViewModels.
- Los cálculos van en `src/domain/coordinador/` (CU-06, staff, temporadas, sistemas, recursos, KPIs…). Las escrituras compuestas, en los servicios: `equipos.service` ejecuta una transacción común que relee los equipos de la temporada, las personas afectadas (con sus familiares) y sus miembros, detecta conflictos y recalcula `miembros` (ADR-0028).

```mermaid
sequenceDiagram
  participant V as AsignarJugadoresScreen
  participant VM as useAsignarJugadoresViewModel
  participant D as domain/coordinador/asignacion
  participant S as equipos.service
  participant F as Firestore
  V->>VM: añadir / quitar
  VM->>D: anadirJugador (edad, duplicado, límite)
  D-->>VM: ok · aviso_edad · error
  V->>VM: Guardar cambios → Confirmar
  VM->>S: asignarJugadores(estado)
  S->>F: runTransaction: get equipos, personas, familiares, miembros
  S->>D: detectarConflictoAsignacion
  alt conflicto
    S-->>VM: AppError conflict («Recarga los datos»)
  else sin conflicto
    S->>F: equipo + persona.equipo_uid + miembros + auditoría
  end
```

## Sesión y navegación (Fase 2)

```mermaid
stateDiagram-v2
  [*] --> restoring
  restoring --> signed_out: onAuthStateChanged(null)
  restoring --> signed_in: onAuthStateChanged(user)
  signed_out --> signing_in: signIn / signUp
  signing_in --> signed_out: error
  signing_in --> signed_in: onAuthStateChanged(user)
  signed_in --> signed_out: signOut / deleteUser
  state signed_in {
    [*] --> cargando
    cargando --> email_no_verificado
    cargando --> sin_club
    cargando --> pendiente_aprobacion
    cargando --> solicitud_rechazada
    cargando --> bloqueado
    cargando --> perfil_incompleto
    cargando --> listo
    email_no_verificado --> sin_club: verificar email
    sin_club --> perfil_incompleto: crear club
    sin_club --> pendiente_aprobacion: solicitar unirse
    pendiente_aprobacion --> perfil_incompleto: aprobada
    pendiente_aprobacion --> solicitud_rechazada: rechazada
    solicitud_rechazada --> sin_club: probar otro código
    perfil_incompleto --> listo: completar perfil
    listo --> bloqueado: el coordinador bloquea
  }
```

- `authReducer` gobierna el estado de autenticación, y `deriveSessionGate` el subestado (`domain/auth/session.ts`, funciones puras).
- `RootNavigator` declara solo las pantallas del subestado actual: cuando cambia el estado, cambia la pantalla.

### Proveedores (de fuera adentro)

```mermaid
flowchart TB
  SA[SafeAreaProvider] --> I18N[I18nProvider<br/>idioma efectivo]
  I18N --> AUTH[AuthProvider<br/>usuario de Auth, máquina de estados, users/uid]
  AUTH --> CLUB[ClubProvider<br/>club activo, miembro, solicitud, temporada]
  CLUB --> ROLE[RoleProvider<br/>rol activo y equipos visibles]
  ROLE --> PREF[UserPreferences<br/>tema e idioma del perfil]
  PREF --> NOTIF[NotificationProvider<br/>avisos inline y bandeja]
  NOTIF --> CONN[ConnectivityProvider<br/>NetInfo, caché y cola offline]
  CONN --> LOCK[BloqueoProvider<br/>biometría]
  LOCK --> INTRO[IntroduccionProvider<br/>primer uso por rol]
  INTRO --> PUSH[PushProvider<br/>permiso, token, respuestas y destino pendiente]
  PUSH --> NAV[RootNavigator<br/>pantalla según el subestado]
```

Las suscripciones de los contextos usan `useSubscription(key, …)`, que vuelve a «cargando» al cambiar la clave y cancela la suscripción en el cleanup (ADR-0024).
