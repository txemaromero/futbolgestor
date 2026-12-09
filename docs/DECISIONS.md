# Decisiones de arquitectura (ADR)

Formato corto: **Contexto → Decisión → Consecuencias**. La especificación manda; aquí se registra lo que no define o lo que hubo que adaptar.

---

## ADR-0001 · Expo SDK 58 (React Native 0.88, React 19.3)

- **Contexto:** §3 pide el último Expo SDK estable (nunca por debajo del 54). A 2026-11 el último estable es el SDK 58 (publicado el 2026-10-15). Su plantilla oficial fija `react 19.3.0`, `react-native 0.88.1` y `typescript ~6.0.3`.
- **Decisión:** usar el SDK 58 (`expo ~58.1.0`) partiendo de `expo-template-blank-typescript@sdk-58`. Las dependencias nativas se añaden siempre con `npx expo install` para respetar las versiones del SDK.
- **Consecuencias:**
  - Expo anunció el Expo Go para el SDK 58 en las tiendas «en unas semanas» desde el lanzamiento. Si el Expo Go instalado no abre el proyecto: en Android, `npx expo start` + `a` instala el Expo Go compatible en el emulador; en dispositivo físico, usa un _development build_ (`eas build --profile development`).
  - La nueva arquitectura de RN es la única disponible.
  - Versiones mínimas de SO: ver ADR-0011.

## ADR-0002 · Tres paquetes npm independientes, sin workspaces

- **Contexto:** §4 describe un monorepo con app, funciones, scripts y tests de reglas. La raíz del repositorio es `futbolgestor/` (la carpeta raíz del árbol de §4).
- **Decisión:** tres paquetes con su propio `package.json` y su propio lockfile: raíz (Firebase CLI, reglas, scripts y tests de reglas), `apps/mobile` y `functions`. No se usan npm workspaces.
- **Consecuencias:**
  - El despliegue de Cloud Functions sube `functions/` e instala sus dependencias en la nube, sin referencias `workspace:`.
  - Metro y React Native no sufren problemas de _hoisting_ ni de React duplicado.
  - Instalación: `npm run install:all` (local) o `npm run ci:all` (CI). La raíz delega con `npm --prefix`.

## ADR-0003 · Nombre: futbolgestor

- **Contexto:** el nombre del proyecto y del producto es **futbolgestor** (indicación del usuario, 2026-11-27). La especificación se actualizó en consecuencia.
- **Decisión:** se usa `futbolgestor` en todo:
  - nombre visible de la app;
  - `slug` y `scheme` (deep links `futbolgestor://`);
  - IDs nativos `com.futbolgestor.app` por defecto, configurables con `APP_ANDROID_PACKAGE` y `APP_IOS_BUNDLE_ID`;
  - repositorio;
  - paquetes npm `@futbolgestor/mobile` y `@futbolgestor/functions`;
  - proyecto Firebase local `demo-futbolgestor` (ADR-0010).
- **Consecuencias:** el coordinador demo de `init-firestore` (§16) es `coordinador.demo@futbolgestor.local` / `Futbolgestor123!`.

## ADR-0004 · TypeScript ~6.0.3 en todo el repositorio

- **Contexto:** npm ya ofrece TypeScript 7 (compilador nativo), pero la plantilla del SDK 58 fija `~6.0.3` y `typescript-eslint` 8.x solo admite TypeScript `<6.1`.
- **Decisión:** usar `typescript ~6.0.3` en los tres paquetes, con `strict` y además `noUncheckedIndexedAccess`, `noUnusedLocals` y `noUnusedParameters`.
- **Consecuencias:** se revisa cuando Expo y `typescript-eslint` adopten TypeScript 7.

## ADR-0005 · ESLint 9 (flat config) + Prettier 3

- **Contexto:** ESLint 10 es el _latest_, pero la CLI de Expo 58 exige `eslint ^9.0.0`, y `eslint-config-expo` depende de `eslint-plugin-react` 7.37 y `eslint-plugin-import` 2.32, que solo admiten hasta ESLint `^9`.
- **Decisión:**
  - ESLint `^9.39`, con `eslint-config-expo/flat` en la app y `typescript-eslint` (strict) en la raíz y en las funciones.
  - Prettier 3 con una configuración única en la raíz (`.prettierrc.json`).
  - Las reglas MVVM (§5, §19) se imponen con `no-restricted-imports`:
    - Las Views (`src/**/*.tsx`, salvo `App.tsx`, `contexts/` y `firebase/`) no importan `firebase*` ni servicios.
    - `domain/` no importa React, React Native, Firebase ni servicios.
- **Consecuencias:** npm avisa de que ESLint 9 ya no tiene soporte. Se migrará a ESLint 10 cuando `eslint-config-expo` lo admita.

## ADR-0006 · Tests de la app: Vitest 5 + RNTL 14 + `test-renderer` y mock estricto de RN

- **Contexto:**
  - §3 y §15 piden Vitest, `react-test-renderer` y RNTL. `react-test-renderer` está obsoleto en React 19; RNTL 14 (el actual) lo sustituye por `test-renderer` 1.x (línea 1.3 para React 19.3).
  - Vitest no puede ejecutar el código Flow de `react-native`.
  - RNTL carga `react-native` con `require()` CommonJS desde `node_modules`, y ahí no llega el `resolve.alias` de Vite.
- **Decisión:**
  - Vitest 5 (`pool: 'forks'`), RNTL 14 y `test-renderer ~1.3.0`.
  - `react-native` se resuelve a `test/mocks/react-native.mts`, un mock estricto que lanza «Text must be within <Text>» si un contenedor recibe texto crudo. La resolución va por dos vías:
    - `resolve.alias` de Vite, para la app y los tests;
    - un hook síncrono de Node (`module.registerHooks`, `test/setup/register-rn-mock.ts`), para los `require()` de las librerías externalizadas.
  - El mock usa solo sintaxis TypeScript borrable y no lleva JSX, porque Node lo carga con _type stripping_.
  - `globals: true`, porque RNTL registra sus matchers y su `cleanup` contra `expect` y `afterEach` globales. Los tests siguen importando de `vitest` de forma explícita.
  - Los tipos de los matchers de RNTL se declaran para Vitest en `test/vitest-matchers.d.ts`.
  - Ficheros de configuración `vitest.config.mts` (ESM explícito; evita el aviso del cargador de configuración de Vite). Es una variante mínima del nombre `vitest.config.ts` de §4.
- **Consecuencias:**
  - El mock existe en dos instancias (la de Vite y la nativa). Es inocuo, porque RNTL solo usa `StyleSheet.flatten`.
  - Cada API nueva de RN que use la app debe añadirse al mock.
  - En Windows, ejecutar Vitest con la unidad en minúscula (`c:\…`) carga dos instancias de `vitest` («Vitest failed to find the runner»). Ver `docs/SETUP.md`.

## ADR-0007 · Cloud Functions: 2.ª gen, Node 24, `europe-west1`

- **Decisión:**
  - `firebase-functions` 7 y `firebase-admin` 14, con runtime `nodejs24` (GA en Cloud Functions).
  - Región `europe-west1` (datos de clubes españoles; RGPD y latencia) y `maxInstances: 10`.
  - Compilación a CommonJS con `tsc` (`module: NodeNext`) en `functions/lib/`.
- **Consecuencias:** en producción hace falta el plan Blaze; en local funciona con el emulador. Firestore y Storage deben crearse también en una ubicación europea (`docs/DEPLOY.md`).

## ADR-0008 · i18n propio tipado (no i18next)

- **Contexto:** §3 permite i18n propio o `i18next`. Hermes puede no tener `Intl.PluralRules`, que `i18next` necesita para los plurales (habría que añadir un _polyfill_).
- **Decisión:** módulo propio sin dependencias (`src/i18n/`):
  - `es.json` es la fuente de verdad y define el tipo `Messages`.
  - `Record<Language, Messages>` hace fallar el typecheck si a `en.json` le falta una clave, y un test comprueba ambos sentidos y los _placeholders_.
  - Las claves son tipadas en notación de puntos.
  - Interpolación `{param}`, con números formateados con `Intl.NumberFormat`.
  - Plurales `{one, other, zero?}` con `Intl.PluralRules` cuando existe, y la regla es/en como respaldo.
  - Inicialización síncrona con `useLocales()` de `expo-localization`, sin parpadeo.
- **Consecuencias:** la preferencia `users.idioma` se conectará en la Fase 2. Las fechas usarán `Intl.DateTimeFormat`, que Hermes sí soporta.

## ADR-0009 · Los PDF de `docs/` no se versionan

- **Contexto:** en `docs/` se pueden guardar en local documentos de referencia en PDF, pesados y con datos personales. La referencia autoritativa es la especificación.
- **Decisión:** `docs/*.pdf` está en `.gitignore`.
- **Consecuencias:** un PDF que sí deba versionarse necesita una excepción en `.gitignore` (`!docs/fichero.pdf`).

## ADR-0010 · Emuladores con el proyecto `demo-futbolgestor`

- **Decisión:**
  - `.firebaserc` apunta a `demo-futbolgestor`. Un ID `demo-*` funciona sin credenciales, y cualquier acceso a un servicio real falla, así que no hay riesgo de tocar producción.
  - `singleProjectMode: true`.
  - Los emuladores escuchan en `0.0.0.0` para que un móvil físico en la LAN pueda conectarse (`EXPO_PUBLIC_EMULATOR_HOST`).
  - Puertos de §4: Auth 9099, Firestore 8080, Storage 9199, Functions 5001, UI 4000.
- **Consecuencias:**
  - El proyecto real se añade con `firebase use --add` (`docs/DEPLOY.md`).
  - Los tests de reglas usan `@firebase/rules-unit-testing` 6, que exige Node ≥ 24.12 (`engines` de la raíz y `.nvmrc`).
  - En CI se usa Java 21; en local funciona con Java 21 o superior.

## ADR-0011 · Versiones mínimas de SO frente a RNF-003

- **Contexto:** RNF-003 pide Android 10+ (API 29) e iOS 14+. El SDK 58 impone sus propios mínimos:
  - iOS **16.4** (`expo-modules-core`);
  - Android `minSdk 24`, `targetSdk 36` y `compileSdk 37` (RN 0.88).
- **Decisión:**
  - **iOS 16.4+**. iOS 14 no es alcanzable con un SDK compatible con §3 (el mínimo es el SDK 54, que ya exigía iOS 15.1). Diferencia documentada, tal como permite §17.
  - **Android 10+**: en la Fase 12 se fija `minSdkVersion: 29` con `expo-build-properties`, para que la matriz de pruebas coincida con RNF-003 (hecho, ADR-0072).
- **Consecuencias:** quedan fuera los iPhone que no pueden actualizar a iOS 16.4 (iPhone 7 o anteriores).

---

## ADR-0012 · Fechas: `Date` en el modelo, `Timestamp` en Firestore

- **Contexto:** §6 guarda las fechas como `Timestamp`, pero `domain/` debe ser puro e independiente de Firebase (§5).
- **Decisión:**
  - Los modelos usan `Date`.
  - `services/firestore-mappers.ts` convierte `Timestamp`↔`Date` a cualquier profundidad y elimina los `undefined`.
  - Los `FieldValue` (`serverTimestamp()`…) pasan sin tocar.
  - Los timestamps de servidor aún pendientes llegan como `null` (`Date | null` en los campos de auditoría).
- **Consecuencias:** las funciones de `domain/` se prueban con `Date` normales. Ninguna View ni ViewModel ve un `Timestamp`.

## ADR-0013 · Desnormalizaciones para las reglas y las consultas

- **Contexto:** las reglas permiten 10 accesos (`get`/`exists`) por documento y 20 por batch (§7.3). Además, una consulta solo se acepta si sus filtros garantizan la regla.
- **Decisión:**
  - **`equipo_uid`** en asistencia, incidencias, respuestas, estadísticas, salud, sanciones y documentos médicos.
  - **`miembros.equipos_familiar`**: los equipos de los tutelados, para que el familiar lea los eventos de esos equipos.
  - **`personas.equipo_uid`**: equipo en la temporada activa (§8.2).
  - En las subcolecciones con padre conocido (asistencia, incidencias, respuestas, estadísticas, seguimiento), el permiso de lectura del staff se calcula desde el **documento padre** con un `get()`. Así funciona listar toda la subcolección sin añadir filtros.
  - El campo desnormalizado se valida contra el padre al escribir y queda para las consultas _collection group_ de la Fase 8.
- **Consecuencias:**
  - Verificado con un batch de 25 asistencias (cada una con `get` del miembro y del evento), que no supera el límite: los accesos repetidos al mismo documento no se cuentan dos veces.
  - `recomputeMembership` mantiene `equipos_familiar` al día.

## ADR-0014 · `codigos_invitacion/{codigo}` para unirse a un club

- **Contexto:** para unirse con un código hace falta encontrar el club, pero un usuario sin club no debe poder leer ni enumerar clubes (§7.2).
- **Decisión:**
  - Colección raíz `codigos_invitacion/{codigo}` → `{club_uid, club_nombre}`.
  - Solo `get` para usuarios con email verificado; `list` denegado.
  - El ID del documento garantiza que el código es único.
  - Se crea en el batch de alta del club. Al regenerar el código, un mismo batch actualiza el club, crea el código nuevo y borra el anterior.
- **Consecuencias:** quien conoce el código ve el nombre del club, que es lo esperado. Los códigos tienen 8 caracteres sin ambiguos (`domain/ids.ts`).

## ADR-0015 · Fase del ciclo menstrual en `bienestar/{id}/privado/ciclo`

- **Contexto:** la matriz §7.2 da al coordinador lectura de bienestar, pero §8.6 dice que la fase menstrual «solo la ve el staff del equipo». Firestore no restringe campos sueltos: la lectura es por documento.
- **Decisión:** `fase_menstrual` se guarda en el subdocumento `privado/ciclo`, que solo leen el staff del equipo, la jugadora y su familia (no el coordinador, salvo que además sea staff del equipo). El documento `bienestar` no tiene ese campo.
- **Consecuencias:** el formulario pre escribe dos documentos en el mismo batch (Fase 6).

## ADR-0016 · Privacidad de las personas (RF-021)

- **Contexto:** §7.2 permite a todos los roles leer los datos básicos de las personas, pero RF-021 exige que un familiar nunca vea datos de otras familias, y la ficha de una persona incluye su email.
- **Decisión:**
  - Las personas con algún rol de jugador o de staff son legibles por cualquier miembro activo.
  - Las que **solo** son familiares las leen únicamente el coordinador, el staff, la propia persona y sus tutelados.
- **Consecuencias:**
  - Un jugador o familiar que liste personas debe filtrar por un rol no familiar (`where('roles', 'array-contains', 'jugador')`); si no, la regla rechaza la consulta.
  - Una persona que sea a la vez jugador y familiar es visible como jugador.

## ADR-0017 · Documentos médicos: se aplica la matriz §7.2

- **Contexto:** hay una contradicción en la especificación:
  - la tabla de Storage de §6 dice «escriben staff y coordinador; lee el staff»;
  - la matriz §7.2 dice que el coordinador hace CRUD, el entrenador lee, el ayudante no tiene acceso, el jugador lee los suyos y el familiar los lee y los sube.
- **Decisión:** se aplica la matriz §7.2 (más específica y con mínimo privilegio) tanto en Firestore como en Storage:
  - leen el coordinador, el entrenador del jugador, el jugador y sus familiares;
  - suben el coordinador y los familiares;
  - borra el coordinador (en Firestore, borrado lógico; en Storage, borrado real).
- **Consecuencias:** el ayudante no accede a documentos médicos.

## ADR-0018 · Borrado lógico en las consultas

- **Decisión:**
  - Toda entidad se crea con `eliminado_en: null`.
  - `activeQuery` añade `where('eliminado_en', '==', null)` salvo que se pida `includeDeleted`.
  - Los índices compuestos incluyen `eliminado_en` como campo de igualdad.
  - Las reglas impiden `delete` en los documentos de dominio. Excepciones: `miembros`, al eliminar la cuenta; `solicitudes`, al cancelarlas; los documentos propios de `users/`; y Storage.
- **Consecuencias:** restaurar es posible (`restore`). Las consultas de las fases siguientes deben pasar por `activeQuery` / `listEntities` / `subscribeEntities`.

## ADR-0019 · Otras decisiones de las reglas

- **Email verificado:** es obligatorio para crear un club, enviar una solicitud o consultar un código (§8.1).
- **Bloqueados y pendientes:** leen su propio miembro o su solicitud, para la pantalla _LockedProfile_, pero nada más del club.
- **Respuestas al publicar:** el staff crea las respuestas en `pendiente`. No puede confirmar ni rechazar en nombre del jugador.
- **Reportes de salud:** los de jugador o familiar se crean con `revisada: false`.
- **Auditoría:** `*_por` y `auditoria.actor_uid` = UID de Auth; el resto de autores = persona_uid.
- **Comprobaciones que van en dominio o cliente:**
  - lectura bloqueada de temporadas cerradas (Fase 3);
  - transiciones de estado del partido y número de titulares (Fase 7);
  - ventanas de apertura de los formularios de bienestar (Fase 6). Las reglas solo imponen la edición durante 24 h.
- **Lesión en el pase de lista:** el ayudante no puede crear incidencias de salud (en la matriz, solo lee). Si el pase de lista lo hace un ayudante y marca `lesion`, la incidencia la creará una Cloud Function (Fases 5 y 9). Sustituido por ADR-0042: el ayudante crea la incidencia sin revisar, y el push al staff llega con la Fase 9 (ADR-0059).

---

## ADR-0020 · Persistencia de Auth en React Native

- **Contexto:** §3 pide la persistencia de Auth indicada por la documentación vigente del SDK.
  - En Firebase 13, Metro resuelve `firebase/auth` al build de React Native de `@firebase/auth` (condición `react-native` de `exports`), que exporta `getReactNativePersistence`.
  - Los tipos públicos de `firebase/auth` no lo declaran.
- **Decisión:**
  - `initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) })`, con `@react-native-async-storage/async-storage` 2.2 (versión del SDK 58). Desde BL-26 el almacenamiento es `almacenSesion`, que cifra la sesión (ADR-0089).
  - La firma se declara con una _module augmentation_ (`src/firebase/auth-react-native.d.ts`), no con `paths` en `tsconfig`.
  - Con el emulador: `connectAuthEmulator(auth, 'http://{host}:9099')`.
- **Consecuencias:** verificado sobre el bundle de Metro, que contiene el aviso propio del build de React Native. La sesión persiste entre reinicios y también se restaura sin conexión (§8.1).

## ADR-0021 · Máquina de estados de la sesión y navegación

- **Decisión:**
  - Estado de autenticación (`authReducer`): `restoring → signed_out → signing_in → signed_in`. `restoring` evita mostrar el login un instante mientras Firebase restaura la sesión.
  - Solo `onAuthStateChanged` pone `signed_in`; un «sin usuario» intermedio no cancela un intento en curso.
  - Subestado (`deriveSessionGate`, puro): `email_no_verificado → sin_club → pendiente_aprobacion | solicitud_rechazada | bloqueado → perfil_incompleto → listo`, más `cargando` mientras faltan datos.
  - `solicitud_rechazada` no estaba en §8.1; se añade para ofrecer «probar con otro código».
  - `RootNavigator` declara solo las pantallas del subestado actual (patrón de flujo de auth de React Navigation 7): no se puede navegar a pantallas de otro estado y el cambio de estado navega solo.
  - Pestañas: React Navigation `bottom-tabs` + `native-stack`. El panel de Inicio de cada rol se carga con `React.lazy` (§5).
- **Consecuencias:** las pruebas de navegación verifican el subestado → pantalla sin montar un navegador real (ADR-0023).

## ADR-0022 · Club activo, solicitudes y perfil completo

- **Decisión:**
  - `users.club_ids` incluye los clubes en los que el usuario es miembro **o** tiene una solicitud. `users.club_activo_uid` decide el club del que se calcula el subestado.
  - Crear club y unirse piden nombre y apellidos, necesarios para la ficha `personas` y para la solicitud, y los guardan también en `users/`.
  - `perfil_completo` = nombre y apellidos + aceptación de la política de privacidad y los términos (§14 RGPD), recogida en `ProfileCompletion`.
  - Eliminar cuenta pide la frase exacta **y la contraseña**: Firebase exige un login reciente para `deleteUser`, y así se evita el error `requires-recent-login` a mitad del proceso.
- **Consecuencias:** abandonar una solicitud (cancelarla o probar otro código) quita el club de `club_ids` y deja `club_activo_uid` vacío, con lo que vuelve a `sin_club`.

## ADR-0023 · Pruebas de la interfaz

- **Decisión:**
  - Mocks globales en `test/mocks/libraries.tsx`: navegación, zona segura, iconos, fuentes, AsyncStorage, NetInfo, selector y manipulador de imágenes, `firebase/auth` y enlaces.
  - Los navegadores simulados renderizan su primera pantalla. Basta para comprobar qué ofrece cada subestado, porque el navegador raíz solo declara las pantallas del estado actual.
  - `renderWithProviders` monta pantallas con contextos controlados; los contextos exportan su objeto `Context` para ello.
  - Las pantallas se prueban con su ViewModel real y los servicios simulados.
  - RF-011: snapshot del Inicio y de la Gestión de cada rol, comprobando además que no aparecen bloques ni secciones de otros roles.
  - `App.test.tsx` recorre los subestados con los servicios simulados (HP-01, HP-02 y HP-05).
- **Consecuencias:** la navegación real (gestos, transiciones) se verifica en el QA manual sobre dispositivo.

## ADR-0024 · Suscripciones con clave (`useSubscription`)

- **Contexto:** `eslint-plugin-react-hooks` 7 (incluido en `eslint-config-expo` 58) marca como error llamar a `setState` de forma síncrona dentro de un efecto (`set-state-in-effect`).
- **Decisión:**
  - `useSubscription(key, subscribe)` guarda el último valor junto a su clave y deriva `cargando` (`undefined`) cuando la clave cambia, sin reiniciar estado en el efecto.
  - Lo usan los contextos (perfil, miembro, solicitud, club, temporada y bandeja).
  - Los formularios que parten de datos remotos usan un **borrador** sobre esos datos (Perfil), en lugar de copiarlos con un efecto.
- **Consecuencias:** las suscripciones se cancelan siempre en el cleanup del efecto (§5).

## ADR-0025 · Tipografía, permisos y dependencias de interfaz

- **Decisión:**
  - Inter se carga en runtime con `@expo-google-fonts/inter` (`useFonts`); funciona en Expo Go y sin config plugin.
  - Iconos: `@expo/vector-icons` (Ionicons).
  - Textos de permiso de cámara y fotos: plugin de `expo-image-picker` (español por defecto) + `locales/{es,en}.json` para iOS. Micrófono desactivado.
  - Navegación: React Navigation 7 con `react-native-screens` y `react-native-safe-area-context` en las versiones del SDK 58.
  - Medios: `expo-image-picker` (recorte cuadrado) y `ImageManipulator.manipulate().resize().renderAsync()` (≤ 512 px, JPEG).
- **Consecuencias:** npm 11 avisa de dos scripts de instalación sin aprobar (`@firebase/util`, `protobufjs`); no hacen falta (ver `SETUP.md`).

## ADR-0026 · Edad deportiva por año natural

- **Contexto:** §8.2 define las categorías por «año natural de nacimiento», pero no fija con qué fecha se calcula la edad.
- **Decisión:** edad deportiva = año de inicio de la temporada − año de nacimiento (`domain/coordinador/edad.ts`). En 2025/26, Alevín (10–11) = nacidos en 2014–2015, como en las federaciones. La ficha no recoge el género, así que la categoría que corresponde a una edad (agrupación de «Disponibles») es la primera por `orden` cuyo rango la contiene. Las fechas que elige el usuario se guardan a mediodía local para que un cambio de zona horaria no las mueva de día (ni de año).
- **Consecuencias:** sin fecha de nacimiento no se puede validar la edad: CU-06 lo trata como «fuera de rango» y pide «Asignar de todos modos». Añadir el género a la ficha queda en el backlog (BL-08; hecho con ADR-0084).

## ADR-0027 · Temporadas: ID = slug, una activa y cerradas de solo lectura

- **Decisión:**
  - El ID de `temporadas/{t}` es su slug (`2025-26`): único por club y legible.
  - Activar es una transacción que desactiva las demás y escribe `clubs/{c}.temporada_activa_uid`. Una cerrada no se activa (`planActivacion`).
  - Las reglas impiden crear o editar divisiones y equipos de una temporada cerrada (`temporadaAbierta()`, un `get()` cacheado). Una cerrada solo admite cambiar `es_activa` (para desactivarla) y no se reabre.
- **Consecuencias:** corregir una temporada cerrada exige hacerlo desde la consola de Firebase (decisión consciente: el histórico es inmutable).

## ADR-0028 · CU-06: transacción con detección de conflictos y membresías

- **Contexto:** CU-06 pide una transacción que detecte asignaciones en paralelo y actualice equipo, `persona.equipo_uid` y `miembros`. El SDK web no admite consultas dentro de una transacción.
- **Decisión:**
  - `equipos.service` lee antes los IDs de los equipos de la temporada y, dentro de la transacción, vuelve a leer cada equipo, las personas afectadas (y sus familiares) y sus miembros. `detectarConflictoAsignacion` falla si la plantilla cambió desde que se cargó o si un jugador añadido ya está en otro equipo (por la plantilla de ese equipo o por su `persona.equipo_uid`). El error es `conflict` → «Conflicto detectado. Recarga los datos».
  - `persona.equipo_uid` y `miembros` solo se tocan si el equipo es de la temporada activa (los `equipos_*` de `miembros` son de la activa, §6). Preparar la temporada siguiente no cambia permisos.
  - La transacción solo actualiza miembros existentes: nunca concede acceso a quien no lo tenía.
  - Activar una temporada recalcula `miembros` y `persona.equipo_uid` de todo el club en lotes de 450 escrituras (`recalcularMembresiasClub`). Son escrituras deterministas: si un lote falla, repetir la activación deja el mismo estado.
  - El staff usa el mismo motor (`asignarStaff`). Los solapamientos de eventos del staff (8 semanas vista) son un aviso previo, no bloquean.
- **Consecuencias:** entre la transacción de activación y el último lote hay un instante en que los permisos aún son los de la temporada anterior. Es aceptable en un club amateur y se documenta.

## ADR-0029 · Personas: baja en lugar de borrado y consentimiento del tutor

- **Decisión:**
  - La «D» del CRUD de personas es el estado `baja` (o `inactivo`), no el borrado lógico: el histórico (asistencias, estadísticas, auditoría) sigue apuntando a la persona. `baja` o `bloqueado` dejan el miembro en `bloqueado`.
  - Al dar de alta a un menor (por edad real), el coordinador confirma que tiene el consentimiento del tutor. `consentimiento.otorgado_por` es el primer familiar vinculado o, si aún no hay ninguno, la ficha del coordinador que lo registra. Al editar, se conserva el consentimiento original.
  - Vaciar un campo opcional en un formulario lo guarda como `null` (`conNulos`), que sí borra el valor (las reglas `opt*` admiten `null`).
- **Consecuencias:** las listas muestran a las personas de baja con su chip de estado; el filtro por estado las separa.

## ADR-0030 · Código de invitación: renombrar y regenerar

- **Decisión:** al renombrar el club se actualiza `codigos_invitacion/{codigo}.club_nombre` en el mismo batch. Es la única actualización que permiten las reglas en ese índice (coordinador del club, solo ese campo). Regenerar crea el índice nuevo, apunta el club y borra el antiguo en un batch.
- **Consecuencias:** el código anterior deja de servir al instante; las solicitudes ya enviadas se conservan.

## ADR-0031 · IDs deterministas en copias y semillas

- **Decisión:** «Copiar estructura» usa `{destino}--{origen}` como ID de cada división y equipo copiado. Los sistemas predefinidos usan `predef-{modalidad}-{nombre}`. Repetir el asistente o la siembra no duplica nada. Una semilla borrada no se recrea: su documento existe y las reglas no permiten volver a darlo de alta.
- **Consecuencias:** el seed demo usa el mismo esquema (`2024-25--alevin-a`, etc.).

## ADR-0032 · Pestaña Gestión como pila y temporada seleccionada

- **Decisión:**
  - La pestaña Gestión es una pila nativa (`coordinator/GestionStack.tsx`) que declara las pantallas del coordinador solo si es el rol activo.
  - `TemporadaSeleccionProvider` guarda la temporada con la que se trabaja (por defecto, la activa) y si es editable. Así se prepara la temporada siguiente sin activarla.
  - Los ViewModels leen colecciones en tiempo real con `coordinator/useClubData.ts` (`useSubscription`). Los formularios son un borrador sobre la entidad (`useDraft`) y las cargas puntuales usan `useAsyncData`: sin `setState` síncrono en efectos (react-hooks 7).
  - Editor de sistemas: tocar un puesto para elegirlo y tocar el campo para moverlo, con flechas para accesibilidad (sin gestos de arrastre ni librerías extra). `FootballPitch` dibuja el campo en SVG y superpone los marcadores como botones accesibles. Lo reutilizará el `LineupEditor` (Fase 7).
- **Consecuencias:** las pantallas de Gestión de los demás roles se añaden a la misma pila en sus fases.

## ADR-0033 · Datos demo como dataset puro

- **Decisión:**
  - `scripts/lib/demo-dataset.ts` construye los datasets de §16 como datos puros (ruta → documento + usuarios) reutilizando el dominio de la app (`computeMembership`, semillas de sistemas). `scripts/lib/writer.ts` los escribe con firebase-admin.
  - Los UID de Auth son fijos (`demo-coordinador`…), así que los scripts son idempotentes.
  - Los scripts se niegan a ejecutarse sin `--emulator`.
  - `tests/rules/seed-demo.test.ts` siembra el dataset en el emulador y comprueba que cada usuario demo ve lo que le corresponde.
- **Consecuencias:** el export a `emulator-data/` (`emulators:demo`) llega con `backfill-demo-activity` en la Fase 8.

## ADR-0034 · Agenda de ocupación para detectar conflictos

- **Contexto:** §9.4 pide detectar, al guardar cualquier evento, los solapamientos de recursos y de staff con eventos de otros equipos. Según la matriz §7.2, un entrenador solo lee los eventos de sus equipos, así que no puede ver que otro equipo ya ocupa el Campo 1.
- **Decisión:**
  - Cada entrenamiento y partido tiene un documento `clubs/{c}/agenda/{tipo}_{eventoUid}` con solo la ocupación: `evento_tipo, evento_uid, equipo_uid, temporada_uid, fecha_inicio, fecha_fin, recurso_uids, cancelado` (más auditoría). En los partidos, `fecha_fin` = inicio + partes × minutos + 30.
  - La leen el coordinador y todo el staff (entrenadores y ayudantes de cualquier equipo); jugadores y familias, no.
  - La escribe quien escribe el evento, en el mismo batch o transacción (`eventos.service`): coordinador o entrenador del equipo. El ayudante solo puede marcarla como cancelada.
  - Las reglas validan la forma y el ID (`{tipo}_{evento}`), pero no la comparan con el evento mediante `getAfter`. Ese cruce costaría un acceso por documento y el límite de 20 por batch dejaría las series en unos 10 eventos. La coherencia la garantiza el servicio y la cubren sus tests.
- **Consecuencias:**
  - Un entrenador ve que una franja de un recurso está ocupada y por qué equipo, sin ningún dato personal.
  - La comprobación es de cliente y orientativa: el modal permite «Guardar de todos modos».

## ADR-0035 · Detección de conflictos: alcance y convocados

- **Decisión:** `domain/eventos/conflictos.ts::detectarConflictos(evento, existentes, contexto)` devuelve conflictos tipados (`recurso`, `staff`, `jugador`, `lesion`, `sancion`):
  - Los intervalos son semiabiertos `[inicio, fin)` (`domain/intervalos.ts`).
  - Se ignoran los eventos cancelados y el propio evento al editarlo.
  - Hay conflicto de `staff` solo entre equipos distintos.
  - Los convocados de un evento son su convocatoria (Fase 5). Sin convocatoria, son la plantilla de su equipo, así que dos eventos solapados del mismo equipo dan conflicto de jugadores.
  - `lesion` (tipo lesión sin alta) y `sancion` (partidos pendientes del mismo equipo) solo se comprueban en partidos con convocados explícitos (Fase 5).
  - Una serie se comprueba ocurrencia a ocurrencia contra la agenda de su franja ±1 día.
- **Consecuencias:** el modal agrupa los conflictos por evento con el que chocan (recursos, staff y número de jugadores) y deja un indicador «N conflictos pendientes de revisar» si se elige «Revisar».

## ADR-0036 · Historial de 2 temporadas y lectura de equipos anteriores

- **Contexto:** `miembros.equipos_*` solo contiene los equipos de la temporada activa, y los equipos copiados de otra temporada tienen otro ID (`{destino}--{origen}`). Sin cambios, un jugador no podría consultar los eventos de su equipo del año pasado (RF-013).
- **Decisión:**
  - Las temporadas consultables son la activa y las 2 anteriores por fecha de inicio (`temporadasHistorial`). Solo se muestran eventos pasados: terminados o con estado `finalizado`.
  - El coordinador ve todo el club.
  - El resto de roles ve los equipos de esas temporadas en los que figura con el rol activo (`equiposDePersona`): staff, jugador o, como familiar, equipos donde juega un tutelado.
  - Las reglas de `entrenamientos` y `partidos` aceptan además `wasInTeam`: el miembro aparece en el documento del equipo o, como familiar, juega en él alguno de sus tutelados. Solo da lectura.
  - Las consultas filtran por igualdad en `equipo_uid` (una por equipo), para que las reglas puedan evaluarse.
- **Consecuencias:** el historial se carga con lecturas puntuales, sin paginación (BL-10; desde ADR-0081, por tramos). La asistencia, la convocatoria y el acta del detalle llegan con las Fases 5 y 7.

## ADR-0037 · Calendario: pila propia, vistas y equipo activo

- **Decisión:**
  - La pestaña Calendario es una pila (`shared/calendario/CalendarioStack.tsx`): calendario, detalle, formularios e historial.
  - Las pantallas de eventos se comparten con la pila de Gestión del entrenador (`EventosParamList`).
  - Vista mensual con `Calendar` y semanal con `WeekCalendar` dentro de `CalendarProvider` (`react-native-calendars` 1.1314, JS puro). El proveedor se mide por su contenido (`flex: 0`) dentro del `ScrollView`.
  - Los nombres de días y meses salen de `Intl` en el idioma activo (`LocaleConfig`).
  - Un punto por tipo: entrenamiento en primario y partido en éxito. Las tarjetas siempre indican el tipo con texto e icono.
  - Los eventos se leen en tiempo real en el rango visible: semana de lunes a lunes o semanas completas del mes. El coordinador hace una consulta por colección y el resto de roles, una por equipo y colección.
  - Equipo activo del entrenador (§8.9): `EquipoActivoProvider` en `SignedInPanel`. Por defecto es su primer equipo y la elección dura mientras la sesión está abierta. Desde BL-12 se recuerda en el dispositivo (ADR-0073).
- **Consecuencias:** con muchas rutas, TypeScript no distribuye la unión de rutas sobre las sobrecargas de `navigate` (más de 25 combinaciones). `abrirRutaGestion` y `abrirGestionDesdeTab` la tipan una sola vez.

## ADR-0038 · Edición, cambio de última hora y cancelación de eventos

- **Decisión:**
  - Solo se editan o cancelan los eventos `programado`. Los que están en juego, finalizados o cancelados se gestionan en sus pantallas de las Fases 5 y 7. Al editar no se cambia de equipo.
  - Validación de cliente:
    - fecha dentro de la temporada activa;
    - fin posterior al inicio;
    - entrenamiento de 8 h como máximo;
    - concentración antes del partido y como mucho 6 h antes;
    - partes entre 1 y 4, minutos entre 1 y 60, jornada entre 0 y 100.
      Las reglas mantienen su validación estructural: no leen la temporada, para que el alta de una serie no gaste accesos.
  - Partes y minutos por defecto según la modalidad de la categoría del equipo (`PARTES_POR_DEFECTO`). Cambiar de equipo en un partido nuevo los recalcula.
  - IDs generados en el cliente al abrir el formulario (`{id}`, `{id}-002`…): reintentar un guardado fallido escribe los mismos documentos. Desde BL-11, los de una serie llevan `serie_uid` y se editan o cancelan juntos (ADR-0080).
  - Una serie se crea en un batch de hasta 120 eventos (241 escrituras con su agenda).
  - Cambio de última hora: si cambia la fecha, la hora (inicio, fin o concentración) o el lugar de un evento cuya convocatoria está `publicada`, la transacción marca `cambio_importante_en` con hora de servidor. También registra `cambio_ultima_hora` en la auditoría con un resumen neutro: «Equipo · 2026-03-12 18:00 → 2026-03-12 19:00 · Campo 1 → Campo 2».
  - Cancelar exige un motivo de hasta 500 caracteres. La transacción libera la agenda y registra la nueva acción de auditoría `cancelacion_evento`, añadida al modelo, a las reglas y a i18n.
  - Avisos inline (§12): `NotificationContext` escucha los eventos de los 30 días siguientes de los equipos del usuario (todos los roles salvo el coordinador). Avisa, con prioridad alta («warning»), cuando un evento conocido pasa a cancelado o cuando avanza su `cambio_importante_en`. Nunca avisa a quien hizo el cambio.
- **Consecuencias:**
  - Hasta la Fase 5 no hay convocatorias publicadas, así que `cambio_importante_en` solo se marca en eventos con convocatoria publicada, que en QA se crean desde la UI del emulador.
  - Los avisos llegan a todos los miembros de los equipos que ven el evento. El aviso solo a los convocados, la bandeja y el push (prioridad alta) llegan en las Fases 5 y 9, igual que la cancelación en cascada de la convocatoria.

## ADR-0039 · Calendario del Club Demo

- **Decisión:** `seed-demo-club` añade 4 semanas de eventos programados (`calendarioDemo` en `scripts/lib/demo-dataset.ts`), cada uno con su agenda.
  - Entrenamientos: dos por equipo y semana, de 90 min.
  - Partidos: uno el sábado, con concentración 45 min antes.
  - Los horarios no solapan campos ni staff, y `seed-demo.test` lo comprueba con `detectarConflictos`.
  - IDs deterministas: `ent-{equipo}-{yyyymmdd}` y `par-{equipo}-{yyyymmdd}`.
  - Se generan desde el día del seed. Si ese día cae fuera de la temporada 2025/26 de §16, se generan en sus últimas 4 semanas (junio de 2026).
- **Consecuencias:** repetir el seed otro día añade los eventos nuevos sin duplicar los ya creados. La actividad pasada (asistencia, actas) llega con `backfill-demo-activity` (Fase 8).

## ADR-0040 · Una convocatoria por evento y publicación en transacción

- **Decisión:**
  - Cada evento tiene como mucho una convocatoria, con ID determinista `{tipo}_{eventoUid}`, enlazada desde `evento.convocatoria_uid`.
  - Guardar y publicar es una transacción (`convocatorias.service.guardarConvocatoria`):
    1. lee el evento (debe seguir `programado`) y la convocatoria;
    2. escribe la convocatoria con la copia de `fecha_evento` y `lugar`;
    3. enlaza el evento;
    4. al publicar, o al editar una ya publicada, crea en `pendiente` las respuestas de los convocados que aún no tienen. Las existentes no se tocan: solo el jugador o su familia pueden cambiarlas.
  - Al editar una publicada, sigue publicada («Guardar cambios») y repite las comprobaciones de publicación. Las cerradas y canceladas no se editan.
  - Editar la fecha, la hora o el lugar del evento actualiza la copia de la convocatoria.
  - Cancelar el evento cancela su convocatoria en la misma transacción (deuda de la Fase 4).
  - El cierre por fecha es efectivo sin escribir nada: las reglas rechazan respuestas tras `cierre_respuestas_en` y la app la muestra como «Cerrada» (`estadoVisible`). El estado `cerrada` solo se guarda con el cierre manual.
  - Por defecto se convoca a toda la plantilla. El cierre por defecto es el inicio menos `horas_cierre_convocatoria`. Desde BL-13 se propone sin los lesionados ni, en los partidos, los sancionados (ADR-0076).
  - Los externos son jugadores de otros equipos activos de la temporada.
  - Al publicar se avisa si hay menos convocados que jugadores en campo en la modalidad («Continuar de todos modos») y de los conflictos de los convocados: eventos solapados (agenda y plantillas), lesiones y sanciones (`detectarConflictos`, ADR-0035).
- **Consecuencias:**
  - Un jugador que se quita y se vuelve a convocar conserva su respuesta anterior.
  - Las lesiones y sanciones de un externo solo se ven si el staff puede leerlas: las de otro equipo no. Desde BL-14, su lesión activa sale de un resumen de disponibilidad (ADR-0083).

## ADR-0041 · Respuestas e incidencias de salud por lesión

- **Decisión:**
  - «Confirmar» es un toque y borra motivo y comentario.
  - «No puedo» abre un modal con motivo (lesión, enfermedad, permiso, estudios u otro) y comentario, ambos opcionales.
  - La respuesta se escribe en una transacción que lee la anterior.
  - Un «No puedo» por lesión crea, en la misma transacción, una incidencia `molestia` con `revisada: false` en el equipo del jugador. Solo se crea si la respuesta anterior no era ya una lesión (`generaIncidencia`). Así, un doble toque (CL-03) no la duplica.
  - No se puede comprobar si la incidencia ya existe: las reglas niegan leer un documento inexistente que se autoriza por sus datos. Por eso el ID es nuevo y la idempotencia sale de la respuesta anterior.
  - El familiar responde en nombre del tutelado (`respondido_por` = el familiar).
  - Para responder en ≤ 3 pasos (RNF-004), la confirmación está:
    - en Inicio: próximo evento y convocatorias abiertas del jugador, y tarjeta de cada tutelado;
    - en el detalle del evento;
    - en «Mis convocatorias».
      Las tarjetas del calendario muestran la respuesta.
- **Consecuencias:** el aviso al entrenador por cada respuesta llega con el push de la Fase 9. Hasta entonces, su panel y su Inicio se actualizan en tiempo real.

## ADR-0042 · El ayudante en el pase de lista

- **Contexto:** el ayudante pasa lista (§7.2), pero las reglas de la Fase 1 no le dejaban crear incidencias de salud ni tocar convocatorias.
- **Decisión:** dos permisos acotados, cada uno con test positivo y negativo.
  - Crear una incidencia de salud de su equipo solo sin revisar (`revisada: false`), activa, ligada a un evento (`origen_evento_uid`) y reportada por él (`isBorradorDelAyudante`).
  - Cancelar la convocatoria de su equipo, sin cambiar nada más, al cancelar el entrenamiento desde «¿El entrenamiento fue cancelado?».
- **Consecuencias:** las incidencias que crea quedan pendientes de revisión del entrenador o del coordinador, que las ven como lesiones sin revisar (ADR-0043).

## ADR-0043 · Pase de lista y escalado de lesiones

- **Decisión:**
  - La lista son los convocados de una convocatoria publicada o cerrada. Si no hay, la plantilla del equipo.
  - Orden: confirmados, pendientes y los que rechazaron. Por defecto todos `presente`, salvo los que rechazaron: `ausente` con su motivo.
  - Tocar la fila alterna presente ↔ ausente. Ausente o Justificado abren el selector de motivo.
  - Modo «uno a uno» con botones Anterior y Siguiente y gesto horizontal (eventos táctiles de `View`, sin librería de gestos).
  - Guardar es una transacción (`asistencia.service.guardarAsistencia`) que:
    - escribe solo las filas cambiadas (ID = jugador);
    - marca `asistencia_registrada_en/por` (entrenamiento) o `asistencia_validada` (partido; el partido no puede iniciarse sin ella, §8.7);
    - crea una incidencia `lesion` sin revisar en el equipo del evento por cada nueva ausencia por lesión.
  - Si nadie está presente en un entrenamiento: «¿El entrenamiento fue cancelado?» con «Cancelar entrenamiento / Volver a la lista».
  - Escalado inline (§8.5): `NotificationContext` escucha las incidencias sin revisar (coordinador: todo el club; entrenador: sus equipos) y avisa de las nuevas que no creó el propio usuario.
- **Consecuencias:** la revisión de esas incidencias llega con el módulo de salud (Fase 6), y el push al coordinador y al entrenador, con la Fase 9.

## ADR-0044 · Recordatorios y avisos de convocatoria sin push

- **Decisión:**
  - «Recordar a pendientes» abre la hoja nativa de compartir (`share.service`, `Share` de React Native) con un texto con el evento y los pendientes, para enviarlo por WhatsApp o correo. En la Fase 9 se añadirá el push (hecho: ADR-0062).
  - El panel muestra «No se pudo notificar a X jugadores» cuando las funciones de la Fase 9 rellenen `notificacion_fallida_uids`.
  - Avisos inline para el jugador y su familia (§12):
    - convocatoria nueva (aparece publicada);
    - convocatoria editada (cambia estando publicada);
    - convocatoria cancelada.
      Nunca avisan al autor del cambio.
  - El botón «✓ Confirmar» usa la nueva variante `success` de `Button` (verde, contraste AA en claro y oscuro). «✗ No puedo» usa `danger`. Ambos son de 60 px.
- **Consecuencias:** los avisos llegan a quien tiene la app abierta. La bandeja, el push y los recordatorios programados (24 h antes) llegan con la Fase 9.

## ADR-0045 · Reglas de bienestar: formularios inexistentes y equipo del evento

- **Decisión:**
  - **Formularios que aún no existen:** cualquier miembro activo puede saber que un formulario de bienestar o su `privado/ciclo` todavía no existe (`allow get: if resource == null && isActiveMember`). La transacción que lo crea o lo edita necesita leerlo, y las reglas que autorizan por los datos del documento niegan la lectura de uno inexistente. No revela ningún dato.
  - **Equipo del formulario:** `equipo_uid` debe ser el del evento, comprobado con `get()` en el evento. Así, el formulario de un jugador externo lo ve el staff del evento, no el de su equipo.
  - **Ventanas temporales:** pre de 24 h antes al inicio y post del final a 24 h después. Las aplica la app (`estadoFormulario`), no las reglas: el modo sin conexión (Fase 11) podrá enviar más tarde un formulario rellenado a tiempo. La edición durante 24 h sí la imponen las reglas, con la hora de servidor de `creado_en`.
- **Consecuencias:** tests de reglas positivos y negativos en `rules/bienestar-salud-fase6.test.ts`.

## ADR-0046 · Formularios de bienestar

- **Decisión:**
  - Estados de cada formulario:
    - `pronto` (aún no se abre);
    - `abierto`;
    - `editable` (enviado hace menos de 24 h);
    - `enviado`;
    - `cerrado` (no se rellenó);
    - `cancelado`.
      Las ventanas son semiabiertas `[inicio, fin)`.
  - Escalas 0–10 con el componente `Escala`: once botones de 44 px y etiquetas en los extremos. El RPE (CR-10) muestra el descriptor del valor elegido.
  - `fecha` = inicio del evento, para que la carga cuente el día de la sesión (§9.2). La duración del post es por defecto la del evento: en un partido, partes × minutos.
  - Fase del ciclo: se pregunta solo en equipos femeninos, o mixtos si la jugadora lo activó en su perfil (`privado/datos.registrar_fase_menstrual`, tarjeta «Bienestar» del perfil). Es opcional, con «Prefiero no decirlo». Si se deja vacía tras haberla registrado, queda en «prefiero no decirlo», porque el documento no se borra.
  - Acceso:
    - desde el detalle del evento, con el estado de cada formulario;
    - desde Inicio: formularios pendientes del jugador y en la tarjeta de cada tutelado;
    - desde la respuesta a la convocatoria mientras está abierta la ventana del pre (§8.4). Es un enlace al formulario, no un formulario desplegable en la misma tarjeta.
- **Consecuencias:** los recordatorios push (2 h antes y 1 h después) llegan con la Fase 9.

## ADR-0047 · Cálculos de bienestar y carga y resumen del entrenador

- **Decisión:**
  - `domain/stats/bienestar.ts` implementa §9.2 con los umbrales de `config/thresholds.ts`:
    - Hooper y su semáforo (12 / 20);
    - sRPE;
    - ACWR con ventanas `(ahora − N días, ahora]` y «sin datos suficientes» si la crónica es 0;
    - niveles y «Fuera de rango»;
    - carga muscular (últimos 5 pre);
    - riesgo;
    - alertas.
  - Riesgo = máximo de:
    - ACWR: carga baja u óptima → bajo; precaución → moderado; > 1.5 → alto. La carga baja da su propia alerta de desentrenamiento;
    - Hooper del último pre: bueno, moderado o alto → bajo, moderado o alto;
    - lesión activa → alto.
  - Formularios pendientes: ventanas abiertas en los últimos 7 días sin rellenar. Alerta con ≥ 2.
  - Resumen por evento (`domain/bienestar/resumen.ts`): medias del equipo, semáforo, sRPE, ACWR y riesgo por jugador con el historial del equipo de 28 días, molestias de intensidad ≥ 7 y alertas ordenadas por riesgo.
  - La fase del ciclo solo la ve el staff con su rol (entrenador o ayudante del equipo), nunca el coordinador (ADR-0015).
- **Consecuencias:** la alerta de asistencia baja necesita las estadísticas de asistencia de la Fase 8. La función ya la admite, pero el resumen no la calcula aún.

## ADR-0048 · Módulo de salud

- **Decisión:**
  - **Reporte del jugador o su familia:** es privado (tipo, zona, gravedad y nota) y queda activo y sin revisar. El equipo de la incidencia es el del jugador. El entrenador recibe el aviso inline de lesiones sin revisar (ADR-0043).
  - **Incidencias del staff:** el coordinador o el entrenador del equipo las crean y editan, y quedan revisadas. El jugador se elige de su plantilla y no cambia al editar.
  - **Seguimiento:** nota y % de progreso en un batch que marca la incidencia como revisada y pasa una `activa` a «en recuperación» cuando hay progreso.
  - **Alta:** estado `alta`, fecha de hoy y 100 %.
  - **Lectura:**
    - el jugador y su familia, en solo lectura, con una gráfica de progreso (`ProgressChart`, SVG propio; la librería de gráficas se elige en la Fase 8);
    - el ayudante consulta la salud y la ficha del equipo sin editar;
    - el coordinador llega a la salud del club desde el indicador de lesiones del dashboard.
  - **Ficha del equipo** (entrenador y ayudante): plantilla por dorsal con el estado de salud más grave abierto. «● Lesión» marca la lesión activa, como en las convocatorias.
- **Consecuencias:** las consultas filtran por equipo o por jugador con igualdad (una por equipo o tutelado), como exigen las reglas.

## ADR-0049 · Máquina de estados del partido y reglas

- **Decisión:**
  - Acciones de `domain/partido/stateMachine.ts`:
    - `iniciar`: `programado → en_curso`, parte 1;
    - `pausar` y `reanudar`: `en_curso ⇄ descanso` (pausa de hidratación);
    - `fin_parte`: de `en_curso` o `descanso` a `entre_partes`, o a `finalizado` en la última parte;
    - `iniciar_parte`: `entre_partes → en_curso`, parte siguiente.
      `cancelado` solo se alcanza desde `programado` (cancelar el evento).
  - Las reglas aceptan exactamente esas transiciones (`transicionOk`), y `parte_actual ≤ partes`. Un test de dominio comprueba que la lista de las reglas coincide con la de la máquina.
  - Cada acción es una transacción: lee el partido del servidor, comprueba la transición y escribe estado, parte, reloj y la incidencia automática:
    - `inicio_parte` y `fin_parte`, con ID determinista (`inicio-parte-N`, `fin-parte-N`): un segundo dispositivo no las duplica;
    - `pausa_hidratacion`.
  - **Configuración** (partes y minutos) y **sistema**, como la alineación, solo con el partido `programado`. Guardar la configuración actualiza en la misma transacción el fin de su `agenda`, porque cambia la duración.
  - **Correcciones:** con el partido `finalizado` y el acta aún abierta, el staff puede anular o corregir el minuto de una incidencia (no crear nuevas) antes de cerrar el acta.
  - **Inicio:** las reglas exigen la asistencia validada. El número de titulares, los dorsales y los ausentes de la alineación los comprueba la app (`bloqueosInicio`), porque las reglas no pueden recorrer la lista.
- **Consecuencias:** tests de reglas positivos y negativos en `rules/partido-fase7.test.ts`.

## ADR-0050 · Reloj del partido con la hora del servidor

- **Decisión:**
  - Al empezar una parte o pausarla se escribe `serverTimestamp()` en `reloj.parte_iniciada_en` o `reloj.pausado_desde`. Al reanudar, la pausa se suma a `segundos_pausados`.
  - Cada dispositivo calcula el minuto (§9.3) con su hora corregida por el desfase con el servidor. `reloj.service` lo mide al abrir el partido: escribe `serverTimestamp()` en el `actualizado_en` del propio usuario (campo ya permitido por las reglas de `users`), lo lee del servidor y lo compara con el punto medio de la escritura. Si falla, el desfase es 0.
  - Pausado o entre partes, el reloj se congela. Pasado el límite de la parte se muestra `límite'+exceso'`. Las incidencias guardan el minuto reglamentario y el añadido por separado.
  - El minuto que propone el registro es el del reloj y se puede editar con un `Stepper` (nuevo componente base, §10). No baja del primer minuto de la parte; lo que pasa del límite es añadido.
- **Consecuencias:** la precisión es la de la latencia de una escritura (menos de un segundo), suficiente para mostrar minutos.

## ADR-0051 · Registro de incidencias en el partido

- **Decisión:**
  - **Flujo** (≤ 3 toques):
    - gol, gol en propia y roja: tipo → jugador → confirmar (el gol admite una asistencia opcional);
    - amarilla: tipo → jugador. Si es la segunda, pide confirmación;
    - sustitución: tipo → sale → entra;
    - rival: tipo → dorsal (opcional) → registrar.
  - **Segunda amarilla:** se registra como una sola incidencia `segunda_amarilla`, que implica la expulsión, sin una `roja` aparte. Con el rival, si coincide el dorsal anotado.
  - **Situación de cada jugador:**
    - titulares en el campo y reservas en el banquillo;
    - solo entra un reserva;
    - el sustituido vuelve al banquillo y puede volver a entrar (cambios ilimitados en fútbol base);
    - el expulsado no vuelve ni recibe más incidencias.
  - **Marcador:** se deriva siempre de las incidencias no anuladas. `partido.marcador` es una copia que se actualiza en el mismo batch que cada incidencia o anulación, para el calendario y el Inicio. Al cerrar el acta se fija.
  - **Deshacer:** solo la última incidencia del staff; las de estado no.
  - **Quién registra:** entrenador o ayudante con su rol activo. El coordinador sigue el partido en solo lectura (§8.7), aunque las reglas le permitan más.
  - **Columnas:** local a la izquierda y visitante a la derecha. Los botones de la columna visitante van con `row-reverse`.
- **Consecuencias:** corregir el minuto de una incidencia ya registrada (lo permiten las reglas) queda en el backlog (BL-17). Hecho después: se toca en el timeline (ADR-0077).

## ADR-0052 · Cierre del acta y sanciones

- **Decisión:**
  - **Lecturas previas al batch:**
    - las sanciones del equipo;
    - para quien vio amarillas, sus `estadisticas_jugador` en las actas ya cerradas del equipo en la temporada.
  - **Un único batch:**
    - el partido (`finalizado`, resultado, `acta_cerrada`, quién y cuándo);
    - una `estadisticas_jugador` por convocado (§9.3);
    - las sanciones nuevas, con ID determinista `{partido}_{jugador}_{motivo}`;
    - el descuento de las vigentes;
    - la auditoría `cierre_acta`.
      Probado contra las reglas con 18 estadísticas.
  - **Sanciones:**
    - roja directa: `partidos_sancion_roja` partidos;
    - expulsión por doble amarilla: 1 partido (motivo `roja`);
    - acumulación: 1 partido cada vez que las amarillas de la temporada en el equipo cruzan un múltiplo de `amarillas_para_sancion`. Las dos de una doble amarilla no cuentan para el ciclo.
  - **Descuentos:** cada acta descuenta un partido a las sanciones vigentes del equipo de quien no jugó (no a las que nacen en ese partido).
- **Consecuencias:**
  - El aviso «Acta cerrada» al equipo llega por la bandeja y el push de la Fase 9. En la Fase 7, quien sigue el partido recibe el aviso inline.
  - Anular una incidencia con el acta cerrada (coordinador) no recalcula estadísticas ni sanciones (BL-16). Hecho después: se recalculan el marcador, las estadísticas y las sanciones (ADR-0079).

## ADR-0053 · LineupEditor sin librería de gestos

- **Decisión:**
  - **Arrastrar:** el banquillo (reservas y disponibles) se arrastra al campo con el sistema de respondedores de React Native (`onResponderGrant/Move/Release`) y `Animated`. No se añade `react-native-gesture-handler`.
    - La ficha se suelta en el puesto más cercano dentro de un radio, calculado con la posición de la ficha (`onLayout`) y el desplazamiento.
    - Mientras se arrastra, el `ScrollView` no se desplaza.
  - **Alternativa accesible:** cada fila tiene «Titular», «Reserva» y «Quitar».
    - «Titular» va al puesto elegido en el campo o al primero libre.
    - Tocar dos puestos los intercambia.
    - Si el puesto está ocupado, el ocupante va a donde estaba el jugador.
  - **Puestos:** los titulares ocupan puestos por índice del sistema (`orden`). Al cambiar de sistema conservan el índice con la posición nueva; los que no caben pasan al banquillo.
  - **Dorsales:** por partido, por defecto el habitual. Sin dorsal habitual queda 0 y no se puede guardar. Repetidos o fuera de 1–99 → error.
- **Consecuencias:** en un dispositivo real hay que comprobar el arrastre dentro del modal (QA PV-02). Desde BL-18 también se arrastran los puestos del campo (ADR-0087).

## ADR-0054 · Seguimiento del partido y preferencia «partidos»

- **Decisión:**
  - Nueva preferencia `preferencias_notificacion.partidos` (inicio, goles y acta de los partidos que sigue, §12), activada por defecto y visible en el Perfil. Los perfiles anteriores la tienen activada.
  - Quien sigue el partido en la pantalla (jugador, familiar o coordinador) recibe avisos inline del inicio, cada gol y el cierre del acta si tiene la preferencia activada.
  - Bloque «Partido en curso» en el Inicio del entrenador, el ayudante y el jugador. El ayudante tiene además un acceso directo en los eventos de hoy. Desde el detalle del evento:
    - «Preparar partido» (staff);
    - «Partido en vivo»;
    - «Cerrar el acta»;
    - «Resumen del partido».
- **Consecuencias:** los avisos con la app cerrada (push) y la bandeja llegan con la Fase 9 y usarán la misma preferencia.

## ADR-0055 · Fuentes de datos de las estadísticas

- **Contexto:** §8.8 pide la media y el ranking de asistencia del equipo también al jugador y a su familia, pero las reglas solo les dejan leer su propio registro de `asistencia/{jugador}` (con el motivo y la nota). Además, las estadísticas competitivas por jugador sumarían una lectura por partido o una consulta _collection group_ con sus propias reglas.
- **Decisión:**
  - **Resumen del pase de lista en el evento:** `entrenamientos|partidos.asistencia_resumen` = `persona_uid → presente | ausente | justificado`, sin motivo ni nota. Se escribe en la misma transacción que el pase de lista o la validación de la asistencia del partido (`asistencia.service`). Lo lee quien lee los eventos del equipo, también los compañeros: es lo que permite calcular la media y el ranking. Las reglas solo admiten esos tres estados, con 60 jugadores como máximo, y solo lo escribe el staff (el ayudante incluido). En un partido con el acta cerrada ya no cambia.
  - **Lecturas puntuales** (`services/stats.service.ts`), filtradas por los mismos campos con los que autorizan las reglas:
    - eventos del equipo (o del club, para el coordinador) en el rango;
    - `estadisticas_jugador`: el jugador y su familia leen su documento `{jugador}` de cada partido con el acta cerrada (una lectura por partido); el staff y el coordinador listan la subcolección de cada partido. No hay consultas _collection group_;
    - bienestar y salud por equipo y jugador; el bienestar del jugador estrena el índice `bienestar(equipo_uid, jugador_uid, eliminado_en, fecha)`;
    - formularios de bienestar del club: una agregación `count` por equipo en el servidor, sin descargar los documentos.
  - **Cálculo en memoria** (`domain/stats/*`): jugador y equipo cargan la temporada una vez y el filtro de rango recalcula sin volver a leer. El club carga solo el periodo elegido.
  - **Métricas:**
    - asistencia (§9.1): la media del equipo es la media de las tasas individuales; el ranking ordena por tasa y, a igual tasa, por presencias; los empates comparten puesto;
    - competitivas: las del jugador salen de sus `estadisticas_jugador`; PJ, G, E, P, GF y GC del equipo, de los marcadores de las actas cerradas; TA y TR, de sus estadísticas;
    - bienestar completado del club: enviados frente a esperados (pre y post de cada presente en los eventos con lista pasada), como mucho 100 %.
- **Consecuencias:**
  - Los eventos con la lista pasada antes de la Fase 8 no tienen resumen y no cuentan en las estadísticas. El dataset demo ya lo incluye.
  - Si un club acumula muchas actas, la lectura por partido del jugador crece con ellas. Una temporada de fútbol base son unos 30–40 partidos.
  - Cierra lo que la Fase 6 dejó pendiente: el resumen de bienestar calcula la alerta de asistencia baja con las listas de los últimos 30 días.

## ADR-0056 · Gráficas y compartir

- **Contexto:** la Fase 6 pospuso la elección de la librería de gráficas (ADR-0048). §8.8 pide barras, línea y donut, y compartir como imagen o PDF, sin salir de Expo Go.
- **Decisión:**
  - **Gráficas:** `react-native-gifted-charts` (SVG sobre `react-native-svg`, que ya estaba). Con React Native ≥ 0.87 usa el gradiente nativo, así que no hace falta `expo-linear-gradient`. Se envuelve en `ui/components/Charts.tsx` (`GraficaBarras`, `GraficaLinea` y `GraficaDonut`) con los colores del tema, etiquetas en los valores y un resumen en texto para el lector de pantalla. `ProgressChart` (salud) sigue siendo SVG propio.
  - **Imagen:** `react-native-view-shot` captura la vista de las estadísticas como PNG y `expo-sharing` abre la hoja nativa.
  - **PDF:** `expo-print` genera el PDF a partir de un informe HTML (`domain/stats/informe.ts`, textos ya traducidos y escapados) y se comparte igual.
  - En los tests, las gráficas son un host con sus datos en `chartData` y las tres librerías de compartir son mocks (`test/mocks/libraries.tsx`).
- **Consecuencias:** sin hoja de compartir en el dispositivo, la app avisa con «No se puede compartir desde este dispositivo.».

## ADR-0057 · Estadísticas «a fin de temporada»

- **Contexto:** la temporada demo 2025/26 termina el 30 de junio de 2026. Pasada esa fecha, los rangos «último mes» y «último trimestre» contados desde hoy quedarían vacíos, y lo mismo le pasaría a un club real entre temporadas.
- **Decisión:**
  - **Fecha de referencia** (`fechaReferencia` en `domain/stats/rango.ts`): hoy o, si la temporada activa ya terminó, el final de su último día. `fecha_fin` se guarda a mediodía, así que se toma hasta las 23:59 para no dejar fuera los eventos de la tarde. Se fija al abrir la pantalla.
  - Los rangos, las ventanas fijas (gráfica mensual, alerta de 30 días y carga crónica de 28 días) y las cargas usan esa fecha.
  - **Aviso:** bajo el selector de periodo, «La temporada ha terminado: datos hasta el 30 jun 2026». En el PDF va en el subtítulo, y el pie lleva la fecha real de generación.
- **Consecuencias:** el resumen de bienestar de un evento sigue usando la hora actual (ADR-0047). Con BL-19 la misma fecha de referencia vale para las temporadas anteriores (ADR-0078).

## ADR-0058 · Actividad demo y dataset exportado

- **Decisión:**
  - **Actividad pura y determinista:** `scripts/lib/demo-actividad.ts` construye, encima del Club Demo, los `days` días anteriores al calendario del seed para un equipo:
    - entrenamientos finalizados con su pase de lista;
    - partidos de los sábados con la convocatoria cerrada y sus respuestas, alineación, incidencias, asistencia, acta cerrada, `estadisticas_jugador` y sanciones calculadas con el dominio de la app (como el cierre del acta);
    - formularios de bienestar pre y post, con algunos sin rellenar;
    - la lesión en seguimiento del seed.
  - **Partidos:** en el equipo demo, el último sábado es el partido jugado del seed; así hay 4 partidos jugados en 30 días.
  - **Perfiles de jugador** para que haya de todo: jugador1 asiste casi siempre; jugador2 falta (alerta de asistencia baja); el 3.º acumula fatiga (Hooper alto); el 5.º está lesionado.
  - **Script:** `scripts/backfill-demo-activity.ts --club-id=demo-club-2025 --team-uid=infantil-preferente --days=30` (los valores por defecto) es idempotente (IDs deterministas) y, como el seed, se niega a escribir sin `--emulator`.
  - **Export:** `npm run demo:export` arranca los emuladores, ejecuta el seed y el backfill, y guarda el resultado en `emulator-data/`. `npm run emulators:demo` lo carga.
    - El export vacía la carpeta, así que la explicación vive en `docs/SETUP.md` y no en un README dentro de `emulator-data/`.
    - `.gitattributes` marca `emulator-data/firestore_export/**` como binario para que git no toque los finales de línea.
- **Consecuencias:**
  - `emulators:demo` guarda al salir los cambios hechos durante la sesión (`--export-on-exit`). Para volver al dataset versionado, `git checkout -- emulator-data` o `npm run demo:export`.
  - Las fechas del dataset exportado son las del día en que se generó. Generado fuera de la temporada 2025/26, el calendario cae en junio de 2026 (ADR-0034) y las estadísticas se ven «a fin de temporada» (ADR-0057).

## ADR-0059 · Catálogo de notificaciones, textos y destinatarios

- **Decisión:**
  - **Un catálogo** (`functions/src/lib/catalogo.ts`) con los tipos de §12 para la bandeja y el push. Cada tipo dice:
    - qué preferencia lo controla: `convocatorias`, `cambios_evento`, `respuestas`, `salud`, `recordatorios` o `partidos`. Sin preferencia (siempre se envían): alta y baja en un equipo y solicitud de acceso. Las preferencias que faltan en el perfil cuentan como activadas (ADR-0054);
    - su prioridad: alta solo para el cambio de última hora y el evento cancelado;
    - si lleva las acciones rápidas: convocatoria publicada o editada y recordatorio de convocatoria.
  - **Textos en el idioma del destinatario** (`users.idioma`, por defecto `es`, §11; desde BL-27, si el perfil sigue al dispositivo, el idioma de cada móvil, ADR-0090):
    - la bandeja guarda claves (`titulo_key`, `cuerpo_key`) y parámetros neutros (`fecha_ms`, `evento_tipo`, `titulo`, `tipo_salud`…), y la app la pinta con su i18n: si el usuario cambia de idioma, la bandeja cambia con él;
    - el push se pinta en las funciones con `lib/textos.ts`, una copia del espacio `push` de `es.json` y `en.json`. `test/textos.test.ts` comprueba que son iguales. Los textos que solo usa la app (canales, acciones, permiso) van en `avisosPush`;
    - las fechas del push se escriben en `Europe/Madrid` (las funciones se ejecutan en UTC). Un club de otra zona necesitaría un campo propio. Desde BL-20, la zona de cada club (ADR-0085).
  - **Destinatarios** con las mismas relaciones que las reglas (`miembros` activos): el jugador (`persona_uid`), su familia (`jugadores_tutelados`), el staff (`equipos_entrenador`, `equipos_ayudante`) y los coordinadores (`roles`). Nunca se avisa al autor del cambio (`actualizado_por` o `creado_por`).
  - **La tabla de §12, concretada:**
    - convocatoria publicada, editada o cancelada → cada convocado y su familia, una notificación por jugador (con su nombre y las acciones). Si se edita publicada, los añadidos reciben «nueva» y los quitados, «cancelada». La fecha y el lugar los avisa el evento, y si se cancela el evento no se avisa además de la convocatoria;
    - respuesta (confirmada o rechazada por el jugador o su familia) → entrenadores del equipo, sin los ayudantes;
    - cambio de última hora o cancelación → entrenadores y ayudantes, los jugadores del evento (los de su convocatoria publicada o cerrada; sin convocatoria, la plantilla) y sus familias;
    - alta o baja en un equipo de la temporada activa → el jugador, su familia y los entrenadores;
    - lesión, molestia o enfermedad nueva → entrenadores del equipo y coordinadores. Incluye las del pase de lista del ayudante (ADR-0042) y las que crea una respuesta por lesión (ADR-0041);
    - solicitud de acceso nueva o reenviada → coordinadores;
    - inicio, gol (a favor o en contra) y acta cerrada → los jugadores del partido y sus familias, con la preferencia `partidos`.
  - `documento_caduca` está en el catálogo, pero sin textos ni función: los documentos médicos llegan en la Fase 10.
- **Consecuencias:** un tipo nuevo exige el catálogo, sus textos en las funciones y en los JSON de la app (el test falla si difieren) y su destino en `domain/bandeja.ts`.

## ADR-0060 · Bandeja y envío del push

- **Decisión:**
  - **`notificar`** (`functions/src/notifications/notificar.ts`) hace, por cada destinatario:
    1. nada si tiene desactivada la preferencia del tipo;
    2. `create` de `users/{uid}/notificaciones/{id}` con un **ID determinista** (tipo, entidad, jugador e ID del evento de Cloud Functions). Si ya existe (reintento del trigger, recordatorio repetido), no reenvía nada;
    3. un push por dispositivo, en su idioma, y todos los mensajes de la ejecución en un único envío (Expo agrupa de 100 en 100).
  - **Expo Push API** con `expo-server-sdk` 8 detrás de una interfaz pequeña (`ServicioPush`), que los tests sustituyen. El SDK es solo ESM: lo carga el `require(esm)` de Node 24 desde el paquete CommonJS de las funciones. El token de acceso de Expo (`EXPO_ACCESS_TOKEN`) es opcional: solo hace falta si se activa la seguridad de push en EAS.
  - **Mensaje:** título y cuerpo, `data` con el deep link (`url`) y los campos sueltos (`club_uid`, `tipo`, `ref_tipo`, `ref_uid`, `notificacion_uid`, `jugador_uid`), canal de Android (`default` o `urgente`), sonido (`urgente.wav` en prioridad alta), `priority: high` y la categoría `convocatoria` si lleva acciones.
  - **Tickets:** `DeviceNotRegistered` borra el dispositivo al momento. Los correctos se guardan en `push_recibos/{ticket}` (solo funciones; las reglas niegan todo al cliente).
  - **Recibos:** `recibosPush` (cada 30 minutos) consulta los tickets de más de 15 minutos. `DeviceNotRegistered` borra el dispositivo; el resto se descarta, igual que los de más de 24 horas, que Expo ya no guarda.
  - **«No se pudo notificar a X jugadores»** (§8.4): al publicar, los convocados a los que no llegó ningún push (ni a ellos ni a su familia: sin cuenta, sin dispositivo, con la preferencia desactivada o con el envío rechazado) van a `notificacion_fallida_uids`. Sale de los tickets, no de los recibos: un recibo fallido llega cuando el panel ya mostró el resultado.
  - **Dispositivos:** `users/{uid}/dispositivos/{token saneado}`. La app lo escribe al tener permiso (y al renovarse el token) y lo borra al cerrar sesión.
- **Consecuencias:**
  - Reintentar un trigger o solapar dos ejecuciones programadas no duplica la bandeja ni el push.
  - Un dispositivo compartido entre dos cuentas recibe los avisos de la última que inició sesión.

## ADR-0061 · Triggers y recordatorios programados

- **Decisión:**
  - **Detectores puros** (`lib/detectores.ts`) sobre el documento antes y después: los triggers solo leen y deciden con ellos. Tests sin emulador para cada caso.
  - **Triggers** (2.ª gen, `europe-west1`): `notificarConvocatoria`, `notificarRespuesta`, `notificarEntrenamiento` y `notificarPartido` (cambio de última hora con `cambio_importante_en`, cancelación, inicio y acta cerrada), `notificarGol`, `notificarEquipo`, `notificarSalud` y `notificarSolicitud`.
  - **Recordatorios** (`recordatorios`, cada 15 minutos, `Europe/Madrid`):
    - convocatoria publicada y abierta, 24 h antes del evento, a los jugadores pendientes y sus familias;
    - bienestar pre, 2 h antes del inicio, y post, 1 h después del final, a quien aún no lo ha rellenado (en el post, solo a los presentes si ya hay lista). El final de un partido es el inicio más partes × minutos + 30 minutos.
    - Cada ejecución revisa una ventana de 60 minutos: si se pierde una ejecución, la siguiente la cubre, y el ID determinista evita avisar dos veces. Como mucho un recordatorio por jugador, evento y tipo.
  - **Consultas _collection group_** sobre `convocatorias.fecha_evento`, `entrenamientos.fecha_inicio`, `entrenamientos.fecha_fin` y `partidos.fecha_inicio`, con sus índices de campo en `firestore.indexes.json`. Solo las usan las funciones (Admin SDK); la app sigue sin usarlas (ADR-0055).
  - **Seguidores del partido:** el push del inicio, los goles y el acta llega a los jugadores del partido y sus familias con la preferencia `partidos` (ADR-0054). El coordinador sigue el partido desde la pantalla, con los avisos inline.
  - **Tests de funciones con el emulador de Firestore** (`npm run test:functions` = `firebase emulators:exec … "npm --prefix functions test"`) y un servicio de push falso. Fuera del emulador solo corren los tests puros. `firebase-functions-test` no admite `firebase-admin` 14: las funciones se prueban llamando a su lógica, y las callables, con `.run()`.
- **Consecuencias:**
  - Los recordatorios de documentos médicos que caducan llegan con la Fase 10.
  - Un recordatorio puede llegar hasta 15 minutos antes de la hora exacta (la ventana termina en la hora objetivo).

## ADR-0062 · Push en la app: permiso, acciones rápidas y deep links

- **Decisión:**
  - **Permiso con explicación previa** (§12): tarjeta «Activa las notificaciones» en el panel de cada rol, con «Activar» y «Ahora no» (pospuesto durante la sesión), y su estado en el Perfil, con un enlace a los ajustes del sistema si se denegó. En Android se crean antes los canales `default` y `urgente` (MAX, sonido propio y vibración), como exige Android 13.
  - **Sin push en Expo Go:** Expo Go no admite el push remoto en Android desde el SDK 53, y la app lo desactiva en Expo Go en las dos plataformas (`isRunningInExpoGo`): el Perfil lo explica y la bandeja sigue funcionando. HP-07 se prueba en un _development build_ (`expo-dev-client`). El token se pide con el ID del proyecto EAS (`EXPO_PUBLIC_EAS_PROJECT_ID`).
  - **En primer plano** no se muestra el banner del sistema: el aviso inline y la bandeja ya lo cuentan. La notificación queda en el centro de notificaciones, suena solo si es de prioridad alta y el contador del icono es el de no leídas.
  - **Acciones rápidas «Confirmar» / «No puedo»** (categoría `convocatoria`):
    - con la app abierta, la respuesta se escribe con las credenciales del usuario (`convocatorias.service`, la misma transacción que la pantalla). Si la notificación es de otro club, con la callable;
    - Android con la app en segundo plano o cerrada: la acción no abre la app. La recoge una tarea de `expo-task-manager` (`registerTaskAsync`) y escribe con la callable `responderConvocatoria`, que aplica las condiciones de las reglas (jugador o familia activa, convocatoria publicada y abierta, jugador convocado);
    - iOS: los botones abren la app (`opensAppToForeground`), porque iOS no garantiza la ejecución en segundo plano, y la respuesta se escribe con las credenciales del usuario;
    - «No puedo» se guarda sin motivo y no crea incidencia de salud; el motivo se añade después desde la app. Desde BL-21, «No puedo (motivo)» deja escribirlo en la notificación (ADR-0086);
    - el resultado se confirma con una notificación local. Si falla, se avisa y se abre el evento (con la app abierta) o la notificación de error lleva a él.
  - **Deep links** `futbolgestor://n/{club}/{tipo}/{uid}`: la notificación, la bandeja y un enlace externo pasan por el mismo camino. El linking de React Navigation los intercepta y los deja en `PushContext` como destino pendiente; `useDestinoNotificaciones` (en el panel) cambia al club y al rol que pueden ver la entidad, y navega con la pantalla principal de la pestaña debajo.
  - **Bandeja:** campana con el contador en la cabecera, lista de las 100 últimas, «Marcar todas como leídas» (batch) y, al abrir una, se marca leída y se sigue su deep link.
  - **«Recordar a pendientes»** (ADR-0044): ahora envía un push con la callable `recordarConvocatoria` (staff del equipo o coordinador), como mucho uno por jugador y hora. «Compartir recordatorio» mantiene la hoja nativa para quien no tiene la app.
- **Consecuencias:**
  - HP-07 y la acción con la app cerrada solo se pueden comprobar en un dispositivo real con un _development build_ (QA manual).
  - Al cerrar sesión se borra el dispositivo, así que ese móvil deja de recibir avisos de la cuenta.

## ADR-0063 · Documentos médicos: acceso, ficheros, visor y caducidad

- **Contexto:** §8.10 pide subir (cámara, galería o PDF), listar, ver y descargar documentos por jugador, con avisos de caducidad, URLs generadas bajo demanda, borrado lógico en Firestore y real en Storage, y auditoría de cada acceso. No dice cómo se abre el fichero, qué pasa si una subida se corta a medias ni cuándo se avisa exactamente.
- **Decisión:**
  - **Entrenador según el equipo actual del jugador** (`persona.equipo_uid`), en Firestore y en Storage: si el jugador cambia de equipo, sus documentos pasan al nuevo entrenador. `equipo_uid` del documento queda como dato informativo del momento de la subida (ADR-0017 sigue vigente para el resto de la matriz).
  - **Fichero inmutable:** en Storage `create` también cubre sobrescribir, así que se exige `resource == null`; un documento subido no se reemplaza, se sube otro. Solo cambian los metadatos (coordinador).
  - **Subida idempotente:** el formulario fija el ID del documento al elegir el fichero. Primero se sube el fichero a `clubs/{c}/medico/{jugador}/{id}` y después se crean los metadatos con ese ID. Si se reintenta, se comprueba antes si el fichero ya está (`getMetadata`) y no se vuelve a subir. Un fallo entre los dos pasos deja, como mucho, un fichero sin metadatos que nadie lista.
  - **Fotos:** se reducen a 2048 px de ancho como máximo y se guardan en JPEG (calidad 0,8), sin recorte; los PDF se eligen con el selector de `expo-file-system` (`File.pickFileAsync`). Límite de 10 MB (reglas de Storage y de Firestore).
  - **Visor del sistema:** «Ver» genera la URL (`getDownloadURL`), descarga el fichero a una carpeta temporal de la caché y lo abre con `File.preview` (Quick Look en iOS, `ACTION_VIEW` en Android). Si no hay ninguna app que lo abra, se ofrece la hoja de compartir. «Descargar» lo descarga igual y abre la hoja de compartir (guardar en Archivos, Drive…). Ni la URL ni el fichero se guardan: la carpeta temporal se vacía antes de cada apertura y al salir de la pantalla.
  - **Auditoría antes de abrir:** cada «Ver» (`acceso_documento`) y «Descargar» (`descarga_documento`, acción nueva) escribe su registro a nombre de quien accede, con el resumen «Jugador · Documento». Se escribe a la vez que se pide la URL y, si falla, el documento no se abre.
  - **Borrado (coordinador):** primero el borrado lógico en Firestore y después el borrado real en Storage (un fichero que ya no existe no es un error). Si falla el segundo paso queda un fichero sin metadatos visibles, nunca metadatos sin fichero.
  - **Caducidad:** «caduca pronto» = 30 días naturales o menos (`thresholds.documentos.diasAvisoCaducidad`); el día de la caducidad todavía vale. Las listas ponen primero los caducados y los que caducan pronto.
  - **Aviso de caducidad:** función programada diaria (`caducidadDocumentos`, 09:00 `Europe/Madrid`) que busca con una consulta _collection group_ los documentos que caducan en los próximos 30 días. Avisa a la familia del jugador y a los coordinadores (§8.10), con la preferencia `recordatorios`. El ID determinista (`documento_caduca_{documento}_{fecha}`) evita repetir el aviso; si se cambia la caducidad, se avisa de nuevo. Un documento subido ya dentro del plazo se avisa a la mañana siguiente.
  - **Navegación:** «Mis documentos» (jugador), «Documentos» del tutelado (familiar, con selector), «Documentos del equipo» (entrenador, equipo activo) y «Documentos médicos» (coordinador, por equipo y con el filtro «Requieren atención»). El ayudante no tiene la sección (ADR-0017). La notificación abre los documentos del jugador.
- **Consecuencias:**
  - Abrir un documento necesita conexión, aunque los metadatos se vean sin ella.
  - Si el visor del sistema no existe en el dispositivo (Android sin lector de PDF), el documento solo se puede compartir.
  - Los ficheros huérfanos (subida o borrado a medias) no son visibles ni accesibles para quien no tenga ya acceso al jugador; su limpieza queda para la Fase 12.

## ADR-0064 · Caché offline: la de Firestore en memoria y `CacheService` en AsyncStorage

- **Contexto:** §13 pide comprobar qué ofrece la caché del SDK JS de Firestore en React Native. En `@firebase/firestore` 4.20 (Firebase 13), el build de React Native solo admite la caché persistente con IndexedDB y LocalStorage, que Hermes no tiene: avisa de que «Offline persistence has been disabled» y usa la caché en memoria. Esa caché sirve mientras la app está abierta, pero se pierde al cerrarla, y sin conexión entrega «vacío» o «no existe» para lo que no tiene en memoria.
- **Decisión:**
  - Firestore sigue con su caché en memoria (por defecto). Para lo que §13 pide ver sin conexión tras reiniciar la app hay un **`CacheService`** propio (AsyncStorage, JSON que conserva las fechas, TTL de 7 días en `thresholds.offline.cacheHoras`).
  - **Qué se guarda:** la sesión (perfil, miembro, solicitud, club y temporada, para abrir la app sin conexión con sesión previa, §8.1), la plantilla (personas y equipos de la temporada), las convocatorias (las propias, cada convocatoria y la respuesta del jugador), el calendario (los rangos que tocan los ±30 días de hoy y cada evento) y las estadísticas propias (jugador y familia; las de otros no se guardan en el móvil del staff).
  - **Primero la caché, luego el servidor** (`suscribirConCache`): se entrega lo guardado mientras llega el primer dato del servidor, y solo se guarda lo que confirma el servidor (`metadata.fromCache === false`). Hasta esa confirmación, un dato sacado de la caché en memoria no sustituye a lo guardado, porque sin conexión puede venir vacío. Si no hay nada guardado, se entrega tal cual. Las suscripciones pasan `meta.fromCache` a quien las usa (`subscribeEntity`, `subscribeEntities`, `unirSuscripciones`). Las cargas puntuales (estadísticas) usan `cargarConCache`: sin conexión, lo guardado; con conexión, cargan y guardan.
  - **Banner** «Modo offline · Datos actualizados el {fecha}»: la fecha es la del último dato guardado desde el servidor.
  - **Privacidad:** la caché se borra al cerrar sesión. El cierre de sesión sin conexión ya no se queda esperando a borrar el dispositivo del push: espera como mucho 4 segundos.
- **Consecuencias:**
  - Sin conexión, lo que no está en la lista (p. ej. el resumen de bienestar del staff o el panel de una convocatoria) se ve solo si se cargó antes en la misma sesión.
  - Los datos guardados no van cifrados (AsyncStorage). Valorado en la Fase 12 (ADR-0066): sin copia de seguridad de Android y con el cifrado del sistema; el cifrado propio queda en el backlog (BL-22). Desde BL-22 la caché va cifrada (ADR-0075).

## ADR-0065 · Cola offline: qué se puede hacer sin conexión y cómo se sincroniza

- **Contexto:** §13 pide una cola persistente de operaciones idempotentes (responder a una convocatoria, pasar lista, validar la asistencia, formularios de bienestar y reportes de salud), con UI optimista, reintento con backoff exponencial, last-write-wins según `registrado_en` y aviso si el servidor rechaza. El resto de escrituras no se permite sin conexión. Las cuatro primeras usan transacciones, que el SDK no admite sin conexión; el reporte de salud usaba un ID automático.
- **Decisión:**
  - **Cola por usuario** en AsyncStorage (`OfflineSyncService`, `futbolgestor:cola:{uid}`). Cada operación lleva su tipo, sus datos, la **fecha de la acción** en el dispositivo (`accionEn`), los intentos y el próximo intento. Hay como mucho una operación por objetivo (clave: convocatoria y jugador, evento, formulario o reporte), y la última sustituye a la anterior.
  - **`ConnectivityContext.ejecutar`:** con conexión, la operación se envía al momento con el mismo servicio de siempre. Sin conexión, o si falla la red, se encola y la pantalla muestra «Guardado sin conexión…» y el marcador «Pendiente de sincronización» (respuesta, pase de lista, formulario de bienestar y reportes en «Mi salud»). Si después se envía con conexión una operación sobre el mismo objetivo, la que quedaba en la cola se retira.
    - Si falla la red, la operación entra en la cola como un primer fallo: el primer reintento es a los 5 s, con el mismo backoff. Antes salía otra vez al momento contra una red que acababa de fallar.
    - Los cambios de la cola van en serie, empezando por su lectura al iniciar sesión. Lo que se encola mientras se lee la cola guardada va detrás y no la pisa.
  - **Sincronización:** al recuperar la conexión se envía toda la cola, en el orden en que se hizo. Un fallo de red pospone la operación (5 s, 10 s, 20 s… hasta 5 minutos) y detiene esa pasada. Un rechazo del servidor (permisos, convocatoria cerrada, evento cancelado o con el acta cerrada, datos no válidos) saca la operación de la cola y avisa con su motivo. Un error desconocido se reintenta hasta 8 veces. Al terminar se avisa de lo sincronizado.
  - **Last-write-wins:** los servicios reciben `accionEn` desde la cola y comparan con lo que hay en el servidor: `respondido_en` (respuesta), `registrado_en` de cada fila (asistencia, y el resumen del evento refleja lo que queda) y `actualizado_en` (bienestar). Si el servidor tiene algo posterior a la acción, gana el servidor. Las reglas siguen exigiendo `request.time` en esos campos, así que se comparan la hora del dispositivo al actuar y la del servidor al guardar.
  - **Idempotencia:** respuesta, asistencia y bienestar ya tenían IDs deterministas. El reporte de salud recibe su ID al enviarlo (`nuevoIdSalud`): si un reenvío encuentra el documento ya creado (las reglas deniegan reescribirlo al jugador y le dejan leerlo), se da por enviado.
  - **Fuera de plazo:** responder a una convocatoria comprueba también en el servicio que admite respuestas (mensaje «Las respuestas están cerradas.»), lo mismo que las reglas.
  - **Lo demás necesita conexión:** `useSubmit` no intenta la acción sin conexión y lo explica («Sin conexión: esta acción necesita internet…»). Solo las operaciones de la cola pasan `sinConexion`. Así se cubre lo que §13 prohíbe (estructura, publicar convocatorias, partido en vivo, acta) y el resto de escrituras, que sin conexión se quedarían esperando.
  - La acción rápida «Confirmar» / «No puedo» de una notificación, con la app abierta, también pasa por la cola.
- **Consecuencias:**
  - El conflicto depende de los relojes: si el del dispositivo va muy adelantado, una acción hecha sin conexión podría ganar a otra posterior del servidor.
  - Si el usuario cierra sesión con operaciones pendientes, se quedan guardadas en su cola hasta que vuelva a entrar con la misma cuenta.

## ADR-0066 · Bloqueo con biometría y datos guardados en el dispositivo

- **Contexto:** §14 pide biometría opcional que bloquee la app al volver de segundo plano tras más de 5 minutos. La Fase 11 dejó pendiente valorar el cifrado de la caché y la cola offline (ADR-0064).
- **Decisión:**
  - **`expo-local-authentication`**: huella, cara o iris, con el código del dispositivo como alternativa del propio sistema. La preferencia es **de cada dispositivo y usuario** (`ajustes.service`, AsyncStorage `futbolgestor:ajustes:biometria:{uid}`), no de la cuenta: depende del sensor de cada móvil y no se guarda en Firestore. Los ajustes del dispositivo no se borran al cerrar sesión.
  - **Cuándo se bloquea** (`domain/seguridad/bloqueo`, `thresholds.seguridad.bloqueoMinutos`): al volver de segundo plano tras más de 5 minutos, y al arrancar con la sesión ya iniciada si la última salida a segundo plano guardada tiene más de 5 minutos o no consta. Entrar con la contraseña no bloquea. Volver desde `inactive` (el propio aviso de la biometría o el centro de control) no cuenta.
  - **Pantalla de bloqueo** (`BloqueoContext` + `BloqueoPantalla`): tapa la app sin desmontarla (navegación, borradores y cola siguen ahí) y la oculta al lector de pantalla. Pide la biometría al aparecer. Si falla, explica el motivo; cancelar no muestra error. «Cerrar sesión» está siempre disponible: si se quitan las huellas del dispositivo, se vuelve a entrar con la contraseña.
  - **Activarla** pide identificarse antes (así se sabe que se podrá desbloquear). Sin sensor o sin huella o cara registradas, el Perfil lo explica y la app no se bloquea.
  - **Cifrado de la caché y la cola: valorado y descartado por ahora.**
    - Con `minSdkVersion` 29, Android 10+ cifra siempre el almacenamiento (FBE) y iOS cifra el sandbox (Data Protection). AsyncStorage está en el área privada de la app.
    - Se desactiva la copia de seguridad de Android (`android.allowBackup: false`) para que la caché y la cola no salgan del dispositivo.
    - La caché se borra al cerrar sesión, y la cola solo guarda lo pendiente hasta que se sincroniza (puede incluir un formulario de bienestar con la fase del ciclo).
    - Cifrar en JavaScript añadiría dos dependencias (cifrado y almacén de claves) y coste en cada lectura sin cambiar el riesgo principal: quien tiene el móvil desbloqueado tiene la app, y para eso está la biometría. Queda en el backlog (BL-22). Hecho después con AES-GCM nativo y la llave en el almacén seguro (ADR-0075).
- **Consecuencias:**
  - En otro dispositivo hay que volver a activarla.
  - En un dispositivo con root, la caché y la cola se pueden leer. Lo cubre BL-22 si un club lo exige. Resuelto con ADR-0075: van cifradas.

## ADR-0067 · Introducción de primer uso por rol

- **Contexto:** §10 pide un onboarding breve de primer uso por rol: tres pantallas que se pueden saltar.
- **Decisión:**
  - **Tres pantallas por rol** con lo esencial de cada uno (coordinador: estructura, accesos y panel; entrenador: calendario, convocatorias y partido; ayudante: equipo, pase de lista y partido; jugador: confirmar, bienestar y progreso; familiar: sus jugadores, responder por ellos y privacidad de la salud). «Saltar» siempre visible, «Atrás», «Siguiente» y «Empezar», con un indicador «Paso n de 3» accesible.
  - **Cuándo:** la primera vez que el usuario entra con cada rol en este dispositivo (`IntroduccionContext`, ajuste `introduccion:{uid}:{rol}`). Se enseña en lugar del panel (`SignedInPanel`) y sobre el fondo de marca. Mientras se comprueba el ajuste, solo el fondo de marca (sin parpadeo del panel). Desde el Perfil, «Ver la introducción» la vuelve a enseñar.
  - Las notificaciones y deep links pendientes se abren cuando ya está el panel: durante la introducción esperan en `PushContext`.
- **Consecuencias:** se guarda en el dispositivo y no en la cuenta: en un móvil nuevo se vuelve a ver, y se puede saltar.

## ADR-0068 · Exportar mis datos (RGPD)

- **Contexto:** §14 pide «Exportar mis datos» (JSON compartible desde el Perfil): los derechos de acceso y portabilidad. Los datos están repartidos por subcolecciones del club y las reglas solo dejan leer a cada usuario lo suyo y lo de sus tutelados.
- **Decisión:**
  - **Se exporta con las credenciales del usuario** (`exportacion.service`), sin función de servidor: solo sale lo que las reglas ya le dejan ver.
    - Cuenta: perfil, dispositivos (sin el token del push) y bandeja.
    - En cada club: la pertenencia, la ficha propia y sus datos privados.
    - Si es jugador, y por cada tutelado si es familiar: bienestar (con la fase del ciclo), salud con su seguimiento, sanciones, documentos médicos (los datos, no los ficheros, que se descargan desde la app) y convocatorias con su respuesta, la asistencia y las estadísticas de ese evento.
  - **Consultas por jugador**, sin _collection group_. Los tests de reglas `exportacion-fase12.test.ts` fijan que el jugador y su familia pueden hacerlas y los demás no. Las convocatorias usan la consulta (y el índice) de «mis convocatorias», desde 1970.
  - **Sin fallar entera:** cada apartado se lee por separado. Lo que no se puede leer (permiso o red) queda en `no_disponible`, y el aviso final dice cuántos apartados faltan.
  - **Formato** (`domain/rgpd/exportacion`): JSON legible con `formato: futbolgestor.mis-datos.v1`, la fecha de generación, fechas ISO 8601 y campos con los nombres de Firestore. Se escribe en la carpeta temporal (la que se vacía al salir) y se abre la hoja de compartir: `futbolgestor-mis-datos-AAAA-MM-DD.json`.
  - Necesita conexión, como cualquier acción que no sea de la cola (ADR-0065).
- **Consecuencias:**
  - La asistencia y las estadísticas salen de los eventos a los que el jugador fue convocado. Los entrenamientos sin convocatoria y las incidencias de los partidos no se exportan: son registros del equipo, y el club, como responsable del tratamiento, los facilita si se le piden. Desde BL-23 se exportan la asistencia de los eventos sin convocatoria y las incidencias en las que aparece el jugador (ADR-0074).
  - El staff exporta su cuenta y su ficha, no los datos de sus jugadores.

## ADR-0069 · Limpieza de ficheros huérfanos de documentos médicos

- **Contexto:** subir un documento escribe primero el fichero en Storage y después los metadatos en Firestore. Borrarlo hace primero el borrado lógico y después borra el fichero (ADR-0063). Si la app se cierra o pierde la red entre los dos pasos, queda un fichero que nadie ve pero que ocupa espacio y contiene datos de salud.
- **Decisión:**
  - Función programada **`limpiezaHuerfanos`** (domingos a las 03:30, `Europe/Madrid`). Club a club, lista los ficheros de `clubs/{club}/medico/` y lee sus metadatos con `getAll`. Borra los que tienen más de 24 horas y cuyos metadatos no existen o tienen borrado lógico.
  - La decisión es pura (`functions/src/lib/huerfanos.ts`). Las 24 horas de margen protegen una subida en curso.
  - `npm run test:functions` arranca también el emulador de Storage para probarla con ficheros reales.
- **Consecuencias:** un fichero huérfano dura como mucho una semana y un día. Los avatares y el escudo tienen una ruta fija y se sobrescriben, así que no se acumulan.

## ADR-0070 · Accesibilidad y modo oscuro: auditorías automáticas

- **Contexto:** §10 pide contraste AA (≥ 4,5:1), áreas táctiles de 44 px (60 en el campo), etiquetas en los iconos y tamaño de fuente del sistema. §18 pide una auditoría de contraste y tamaños y el modo oscuro completo.
- **Decisión:**
  - **Contraste** (`ui/tokens.test.ts`): cada pareja de colores que usan los componentes, en los dos temas. Texto ≥ 4,5:1, y controles e iconos de estado ≥ 3:1. La auditoría obligó a:
    - oscurecer el rojo y el ámbar del tema claro (`#B91C1C`, `#9A4A0C`);
    - oscurecer el fondo de error y aclarar las pestañas inactivas del oscuro;
    - añadir `control` (bordes de campos, chips, interruptores y selectores; los separadores siguen con `border`), `overlay` (velo de los modales) y `onError` / `onSuccess` (texto sobre rojo y verde sólidos: en oscuro, texto oscuro);
    - añadir una variante de botón `onBrand` para el fondo de marca.
  - **Áreas táctiles y nombres accesibles** (`test/utils/accesibilidad.ts`): al final de **cada test** de la app se audita lo que quede montado. Cada elemento pulsable debe tener alto ≥ 44 (contando el `hitSlop`), rol y etiqueta o texto, y cada campo, una etiqueta. Un fallo hace fallar el test. Así quedan cubiertas todas las pantallas y estados que recorren los tests. No encontró infracciones fuera del test del propio mock.
  - **Modo oscuro completo:** un test prohíbe colores fijos (hex, `rgba`, `white`/`black`) en vistas y componentes: todo sale del tema. Los colores del campo pasan a `pitchColors`. El calendario se vuelve a montar al cambiar el tema. La barra de estado sigue al fondo: clara sobre la cabecera de marca y, en las pantallas de acceso, la que contrasta con el tema. La bandeja usa la cabecera de marca.
  - El texto sigue el tamaño de fuente del sistema (`allowFontScaling` en `AppText` y sin topes).
- **Consecuencias:** un componente nuevo con un área táctil pequeña o sin etiqueta rompe su test. Los colores de las equipaciones y del informe PDF son datos o un documento impreso, y viven en `domain/`.

## ADR-0071 · Rendimiento de la pantalla principal (RNF-001)

- **Contexto:** RNF-001 pide la pantalla principal en ≤ 2 s en 4G, con listas virtualizadas, memoización, imágenes comprimidas y paneles con carga diferida.
- **Decisión:**
  - **Arranque sin esperar a la red:** desde la Fase 11, la sesión, el club, la plantilla, las convocatorias y el calendario se pintan primero desde la caché del dispositivo (ADR-0064) y luego se actualizan.
  - **Paneles con carga diferida:** las pestañas se montan al visitarlas por primera vez (React Navigation) y cada pantalla de Gestión al abrirla. Al arrancar solo se monta Inicio.
  - **Menos que cargar:** la app importaba el índice de `@expo-google-fonts/inter` (18 pesos) y el de `@expo/vector-icons` (19 familias de iconos). Ahora importa solo los 4 pesos de Inter que usa el tema y la familia Ionicons. Los recursos del bundle de Android bajan de 10 MB a 1,8 MB, y los módulos, de 1.886 a 1.819.
  - **Listas virtualizadas** (`VirtualList`, sobre `FlatList`): personas del club, bandeja e historial de eventos, las que crecen con el club. Las demás están acotadas (una plantilla, ≤ 30 convocados, los documentos de un jugador).
  - **Imágenes comprimidas:** avatar ≤ 512 px y fotos de documentos ≤ 2048 px en JPEG 0,8 (Fases 2 y 10).
  - **Memoización:** los ViewModels derivan con `useMemo` y los contextos memoizan su valor.
- **Consecuencias:**
  - La medida en 4G se hace en el dispositivo (RN-01 en `QA_MANUAL.md`).
  - El historial sigue cargando el rango entero de temporadas, aunque ya solo pinta lo visible (BL-10; desde ADR-0081, por tramos).

## ADR-0072 · Configuración de build y despliegue

- **Contexto:** quedaban pendientes `minSdkVersion` 29 (ADR-0011), el splash y los iconos, el `eas.json` final, EAS Update y la documentación del build `preview`.
- **Decisión:**
  - **Android 10+** con `expo-build-properties` (`minSdkVersion: 29`). Se ha comprobado con `expo prebuild`. iOS sigue en el mínimo del SDK (16.4, ADR-0011).
  - **Splash e icono** provisionales de marca (balón blanco sobre azul marino `#0B2A4A`, también en el icono adaptativo y monocromo de Android) con `expo-splash-screen`.
  - **EAS Update** (`expo-updates`):
    - `runtimeVersion` por versión de la app (`appVersion`), porque un cambio nativo sube la versión;
    - URL de actualizaciones solo con `EXPO_PUBLIC_EAS_PROJECT_ID`;
    - canal por perfil (`development`, `preview`, `production`).
  - **`eas.json`:** cada perfil con su entorno de variables de EAS (`environment`); `preview` en APK de distribución interna; `production` en AAB con `autoIncrement` y envío a la pista interna de Google Play como borrador.
  - **FCM en Android:** el push necesita el `google-services.json` del proyecto de Firebase. Se toma de la variable de tipo fichero de EAS `GOOGLE_SERVICES_JSON` o del fichero en `apps/mobile/`, que no se versiona. Sin él la app funciona, pero Android no obtiene token.
  - **Permiso de Face ID** con textos ES/EN.
- **Consecuencias:** el icono y el splash son provisionales. El club los sustituye en `apps/mobile/assets/` antes de publicar.

## ADR-0073 · Equipo activo del entrenador recordado en el dispositivo (BL-12)

- **Contexto:** el equipo activo del entrenador (§8.9, ADR-0037) duraba lo que la sesión: un entrenador de varios equipos tenía que volver a elegirlo cada vez que abría la app.
- **Decisión:**
  - `EquipoActivoProvider`, con el hook `useEquipoPreferido`, guarda la elección en los ajustes del dispositivo (`ajustes.service`, clave `equipo-activo:{uid}:{clubId}`) y la lee al arrancar. Es por usuario y club: los equipos son de cada club y en un móvil compartido cada entrenador tiene la suya.
  - Si el equipo guardado ya no es uno de sus equipos (otra temporada, ya que los equipos copiados cambian de ID, o ya no está en su staff), se usa el primero, como antes. El ajuste no se borra: se sustituye en la siguiente elección.
  - Mientras se lee el ajuste, el equipo activo es el primero. La lectura es local y termina antes de que se abran las pantallas de Gestión que lo usan. Una elección hecha antes de que llegue la lectura no se pisa.
  - Solo con el rol de entrenador activo. Con otro rol no se lee ni se escribe nada.
- **Consecuencias:** se guarda en el dispositivo, no en la cuenta: en un móvil nuevo vuelve a ser el primer equipo. Como los demás ajustes, no se borra al cerrar sesión.

## ADR-0074 · Exportar mis datos: eventos sin convocatoria e incidencias de partido (BL-23)

- **Contexto:** ADR-0068 dejaba fuera la asistencia de los entrenamientos y partidos sin convocatoria (el pase de lista con la plantilla, ADR-0043) y las incidencias de los partidos (goles, tarjetas, cambios). Son datos del jugador aunque vivan en documentos del equipo.
- **Decisión:**
  - **Eventos sin convocatoria** (`eventos[]` de cada jugador):
    - se leen los equipos de cualquier temporada en los que figura (`jugadores_uids`), y de cada uno sus entrenamientos y partidos (las reglas ya lo permiten con `wasInTeam`, ADR-0036);
    - solo los que no están en sus convocatorias y en los que puede tener registro: el `asistencia_resumen` lo incluye o, sin resumen, se pasó lista;
    - sale su asistencia (si no la hay, el evento no sale), las estadísticas si es un partido y un resumen del evento (fecha, lugar, estado, rival, marcador…). Nunca el pase de lista ni la alineación, que tienen los datos de los compañeros.
  - **Incidencias de partido** (`incidencias[]` en cada convocatoria de partido y en cada partido de `eventos`):
    - solo de los partidos en los que estuvo presente;
    - las que lo señalan en `jugador_uid`, `entra_uid`, `sale_uid` o `asistencia_uid`, sin repetir y en el orden del partido. Una sustitución dice también quién entra o sale con él.
  - **Reglas:** el jugador y su familia leen además las incidencias en las que aparece el jugador, también de temporadas anteriores o de partidos en los que jugó como externo. La matriz §7.2 ya les da lectura de las de su equipo. Las consultas filtran por cada uno de los cuatro campos: una por campo y partido, sin _collection group_. Las personas por las que lee se calculan una vez en la regla: cuatro `isPlayerOrFamily` superan el límite de 1.000 expresiones al evaluar las consultas. Tests: `tests/rules/exportacion-bl23.test.ts`.
  - Lo que no se puede leer queda en `no_disponible` como apartado (`eventos`, `incidencias_partido`), una sola vez.
  - El formato sigue siendo `futbolgestor.mis-datos.v1`: los campos nuevos se añaden y no cambia ninguno.
- **Consecuencias:** una exportación lee todos los eventos de los equipos del jugador en todas las temporadas, más cuatro consultas por partido jugado. Es una acción rara y puntual: no se pagina.

## ADR-0075 · Caché offline y cola cifradas en el dispositivo (BL-22)

- **Contexto:** ADR-0066 dejó la caché (ADR-0064) y la cola (ADR-0065) sin cifrado propio. AsyncStorage guarda texto en claro en el área privada de la app, que el sistema cifra con el dispositivo. Con root, o con una copia del área privada, se podían leer la plantilla, las convocatorias, las estadísticas propias y lo pendiente de la cola: un formulario de bienestar puede llevar la fase del ciclo, y un reporte, la zona de la lesión. Según la documentación de Android, desde Android 12 y en algunos fabricantes, `allowBackup: false` no impide la transferencia directa entre dispositivos. §5 ya preveía `expo-secure-store` para los secretos locales.
- **Decisión:**
  - **Cifrado AES-256-GCM** con `expo-crypto` (nativo) en `almacen-seguro.service`:
    - todo lo que hay bajo `futbolgestor:cache:` y `futbolgestor:cola:` se cifra, cada vez con un nonce nuevo, y se guarda como `fgc1:` seguido del base64 de nonce, texto cifrado y etiqueta;
    - la clave de AsyncStorage va como datos asociados: un valor copiado a otra clave (por ejemplo, a la cola de otro usuario) no se descifra;
    - el texto se cifra en UTF-8 con `domain/offline/cifrado`, que no depende de que Hermes tenga `TextEncoder` y `TextDecoder`.
  - **Una llave por dispositivo** (`expo-secure-store`, entrada `futbolgestor.clave-datos`):
    - es de 256 bits, se crea la primera vez y va al Keystore de Android o al llavero de iOS con `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`;
    - se puede usar con el móvil bloqueado (para sincronizar en segundo plano) y no pasa a otro dispositivo: el plugin la excluye de la copia y de la transferencia de Android;
    - se lee una vez por arranque;
    - no hay una por usuario: cada usuario solo llega a su cola a través de la app, y varias llaves en el mismo almacén no protegerían más frente a un móvil con root.
  - **Nunca en claro:**
    - si el almacén seguro falla, no se escribe nada: la caché no se guarda (la app sigue con los datos en vivo) y la cola se queda en memoria durante la sesión;
    - leer en ese caso tampoco borra nada, y la llave se vuelve a pedir la próxima vez;
    - solo se crea una llave nueva si el almacén seguro responde que no hay ninguna.
  - **Lo que no se puede descifrar se borra y cuenta como vacío:** un valor sin la marca (guardado antes de BL-22), uno de otra llave (por ejemplo, transferido desde otro dispositivo) o uno dañado. La app no está publicada, así que solo hay datos en claro que migrar en los dispositivos de desarrollo.
  - **Lo que no se cifra:**
    - los ajustes del dispositivo (`futbolgestor:ajustes:`: biometría, introducciones y equipo activo), que no son datos personales;
    - los nombres de las claves, que llevan IDs y no nombres;
    - la sesión de Firebase Auth, que es la persistencia del SDK en AsyncStorage (ADR-0020). Desde BL-26 también va cifrada (ADR-0089).
- **Consecuencias:**
  - Son dos módulos nativos nuevos: hace falta un _development build_ nuevo, porque no llegan por EAS Update a un build anterior. En Expo Go funcionan.
  - Cada lectura y escritura de la caché hace una llamada nativa de cifrado. RN-01 mide en el dispositivo el arranque desde la caché.
  - Si se pierde la llave (por ejemplo, porque se vacía el almacén seguro), se pierden la caché y lo pendiente de la cola. En iOS la llave sobrevive a la desinstalación (llavero) y AsyncStorage no: al reinstalar, se sigue usando la misma.
  - Quien tiene el móvil desbloqueado con la app abierta sigue viendo los datos: para eso está la biometría (ADR-0066). Con root se puede usar el Keystore desde el propio dispositivo; lo que evita el cifrado es que baste con copiar los ficheros.

## ADR-0076 · Convocatoria propuesta sin lesionados ni sancionados (BL-13)

- **Contexto:** una convocatoria nueva marcaba a toda la plantilla (ADR-0040). El entrenador tenía que desmarcar a mano a los lesionados y sancionados, y si se le pasaba alguno, el aviso de conflictos al publicar se lo recordaba.
- **Decisión:**
  - Una convocatoria **nueva** propone la plantilla sin los jugadores con una lesión activa (tipo lesión sin alta, el mismo criterio que el indicador 🔴) (`propuestaConvocatoria` en `domain/convocatorias`).
  - En un **partido** tampoco propone a los sancionados (partidos de sanción pendientes con el equipo, el criterio del indicador 🟡). En un entrenamiento sí los propone, porque la sanción se cumple en partidos.
  - La pantalla espera a tener las lesiones y sanciones del equipo antes de enseñar la lista. Así no se ve primero a todos marcados y luego a algunos desmarcados, y no se publica una propuesta a medias. Si no se pueden leer, se propone toda la plantilla, como antes.
  - Una nota bajo la lista dice a quién se ha dejado sin marcar («Sin marcar por lesión o sanción: …»). Desaparece cuando el entrenador los vuelve a marcar. «Marcar todos» sigue marcando a toda la plantilla.
  - Al editar una convocatoria ya guardada se respeta su selección.
  - Si el entrenador vuelve a marcar a un lesionado o sancionado, al publicar se le avisa como siempre (ADR-0035).
- **Consecuencias:**
  - Una lesión dada de alta o una sanción cumplida después de crear la convocatoria no cambian la selección, como cualquier otro cambio de la plantilla.
  - Confirmado con el usuario el 2026-12-06: en los entrenamientos se proponen también los sancionados.

## ADR-0077 · Corregir el minuto de una incidencia ya registrada (BL-17)

- **Contexto:** para cambiar el minuto de una incidencia había que deshacerla (solo la última, ADR-0051) y volver a registrarla. Las reglas ya dejaban al staff cambiar `minuto` y `minuto_anadido` con el acta abierta.
- **Decisión:**
  - **Qué y quién:** lo que registra el staff (goles, tarjetas y cambios, de los dos equipos), no anulado. Lo corrige quien registra (entrenador o ayudante con su rol activo), con el partido empezado o terminado y el acta abierta. El inicio y el fin de las partes y las pausas no se corrigen: los marca el reloj. El coordinador sigue en solo lectura, como en ADR-0051.
  - **Cómo:** se toca la incidencia en el timeline y se elige el minuto con el mismo selector del registro. La parte no cambia: el minuto va del primero de la parte a su final (el de `fin_parte` si ya terminó; si no, con el añadido máximo del registro). Se guarda solo la incidencia (`minuto` y `minuto_anadido`). El marcador no cambia.
  - **Sin dejar el partido incoherente** (`corregirMinuto` en `domain/partido/incidencias`):
    - con el nuevo minuto se repite, en el orden del partido, la validación del registro (`incoherentes`): un gol o una asistencia de quien no estaba en el campo, un cambio con alguien que no estaba donde debía, algo de un expulsado o una segunda amarilla antes de la primera;
    - si algo deja de cuadrar, no se guarda y se dice qué incidencia.
    - Como al registrar se puede ajustar el minuto, un partido puede tener ya algo que no cuadra. Por eso solo cuenta lo que estropea el cambio, y una corrección que lo arregla se acepta.
  - **Avisos de gol a quien sigue el partido:** se avisa cuando aparece un gol nuevo. Antes se avisaba cuando cambiaba el último gol en el orden del partido, así que corregir un minuto, o deshacer el último gol, daba un aviso falso.
  - Tests de reglas: el staff cambia el minuto y el añadido con el acta abierta. No pueden cambiar la parte ni otro campo, ni lo puede hacer el staff de otro equipo ni el jugador; con el acta cerrada, nadie cambia el minuto.
- **Consecuencias:**
  - El push del gol, que se envía al crearlo, no se repite con el minuto corregido.
  - Las estadísticas (minutos jugados) salen de los minutos corregidos al cerrar el acta.

## ADR-0078 · Elegir la temporada en las estadísticas (BL-19)

- **Contexto:** las estadísticas eran siempre las de la temporada activa (ADR-0057). Al activar la siguiente, la anterior desaparecía de las tres pantallas, aunque el historial de eventos sí deja consultarla (ADR-0036). Las reglas daban al staff de un equipo de otra temporada sus eventos (`wasInTeam`), pero no sus estadísticas de partido, su bienestar ni su salud: esas lecturas usan `miembros`, que solo tiene la temporada activa.
- **Decisión:**
  - **Qué temporadas:** la activa y las 2 anteriores, las mismas del historial (`temporadasHistorial`). Chips «Temporada» encima del periodo, si hay más de una. Por defecto, la activa.
  - **Dónde se elige:**
    - «Mis estadísticas» (jugador y familia), «Estadísticas del equipo» (entrenador y ayudante) y «Estadísticas del club» (coordinador);
    - un equipo abierto desde la tabla del club, o un jugador abierto desde el ranking, ya es de una temporada: llega con `temporadaUid` y no se elige.
  - **Qué equipo en otra temporada:** aquel en el que la persona figuraba con su rol (`equiposDePersona`); para la familia, el de su tutelado. Si fueron varios, chips «Equipo» (el primero por defecto). Sin ninguno: «No hay un equipo de la temporada 2024/25 para mostrar estadísticas.», con los chips para volver.
  - **Fecha de referencia:** la de ADR-0057 con la temporada elegida. Una temporada pasada se calcula a su último día, con el aviso «La temporada ha terminado: datos hasta el …».
    - Las lesiones cuentan si estaban abiertas ese día (`lesionActivaEn`: empezadas antes y sin el alta, o con el alta posterior). Así, la tabla del club de una temporada pasada enseña las que había al terminar, no las de hoy.
    - El bienestar posterior a esa fecha no entra en el estado de forma ni en el RPE.
  - **La temporada se ve en lo que se comparte:** bajo el título de la vista («Temporada 2024/25») y en el subtítulo del PDF («Temporada 2024/25 · Último mes · …»).
  - **Reglas:** el entrenador o el ayudante de un equipo de otra temporada leen las `estadisticas_jugador` de sus partidos (`wasStaffOf`). Cuentan si figuran en `entrenadores_uids` o `ayudantes_uids` con ese mismo rol en el club. Son datos de juego que registró ese mismo staff.
  - **Bienestar y salud de otra temporada:** el staff no los lee. Son datos de salud (art. 9 RGPD) y se ven solo mientras se lleva al jugador. En su lugar, la tarjeta «Bienestar y salud» lo explica, y ni se piden ni van al PDF. Sí los ven el coordinador, el jugador y su familia.
  - Tests de reglas (`tests/rules/estadisticas-bl19.test.ts`):
    - positivos: el entrenador y el ayudante de entonces;
    - negativos: otro entrenador, quien figura con un rol que no tiene, el jugador para las de otros, un bloqueado y otro club;
    - el bienestar y la salud del equipo de entonces siguen cerrados al staff de entonces.
- **Consecuencias:**
  - Cada temporada se carga al elegirla, también al volver a una ya vista. El periodo sigue recalculando sin volver a leer.
  - Las temporadas más antiguas que las 2 anteriores no se ofrecen, como en el historial.

## ADR-0079 · Anular una incidencia con el acta cerrada (BL-16)

- **Contexto:** con el acta cerrada, el partido y sus subcolecciones son inmutables, salvo para el coordinador, que solo puede marcar `anulada` (§7.3). La app no lo ofrecía y, si se hacía, el marcador, las `estadisticas_jugador` y las sanciones se quedaban como al cerrar (ADR-0052). Desde BL-13 las sanciones deciden a quién se propone convocar, y desde BL-19 las estadísticas se consultan por temporada: una tarjeta o un goleador mal anotados se arrastraban.
- **Decisión:**
  - **Quién y dónde:** el coordinador con su rol activo, en el resumen del partido con el acta cerrada, mientras la temporada del partido siga abierta (una temporada cerrada no se toca, ADR-0027). Toca un gol, una tarjeta o un cambio (lo mismo que se corrige, `esCorregible`) y confirma. No se puede deshacer: las reglas dejan marcar `anulada`, no quitarla.
  - **Sin dejar el partido incoherente** (`comprobarAnulacion`): si otra incidencia depende de ella (el gol de quien entró en ese cambio, la segunda amarilla de la primera), primero hay que anular esa, y se dice cuál.
  - **Qué se recalcula, en un único batch** (`partido.service.anularConActaCerrada`):
    - la incidencia (`anulada`);
    - el marcador del partido, si cambia;
    - las filas de `estadisticas_jugador` que cambian, solo con esos campos (`estadisticasPartido` sobre las incidencias que quedan, con los mismos convocados);
    - las sanciones de los jugadores afectados: a los que les cambian las tarjetas o que dejan de constar como que jugaron (un cambio anulado);
    - la auditoría `correccion_acta` (rival, minuto y marcador antes y después), que se ve en la Auditoría.
  - **Sanciones** (`domain/partido/correccionActa`):
    - Dependen de todas las actas del equipo en la temporada, en el orden en que se cerraron: el ciclo de amarillas y los descuentos de los partidos que no jugó. Se reproducen (`reproducirSanciones`, con las reglas de ADR-0052) con el acta como estaba y como queda, y la diferencia se aplica a lo guardado. Así se respeta lo que el coordinador haya ajustado a mano.
    - Si jugó otro partido se sabe por su fila: titular o con minutos. Un suplente sin minutos pudo entrar en el añadido: entonces se miran los cambios de ese partido.
    - Una sanción que ya no corresponde se anula (borrado lógico), aunque se haya cumplido: lo que no jugó no se puede devolver.
    - Una que ahora corresponde se crea ya descontada con los partidos que no jugó después; si estaría cumplida, no se crea. Si una corrección anterior la anuló, se restaura.
    - Las que no salen de un acta (a mano) solo cambian por el descuento del partido corregido: si ya no consta que jugó, se crearon antes del cierre y siguen vigentes, un partido menos.
  - **Reglas**, solo para el coordinador, con el acta cerrada y la temporada abierta:
    - la incidencia: solo `anulada`, y solo a `true`;
    - el partido: solo el marcador, y no sube;
    - `estadisticas_jugador`: sin cambiar el equipo, el jugador, `convocado` ni `titular`; los minutos cambian, pero los goles, los goles en propia, las asistencias y las tarjetas no suben;
    - las sanciones ya se podían crear, actualizar, anular y restaurar.
  - Tests de reglas (`tests/rules/partido-bl16.test.ts`): el batch completo y la restauración de una sanción; negativos del marcador que sube o de otro campo, del staff y de otro club, de la temporada cerrada, de recuperar una incidencia anulada, de las estadísticas que suben o cambian `convocado` o `titular`, y del acta abierta.
- **Consecuencias:**
  - Las lecturas van antes del batch, como al cerrar el acta (ADR-0052): dos correcciones a la vez del mismo equipo podrían pisarse. Es una acción rara y solo del coordinador.
  - No se avisa a nadie: `acta_cerrada` no cambia, así que no salta el push de «Acta cerrada».
  - El resumen enseña solo las incidencias vigentes, como al deshacer; la corrección queda en la auditoría.
  - Requiere conexión, como el resto de escrituras del partido.

## ADR-0080 · Editar o cancelar una serie de entrenamientos (BL-11)

- **Contexto:** una repetición semanal crea hasta 120 entrenamientos en un batch (ADR-0038), pero después cada uno se editaba o cancelaba por separado. Cambiar la hora del resto de la temporada o cancelar los que quedan exigía decenas de ediciones. Además, cada cancelación manda un push de prioridad alta a staff, convocados y familias (§12): cancelar 30 entrenamientos eran 30 avisos por persona.
- **Decisión:**
  - **Qué es una serie:** los entrenamientos creados juntos con repetición llevan `serie_uid`, el ID del primero (el resto son `{id}-002`…). Un entrenamiento suelto no lo lleva. No cambia después: lo impiden las reglas. Las series creadas antes de BL-11 no lo tienen y se siguen gestionando de una en una; aún no hay datos publicados.
  - **Alcance:** al editar o cancelar un entrenamiento de una serie con otros programados después, se elige «Solo este entrenamiento» (por defecto) o «Este y los siguientes de la serie (N)». Los siguientes son los programados de la serie que empiezan a la vez o más tarde (`siguientesDeSerie`). No hay «toda la serie»: los anteriores ya pasaron o se abren desde el primero. Solo lo ve quien puede editar y cancelar (coordinador y entrenador del equipo). El ayudante sigue cancelando uno desde el pase de lista. El detalle dice cuántos quedan desde ese.
  - **Editar los siguientes:** a cada uno solo se lleva lo que cambia en el formulario (`cambiosDeEdicion`, `aplicarCambios`). Lo que cada uno tenga distinto se respeta.
    - El día: todos se mueven los mismos días, a su hora local (también al cruzar el cambio de hora).
    - La hora de inicio o de fin: el horario nuevo, en el día de cada uno.
    - Lugar, recursos, título, descripción y objetivos: el valor nuevo (vaciar un texto lo vacía en todos).
    - No se cambian los días de la semana ni el final de la serie: no se añaden entrenamientos.
    - Validación: la del entrenamiento editado y, además, que ninguno se salga de la temporada.
    - Conflictos: cada uno con su franja nueva contra la agenda, sin contar las franjas de antes de la propia serie (`excluir`).
  - **Escritura de la edición** (`eventos.service.actualizarSerieEntrenamientos`): en una transacción, se relee cada uno y se saltan los que ya no siguen programados o no son de la serie. Cada uno se escribe como una edición normal: su agenda, la copia de su convocatoria y, con la convocatoria publicada, el cambio de última hora (marca, auditoría y push a sus convocados, como en ADR-0038).
  - **Cancelar los siguientes** (`cancelarSerie`): en una transacción y con el mismo motivo, cada uno queda cancelado, con su convocatoria cancelada y la agenda liberada. Todos llevan `cancelacion_serie` (`desde_uid`, `desde`, `total`). La auditoría guarda una sola entrada `cancelacion_evento`: «Equipo · Título · primera → última (N) · motivo». Si al final solo queda el elegido, es una cancelación normal, sin marca.
  - **Un solo aviso:**
    - El trigger de cada entrenamiento cancelado con la marca usa el mismo ID de notificación (`evento_cancelado_serie_{tipo}_{desde_uid}`). La bandeja se crea con ese ID una sola vez por destinatario, así que cada persona recibe una notificación y un push. Los destinatarios son la unión de los de cada entrenamiento: staff, convocados o plantilla, y familias.
    - Textos nuevos en el espacio `push` de la app y en `functions/src/lib/textos.ts`: «Entrenamientos cancelados» y «{evento}: N sesiones canceladas desde el {fecha}.». La notificación abre el primero de los cancelados.
    - El aviso dentro de la app (ADR-0038) dice lo mismo: cuántos y desde cuándo.
  - **Reglas de `entrenamientos`:**
    - `serie_uid` es un texto opcional de hasta 128 caracteres y no cambia al editar.
    - `cancelacion_serie` solo vale con el estado `cancelado` y con la forma exacta, con un total de 2 a 120.
    - El ayudante no puede escribir la marca: su lista de campos no la incluye.
    - Tests: `tests/rules/eventos-bl11.test.ts`.
  - **Límites:** como mucho 120 entrenamientos por serie. Una edición con cambio de última hora en todos escribe 4 documentos por entrenamiento (480). Una cancelación escribe 3 por entrenamiento más la auditoría (361). Ambas quedan por debajo de las 500 escrituras de una transacción.
- **Consecuencias:**
  - La serie se carga antes de la transacción, porque una transacción no admite consultas. La transacción relee cada documento. La consulta solo usa igualdades (equipo, serie y no eliminado), así que no necesita un índice compuesto.
  - Cancelar una serie invoca la función una vez por entrenamiento (hasta 120), aunque cada persona reciba un solo aviso.
  - Editar la hora de una serie avisa por separado de cada entrenamiento con la convocatoria publicada: son convocatorias distintas, normalmente una o dos.
  - Requiere conexión, como el resto de ediciones de eventos (ADR-0065).
  - Solo para entrenamientos: los partidos se crean de uno en uno.

## ADR-0081 · Historial de eventos por tramos (BL-10)

- **Contexto:** el historial leía de una vez todos los eventos pasados de la temporada activa y de las 2 anteriores (ADR-0036). Desde la Fase 12 solo pinta lo visible (ADR-0071), pero la lectura seguía siendo entera: para el coordinador de un club con 10 equipos, unos 1.500 eventos por temporada y unos 4.500 en total, con la espera, los datos y las lecturas de Firestore que eso supone.
- **Decisión:**
  - **Por tramos de tiempo, de lo más reciente hacia atrás** (`domain/eventos/historial.ts`, `cargarPorTramos`):
    - cada carga lee tramos de días consecutivos, sin huecos ni solapes, desde el final del rango (hoy o la fecha «Hasta»);
    - el primer tramo es de 14 días y se duplica mientras salen pocos eventos, hasta 112;
    - la carga para en cuanto reúne 30 eventos o llega al principio del rango (`thresholds.historial`).

    Así el coordinador de un club grande lee unas dos semanas, y un jugador no necesita muchas cargas para ver varios meses.

  - **Con las mismas consultas de siempre** (`cargarEventos` con un rango): igualdad en `equipo_uid` y rango en `fecha_inicio`. Las reglas no cambian (ADR-0036) y no hacen falta índices nuevos. Se descartó la paginación con cursor (`orderBy` + `limit` + `startAfter`): exige índices descendentes nuevos y mezclar varias consultas (una por colección y equipo) sin saltarse eventos.
  - **Los filtros de equipo y de tipo van en la consulta:** con un equipo elegido solo se consulta ese, y con un tipo solo su colección. Así un tramo no se llena de eventos que luego se esconden. La temporada y las fechas ya eran el rango.
  - **Pantalla:**
    - al acercarse al final de la lista (`onEndReached`) se cargan los anteriores;
    - al pie se lee «Se ven los eventos desde el …» con el botón «Cargar eventos anteriores», que hace lo mismo y sirve con el lector de pantalla;
    - al final del todo, «No hay eventos más antiguos con estos filtros.»;
    - si falla un tramo, lo ya cargado se queda, el aviso y «Reintentar» van al pie, y el final de la lista no reintenta solo.
  - **Estado:** los tramos siguientes se guardan con la clave de su consulta (filtros y rango). Al cambiar un filtro dejan de contar sin vaciarse en un efecto. Dos avisos seguidos del final de la lista leen el tramo una sola vez.
- **Consecuencias:**
  - El número de eventos por carga varía: un tramo de un club grande puede traer más de 30, y uno vacío (vacaciones) hace leer el siguiente, más largo.
  - Un tramo cuesta una lectura por consulta aunque venga vacío: las temporadas sin eventos de un jugador se recorren con pocas lecturas, porque los tramos crecen.
  - El historial sigue siendo una lectura puntual: lo que cambie mientras está abierto se ve al volver a entrar.

## ADR-0082 · Zonas del cuerpo predefinidas (BL-15)

- **Contexto:** la zona de una molestia del formulario de bienestar y la de una incidencia de salud eran texto libre (ADR-0046, ADR-0048). «Rodilla dcha», «rodilla derecha» y «Rodilla D.» eran tres zonas distintas, así que no se podía ver si una molestia se repetía ni agrupar por zona.
- **Decisión:**
  - **Lista fija** (`domain/salud/zonas.ts`): 36 zonas en cuatro regiones. Cabeza y tronco no tienen lado. Brazos, cadera y muslos, rodillas, piernas y pies, sí: izquierda y derecha.
    - Se guarda el código (`rodilla_der`) en el mismo campo de texto `zona`. El modelo de §6 (`zona?: string`) y las reglas (`optStr(zona, 80)`) no cambian.
    - El nombre sale de i18n (`salud.zonas.{código}`), con su región (`salud.regiones.{región}`).
  - **«Otra zona (escribirla)»:** para lo que no está en la lista. Abre un campo donde se escribe, hasta 80 caracteres, y se guarda ese texto.
  - **Lo escrito antes de la lista** se ve tal cual (`useTextoZona`), y al editarlo aparece como «Otra zona» con su texto. No hay migración: aún no hay datos publicados, y el dataset del emulador se sigue viendo bien.
  - **Selector** (`shared/salud/ZonaField`): lista con buscador, que busca por la zona o por la región. Se usa en el reporte del jugador o su familia, en el formulario del staff y en cada molestia del formulario de bienestar. En una enfermedad la zona es opcional («Sin zona»). En un formulario ya enviado solo se lee.
  - **Validación** (`erroresZona`):
    - zona obligatoria salvo en una enfermedad;
    - solo códigos de la lista u «Otra» con su texto;
    - el texto de «Otra», obligatorio y de 80 caracteres como máximo.
  - **Lista en vez de mapa corporal:** una lista es accesible con lector de pantalla y fácil de probar, y basta para normalizar los datos. El mapa queda para más adelante si el club lo pide.
- **Consecuencias:**
  - Las zonas se pueden agrupar y comparar: avisar al staff si una molestia se repite en la misma zona, o ver las zonas con más incidencias en las estadísticas. Esto aún no se ha hecho.
  - La exportación de datos (RGPD) muestra el código (`rodilla_der`), no el nombre.
  - `emulator-data/` se regeneró el 2026-12-06 (`npm run demo:export`): la lesión del demo ya lleva el código (`isquiotibiales_der`).

## ADR-0083 · Lesiones de los jugadores externos (BL-14)

- **Contexto:** al convocar a un jugador de otro equipo (externo), el entrenador no veía si estaba lesionado. Su incidencia de salud pertenece a su equipo y las reglas solo la dejan leer al staff de ese equipo (§7.2, ADR-0040). Por eso la propuesta (BL-13), los indicadores y el aviso al publicar no lo tenían en cuenta.
- **Sanciones:** ya funcionaban. Una sanción vale para los partidos del equipo en el que se ganó (ADR-0052), así que las que afectan a un externo en este equipo son de este equipo, y su entrenador las lee. Las de su propio equipo no le impiden jugar con otro. No hacía falta cambiar nada.
- **Decisión:**
  - **Resumen mínimo** `clubs/{c}/disponibilidad/{jugadorUid}`: `jugador_uid`, `lesion_activa` (sí o no) y `actualizado_en`. Sin zona, gravedad, fechas ni notas.
  - **Lo mantiene una función** (`disponibilidadSalud`, `triggers/disponibilidad.ts`):
    - al escribir cualquier incidencia de salud, recalcula el resumen del jugador con todas sus incidencias, en una transacción;
    - lesión activa = tipo `lesion`, sin alta y no borrada, el mismo criterio que la app (`lesionadosActivos`).

    Desde la app nadie lo escribe.

  - **Lo lee el staff de cualquier equipo y el coordinador;** jugadores, familias, pendientes y bloqueados, no (reglas y `tests/rules/disponibilidad-bl14.test.ts`). Es un dato de salud: se limita a un sí o un no y a quien convoca o prepara las sesiones.
  - **Dónde se usa:**
    - la convocatoria: el indicador «● Lesión» del externo, la lista para añadir externos y el aviso de conflictos al publicar un partido (`cargarContextoEquipo` → `lesionados`);
    - el resumen de bienestar del entrenador: riesgo alto del externo convocado;
    - se une a las lesiones del equipo, que siguen saliendo de su salud.
  - **Si no se puede leer** (sin conexión), lista vacía: es un aviso de más y no debe impedir convocar.
- **Consecuencias:**
  - El resumen llega unos segundos después del cambio de salud, el tiempo de la función.
  - Los seeds del demo escriben el resumen de sus lesiones, porque no ejecutan funciones. `emulator-data/` se regeneró el 2026-12-06 y ya lleva el resumen de la lesión del demo (`p-infantil-preferente-05`), así que también cuenta al convocarlo desde otro equipo.
  - Un club que ya tuviera datos necesitaría calcular el resumen de las lesiones existentes antes de usarlo. Aún no hay datos publicados.
  - Confirmado con el usuario el 2026-12-06: el ayudante también lee el resumen (solo el sí o el no), como el resto del staff.

## ADR-0084 · Género del jugador en su ficha (BL-08)

- **Contexto:** las categorías tienen género (masculino, femenino o mixto), pero la ficha de la persona no. «Disponibles» (CU-06) agrupaba solo por edad: la primera categoría de su edad, fuera del género que fuera. Asignar a un equipo de otro género no avisaba (ADR-0026). §6 no recoge el género de la persona.
- **Decisión:**
  - **Dónde se guarda:** `genero?: 'masculino' | 'femenino'` en `privado/datos`, junto a la fecha de nacimiento con la que se usa.
    - Lo ven quienes ya ven esos datos: el coordinador, el staff del equipo del jugador, el propio jugador y su familia. No lo ven el resto del club ni otras familias (la ficha básica de un jugador la lee cualquier miembro, ADR-0016).
    - Lo escriben el coordinador, el jugador y su familia, como el resto de datos privados.
    - Las reglas solo admiten esos dos valores, o vacío.
  - **Opcional:** en la ficha del coordinador se pregunta solo a los jugadores, con «Masculino» y «Femenino». Volver a tocar el elegido lo deja sin indicar. Sin género, todo funciona como antes.
  - **Categoría que le corresponde** (`categoriaParaEdad`, `encajaGenero`): la primera por `orden` que encaja con su edad y con su género. Una categoría mixta admite a cualquiera; sin género en la ficha, la primera de su edad.
    - «Disponibles» agrupa así.
    - El filtro de categoría de «Disponibles» deja fuera a los de otro género.
  - **Al asignar** (`validarAlta`):
    - un jugador de otro género que la categoría avisa igual que la edad fuera de rango, con «Asignar de todos modos»;
    - si fallan las dos cosas, un solo aviso con los dos motivos (`aviso_categoria`);
    - el asignado así lleva el chip «Otro género»;
    - al guardar se registra `excepcion_genero` en la auditoría, como `excepcion_edad`. Es una acción nueva en el modelo, las reglas e i18n.
- **Consecuencias:**
  - Los jugadores que ya existen no tienen género hasta que se edite su ficha. Hasta entonces, la propuesta es la de antes.
  - El género no cambia nada fuera de la asignación de plantillas. Por ejemplo, la pregunta por la fase del ciclo sigue dependiendo del género del equipo y de la preferencia de la jugadora (ADR-0046).
  - Va en la exportación de datos de la persona, porque está en sus datos privados.

## ADR-0085 · Zona horaria de cada club en los avisos push (BL-20)

- **Contexto:** las Cloud Functions se ejecutan en UTC y escribían las fechas de los push en `Europe/Madrid` (ADR-0059). Para un club de Canarias, una hora menos, el push de un entrenamiento a las 17:00 decía «18:00». Pasaba en la convocatoria, el cambio de última hora y la cancelación, y con el día del aviso de caducidad cerca de medianoche. La app no tenía el problema: pinta las fechas, también las de la bandeja, con la hora del móvil.
- **Decisión:**
  - **Ajuste del club** `configuracion.zona_horaria`:
    - `Europe/Madrid` (península, Baleares, Ceuta y Melilla) o `Atlantic/Canary`;
    - opcional: sin él, la peninsular, así que los clubes que ya existen no cambian;
    - lo elige el coordinador en «Club e identidad» → Configuración.
  - **Solo esas dos zonas:** los clubes de la especificación son españoles. Son fáciles de elegir y de validar en las reglas (`optEnum`), y la lista se amplía en un sitio de la app, uno de las funciones y uno de las reglas.
  - **Funciones:** `notificar` lee la zona de cada club de los avisos (`zonaDelClub`) y pinta con ella `{fecha}` y `{dia}` (`renderizar(…, zona)`). Si la zona falta o no es de la lista, usa la peninsular.
  - **No cambian:**
    - los horarios de las funciones programadas (`timeZone` en `index.ts`), porque son de todo el sistema y los recordatorios se calculan con la hora del evento;
    - lo que guarda la bandeja (`fecha_ms` en UTC), que la app pinta con la hora del móvil.
- **Consecuencias:**
  - Un aviso lee un documento más (el club) por envío, no por destinatario.
  - Si un miembro del club está en otra zona (de viaje), el push le dice la hora del club, y la app, la de su móvil.

## ADR-0086 · Motivo de «No puedo» desde la notificación (BL-21)

- **Contexto:** la acción rápida «No puedo» del push de convocatoria guardaba la respuesta sin motivo (ADR-0062). El motivo había que añadirlo después desde la app, y casi nunca se hacía, así que el entrenador no sabía por qué faltaba el jugador.
- **Decisión:**
  - **Un tercer botón, «No puedo (motivo)»,** con campo de texto en la propia notificación (`textInput` de `expo-notifications` 58: botón «Enviar» y texto de ayuda «¿Por qué no puedes ir?»).
    - «No puedo» sigue siendo de un toque, para quien no quiere escribir.
    - Android admite tres acciones por notificación, e iOS, más.
  - **Lo escrito se guarda como comentario con el motivo `otro`** (`respuestaDeAccion`), recortado a 500 caracteres como en las reglas. No se intenta adivinar el motivo del texto, así que un «No puedo» por lesión escrito aquí no crea incidencia de salud: para eso está la app.
    - Sin texto, es un «No puedo» sin motivo, como antes.
    - «Confirmar» descarta cualquier texto.
  - **Los tres caminos de ADR-0062 lo llevan:**
    - con la app abierta, en la respuesta que escribe la app (y en la cola sin conexión);
    - en Android con la app en segundo plano, la tarea recibe lo escrito en `userText` (`NotificationSerializer`) y lo pasa a la callable;
    - en iOS el botón abre la app y lo recibe el listener.
  - **Callable `responderConvocatoria`:**
    - acepta `comentario` opcional: cadena, recortada, y solo con «No puedo»;
    - repetir la misma respuesta no cambia nada, salvo que traiga un comentario distinto;
    - «Confirmar» sigue borrando motivo y comentario.
- **Consecuencias:**
  - Ver de verdad el campo de texto solo se puede en un _development build_, en los dos sistemas (QA NP-10).
  - El aviso al entrenador de cada respuesta no cambia («No puede: …»): el motivo lo ve en el panel de la convocatoria, como los que se dan desde la app.

## ADR-0087 · Arrastrar los puestos del campo en el LineupEditor (BL-18)

- **Contexto:** en el editor de alineación solo se arrastraba del banquillo al campo (ADR-0053). Para mover a un titular había que tocar dos puestos, y para mandarlo al banquillo, usar el botón de su fila.
- **Decisión:**
  - **Los puestos ocupados del campo se arrastran** con el mismo sistema de respondedores, sin librería de gestos:
    - soltado en otro puesto, se intercambia con su ocupante, o lo ocupa si estaba libre (`asignarPuesto`, como al tocar dos puestos);
    - soltado debajo del campo, donde está el banquillo, pasa a reservas (`aReservas`);
    - fuera de todo, o en su propio puesto, no cambia nada;
    - mientras se arrastra, la pantalla no se desplaza.
  - **Un toque sigue siendo un toque** (`FootballPitch`):
    - cada marcador va dentro de un envoltorio que solo toma el gesto (`onMoveShouldSetResponderCapture`) cuando el dedo se mueve más de 8 px (`UMBRAL_ARRASTRE`);
    - sin moverlo, el toque llega al botón del puesto, que sigue seleccionando e intercambiando;
    - el botón es también la alternativa accesible, sin cambios.
  - **`FootballPitch` sigue siendo genérico:** `canDragMarker`, `onDragMarker` (empieza o termina) y `onDropMarker` (el punto en las mismas coordenadas normalizadas que los marcadores, fuera de 0..1 si cae fuera del campo). Lo que significa soltar en cada sitio lo decide el editor.
- **Consecuencias:** el arrastre dentro del modal hay que comprobarlo en un dispositivo real (QA PV-11), como el del banquillo.

## ADR-0088 · Molestias repetidas en la misma zona (BL-25)

- **Contexto:** desde BL-15 la zona de cada molestia del formulario previo es un código de una lista (ADR-0082), así que se puede comparar. Una molestia que se repite en la misma zona en pocos días suele anticipar una lesión, pero el resumen del entrenador solo destacaba las molestias intensas del propio evento (ADR-0047). Lo propuso el equipo tras BL-15 y el usuario lo aprobó como BL-25.
- **Decisión:**
  - **Cálculo** (`domain/bienestar/molestias.ts`, `molestiasRepetidas`):
    - las zonas que aparecen en al menos 3 formularios previos de un jugador en los últimos 14 días, en `(ahora − 14 días, ahora]` (`thresholds.alertas.molestiasRepetidas`);
    - cada formulario cuenta una vez por zona;
    - solo cuentan los códigos de la lista: el texto de «Otra zona» no se compara;
    - las más repetidas, primero.
  - **Una alerta nueva, `molestias_repetidas`** (`alertasJugador`), como las de §9.2. No cambia el nivel de riesgo, que sigue siendo el de §9.2.
    - En el resumen de bienestar del entrenador, la alerta dice qué zonas y cuántas veces: «Molestias repetidas: Rodilla derecha (3) en 14 días».
    - En el análisis del jugador de Estadísticas, con el nombre genérico «Molestias repetidas en la misma zona».
    - En la ficha del equipo (entrenador y ayudante), debajo de cada jugador que las tenga. La ficha lee los formularios del equipo de esos 14 días, que el staff ya podía leer.
- **Consecuencias:**
  - Las reglas, el modelo y las funciones no cambian. No hay push, porque la alerta se ve al abrir el resumen o la ficha, como el resto.
  - Lo escrito antes de BL-15 o en «Otra zona» no cuenta para esta alerta.

## ADR-0089 · Sesión de Firebase Auth cifrada en el dispositivo (BL-26)

- **Contexto:** desde BL-22 la caché y la cola se cifran en el móvil (ADR-0075), pero la sesión de Firebase Auth seguía en claro en AsyncStorage (ADR-0020). Esa sesión guarda el usuario (`firebase:authUser:…`) con su email y su token de refresco, que permite seguir entrando sin contraseña. Con root, o con una copia del área privada de la app, alguien podía hacerse pasar por el usuario en una app que maneja datos de salud de menores. Se apuntó como BL-26.
- **Decisión:**
  - **Un almacenamiento propio para el SDK** (`src/firebase/sesion.ts`, `almacenSesion`), con la interfaz que acepta `getReactNativePersistence` en Firebase 13.4 (`@firebase/auth` 1.13): `getItem`, `setItem` y `removeItem`. Al arrancar, el SDK comprueba que funciona escribiendo y borrando `__sak`, y guarda la sesión como texto JSON.
  - **Mismo cifrado que la caché y la cola** (`guardarCifrado` y `leerCifrado`): AES-256-GCM, la llave del dispositivo en el almacén seguro del sistema y la clave de AsyncStorage como datos asociados.
  - **Guardar falla si no hay llave:** la sesión nunca se escribe en claro. Si falla ya al arrancar, el SDK la deja en memoria (lo prevé cuando el almacenamiento no está disponible) y habrá que volver a entrar al reabrir la app.
  - **Leer no falla:** lo que no se puede descifrar cuenta como que no hay sesión, para no romper el arranque de Auth. Puede ser porque falte la llave en ese momento (no se borra, así que se recupera al volver la llave), porque sea de otra llave o porque se guardara en claro antes de BL-26 (estos dos se borran).
- **Consecuencias:**
  - Quien tuviera una sesión guardada antes de BL-26 (solo el entorno de pruebas, porque la app no está publicada) tendrá que volver a entrar una vez.
  - Cerrar sesión sigue borrando la sesión, porque el SDK llama a `removeItem`.
  - Ya no queda en claro en el dispositivo ningún dato personal: solo los ajustes (biometría, introducciones y equipo activo) y los nombres de las claves.

## ADR-0090 · Push y correos de Firebase en el idioma que ve el usuario (BL-27)

- **Contexto:** la app se ve en el idioma del perfil o, si el perfil está en «Idioma del dispositivo» (`users.idioma = null`), en el del móvil (§11). Dos textos no seguían esa regla:
  - los push salían en `users.idioma` o, si no había, en español (ADR-0059): con el perfil en automático y el móvil en inglés, la app estaba en inglés y los push llegaban en español, porque el servidor no sabe en qué idioma está cada móvil;
  - los correos de Firebase Auth (verificar el email y restablecer la contraseña) no indicaban idioma, así que salían en el de la plantilla de la consola de Firebase para todos.
- **Decisión:**
  - **El dispositivo guarda el idioma del móvil** (`users/{uid}/dispositivos/{token}.idioma`, `es` o `en`): el del sistema, resuelto como la app (si no es ninguno de los dos, español) y sin la preferencia del perfil. `PushContext` lo escribe al registrar el token y otra vez si cambia (`deviceLanguage` de `useI18n`). Las reglas lo admiten opcional y solo con esos dos valores.
  - **Idioma de cada push** (`idiomaDelPush` en `functions/src/lib/render.ts`): el del perfil si está elegido; si sigue al dispositivo, el de ese móvil; si no consta (un token registrado antes de BL-27), español. Es por dispositivo: dos móviles de la misma cuenta en idiomas distintos reciben cada uno el suyo.
  - **Se guarda el idioma del móvil, no el que se ve en la app:** si se guardara el de la app, al pasar el perfil a automático desde otro móvil este conservaría el idioma elegido antes hasta volver a abrirse.
  - **Con la app cerrada** (la tarea de las acciones rápidas en Android, que no puede leer el perfil): `PushContext` deja en los ajustes del móvil el idioma elegido en el perfil al cargarlo (`clavesAjustes.idiomaPerfil`; sin valor si sigue al dispositivo). El aviso de error de la tarea («No se pudo guardar tu respuesta») sale en ese idioma o, si no hay, en el del móvil.
  - **Correos de Firebase:** `AuthContext` fija `auth.languageCode` con el idioma de la app (`fijarIdiomaCorreos`) al arrancar y cada vez que cambia. Según la documentación de `@firebase/auth` 1.13, ese idioma se aplica a las plantillas de verificación, restablecimiento y revocación del cambio de email; con `null` se usaba el de la consola.
- **Consecuencias:**
  - La bandeja no cambia: ya se pintaba en la app con su idioma.
  - El idioma del móvil es un dato más del dispositivo: sale en «Exportar mis datos» y se borra con el dispositivo al cerrar sesión.
  - El emulador de Auth no envía correos: su idioma solo se comprueba en el proyecto real.

## ADR-0091 · Idioma de los nombres en el código

- **Contexto:** la especificación solo fija que los campos de Firestore van en español y `snake_case` (§6). El resto se fue mezclando por fases: lo primero que se hizo (Fases 0–2) tiene más nombres en inglés (`AuthContext`, `ClubContext`, la carpeta `coordinator/`, claves i18n `auth.*`, `common.*` o `profile.*`) y lo posterior, en español. No afecta al funcionamiento, pero sin una norma escrita cada pieza nueva podía caer de un lado o del otro.
- **Decisión:** se escribe la norma que ya sigue casi todo el código:
  - **en español**, el dominio y los datos: colecciones y campos de Firestore, funciones, variables y tipos de la lógica (`domain/`, servicios, ViewModels), Cloud Functions, claves i18n de secciones nuevas, comentarios, nombres de los tests, documentación y descripción de los commits;
  - **en inglés**, las piezas técnicas: los sufijos y patrones de la arquitectura (`XxxScreen`, `useXxxViewModel`, `xxx.service.ts`, `XxxContext` / `XxxProvider`, `state` / `actions`), los componentes genéricos de `ui/components`, los hooks genéricos (`useSubmit`, `useSubscription`, `useDraft`, `useAsyncData`) y el tipo del commit convencional (`feat`, `fix`…);
  - se combinan en un mismo nombre: raíz en español y sufijo técnico en inglés (`eventos.service.ts`, `PartidoEnVivoScreen`, `useHistorialViewModel`).
- **Consecuencias:**
  - No se renombra lo que ya existe en inglés: en Firestore (`users`, `clubs`) obligaría a migrar los datos, y en el código sería mucho cambio sin ganar nada.
  - La norma queda escrita en esta ADR.

## ADR-0092 · Los tests de la app, en la zona horaria de Madrid

- **Contexto:** la CI (GitHub Actions, Linux) corre en UTC; en local, los tests usan la zona del ordenador. Un test de la bandeja (Fase 9) comprueba que la fecha se pinta en la hora del móvil: 18:30 en Madrid, pero 17:30 en UTC. La CI estaba en rojo desde la Fase 9 sin que se viera en local.
- **Decisión:** `apps/mobile/vitest.config.mts` fija `TZ = 'Europe/Madrid'` antes de arrancar los procesos de los tests (`pool: 'forks'`, que heredan el entorno). Es la zona de los clubes a los que va la app y la que ya suponían los tests.
- **Consecuencias:**
  - Los tests de la app dan el mismo resultado en cualquier máquina: comprobado con el ordenador en UTC y en Nueva York.
  - Un test que necesite otra zona la indica él mismo (con `Intl` y `timeZone`).
  - Las funciones y las reglas no dependen de la zona del ordenador (los push usan la del club, ADR-0085): pasan igual en UTC.

## ADR-0093 · Convocatoria nueva: lectura de la que aún no existe

- **Contexto:** al ejecutar la app en un emulador de Android (2026-12-07), un entrenador no podía guardar ni publicar una convocatoria nueva: «No tienes permiso para realizar esta acción». `guardarConvocatoria` lee en su transacción la convocatoria del evento (`{tipo}_{eventoUid}`), que la primera vez no existe, y la regla de lectura dependía del propio documento (`resource.data.equipo_uid`): sin documento, Firestore deniega. La coordinación sí podía, porque su condición no mira el documento. No lo detectaba ningún test: los de la app simulan Firestore y los de reglas no probaban esa lectura.
- **Decisión:** `allow get: if resource == null && isActiveMember(clubId)` en `convocatorias`, como con los formularios de bienestar (ADR-0045). Saber que un evento aún no tiene convocatoria no revela nada: el propio evento lo indica con `convocatoria_uid`.
- **Consecuencias:**
  - `tests/rules/convocatorias-nueva.test.ts` reproduce la transacción de la app (el entrenador lee la convocatoria y la crea) y prueba quién puede saber que no existe y que las existentes siguen protegidas.
  - Revisadas las demás transacciones: el bienestar y su `privado/ciclo` ya tenían la excepción; la asistencia y las respuestas toman el permiso del evento o de la convocatoria, no del propio documento.

## ADR-0094 · El jugador y el familiar piden solo las personas que pueden listar

- **Contexto:** al grabar el tour de la app (2026-12-09), la familia veía identificadores (`p-alevin-a-01`) en lugar del nombre de sus hijos en los documentos médicos, y su panel de Inicio decía «Aún no hay información que mostrar» en vez de una tarjeta por hijo. Las pantallas toman los nombres de `usePersonas()`, que escuchaba la colección `personas` entera; las reglas no dejan al jugador ni al familiar listarla (RF-021, ADR-0016: nunca a otras familias), así que la consulta fallaba y cada nombre caía en el identificador (las tarjetas sin nombre se descartaban). No lo detectaba ningún test: los de pantallas simulan los datos y los de reglas probaban la regla, no la consulta que hace la app. Además, el menú de Gestión de la familia tenía una entrada sin pantalla, «Jugador seleccionado · Disponible próximamente».
- **Decisión:**
  - quien tiene algún rol de staff (coordinación, entrenador o ayudante) sigue escuchando todas las personas; el resto (jugador o familiar) pide solo las que tienen algún rol de staff o de jugador (`roles array-contains-any`), que es lo que la regla le deja listar y lleva dentro a sus hijos (`subscribePersonasVisibles`, `listaTodasLasPersonas`, `ROLES_LISTABLES_SIN_STAFF`). Va con su propia clave de caché;
  - se quita la sección «Jugador seleccionado» de la familia: cada pantalla ya tiene su selector de hijo.
- **Consecuencias:**
  - `tests/rules/personas-visibles.test.ts` hace la consulta de la app con el familiar y el jugador (pasa, y no trae a otras familias) y comprueba que sin el filtro se rechaza; `useClubData.test.tsx`, qué consulta escucha cada miembro;
  - la tabla de pantallas de Gestión por rol pasa a `RUTAS_GESTION` (`coordinator/navigation.ts`) y un test comprueba que ninguna sección de ningún rol se queda sin pantalla;
  - las reglas no cambian.
