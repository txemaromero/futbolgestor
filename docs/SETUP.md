# Entorno local

## Requisitos

| Herramienta  | Versión                                | Notas                                                                                               |
| ------------ | -------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Node.js      | **24 LTS** (≥ 24.12)                   | `.nvmrc`. `@firebase/rules-unit-testing` 6 exige ≥ 24.12; Expo SDK 58 no admite versiones impares   |
| npm          | ≥ 11                                   | Viene con Node 24                                                                                   |
| Java         | **21+** (JDK)                          | Para los emuladores de Firestore y Storage. En CI se usa Temurin 21                                 |
| Firebase CLI | Incluida (`firebase-tools` en la raíz) | Se usa con `npx firebase …` o mediante los scripts npm. No hace falta instalarla de forma global    |
| Expo Go      | SDK 58                                 | O un _development build_ (ver «Problemas comunes»). El push solo funciona en un _development build_ |

## Primer arranque

```bash
# 1. Dependencias de los tres paquetes (raíz, app y funciones)
npm run install:all

# 2. Variables de entorno de la app
cp apps/mobile/.env.example apps/mobile/.env
#    En dispositivo físico, pon en EXPO_PUBLIC_EMULATOR_HOST la IP LAN de tu ordenador

# 3. Emuladores (Auth 9099 · Firestore 8080 · Storage 9199 · Functions 5001 · UI 4000)
npm run emulators            # arranque limpio
# npm run emulators:demo     # con el dataset demo y su actividad (emulator-data/); guarda los cambios al salir

# 3b. Datos demo (con los emuladores arrancados, en otra terminal; idempotentes)
npx tsx scripts/seed-demo-club.ts --emulator   # Club Demo, 4 semanas de calendario y usuarios @demo.com / A123456789
npx tsx scripts/backfill-demo-activity.ts --emulator   # después del seed: 30 días de actividad para las estadísticas
npx tsx scripts/init-firestore.ts --emulator   # coordinador.demo@futbolgestor.local / Futbolgestor123!

# 4. App (en otra terminal)
npm run mobile               # = cd apps/mobile && npx expo start
#    Escanea el QR con Expo Go o pulsa «a» (emulador Android) / «i» (simulador iOS)
```

La UI de los emuladores queda en http://127.0.0.1:4000.

## Dataset demo (`emulator-data/`)

`emulator-data/` es un export del Emulator Suite con el Club Demo (`seed-demo-club`) y 30 días de actividad del Infantil Preferente (`backfill-demo-activity`): entrenamientos con lista, 4 partidos con el acta cerrada, formularios de bienestar y una lesión en seguimiento (ADR-0058). Desde la Fase 10 incluye también tres documentos médicos con su PDF en Storage (`storage_export/`, ADR-0063).

- `npm run emulators:demo` lo carga y, al salir con `Ctrl+C`, guarda en la carpeta los cambios de la sesión (`--export-on-exit`). Para volver al dataset versionado: `git checkout -- emulator-data` (y `git clean -fd emulator-data` para quitar los ficheros de Storage que se subieran en la sesión).
- `npm run demo:export` lo regenera desde cero: arranca los emuladores, ejecuta el seed y el backfill, y exporta. Las fechas son las del día en que se genera. Fuera de la temporada 2025/26, el calendario cae en junio de 2026 y las estadísticas se ven «a fin de temporada» (ADR-0057).
- El export vacía la carpeta: no guardes en ella nada a mano.

## Notificaciones push (_development build_)

Expo Go no recibe push remotos: la app lo detecta, muestra el estado en el Perfil y la bandeja sigue funcionando (ADR-0062). Para probar el push (HP-07):

```bash
cd apps/mobile
npx eas-cli login
npx eas-cli init                      # copia el ID del proyecto en EXPO_PUBLIC_EAS_PROJECT_ID (.env)
npx eas-cli build --profile development --platform android   # o ios (necesita cuenta de Apple)
npx expo start --dev-client           # tras instalar el build en el dispositivo
```

- Con `npm run emulators` o `emulators:demo`, las funciones del emulador envían los push de verdad a la Expo Push API: el ordenador necesita Internet. Las funciones programadas (`recordatorios`, `recibosPush`) no se ejecutan solas en el emulador; las cubren los tests de `npm run test:functions`.
- Los tests de funciones (`npm run test:functions`) arrancan solos los emuladores de Firestore y Storage. Desde `functions/`, `npm test` con los emuladores ya arrancados (`FIRESTORE_EMULATOR_HOST`, `FIREBASE_STORAGE_EMULATOR_HOST`) ejecuta también los de emulador; sin ellos, solo los puros.
- En Android, el push necesita además el `google-services.json` del proyecto de Firebase en `apps/mobile/` (no se versiona) o en la variable de EAS `GOOGLE_SERVICES_JSON` (`docs/DEPLOY.md`, 2.3).

## Biometría, modo oscuro y accesibilidad en el emulador (Fase 12)

- **Huella en el emulador de Android:** Ajustes → Seguridad → Desbloqueo con huella (pide un PIN). Para «tocar» el sensor cuando la app lo pida: Extended controls → Fingerprint → _Touch sensor_, o `adb -e emu finger touch 1`.
- **Face ID en el simulador de iOS:** Features → Face ID → _Enrolled_ y, cuando lo pida, _Matching Face_ (o _Non-matching_ para el fallo).
- **Bloqueo tras 5 minutos:** para no esperar, cambia la hora del dispositivo hacia delante con la app en segundo plano.
- **Introducción de primer uso:** sale una vez por usuario y rol en cada dispositivo. Para volver a verla, Perfil → «Ver la introducción», o borra los datos de la app.
- **Modo oscuro y texto grande:** Perfil → Tema, y en el dispositivo, el tamaño de fuente del sistema. TalkBack o VoiceOver para el lector de pantalla (casos AC-01…AC-05).

## Comandos de calidad

| Comando (raíz)                    | Qué hace                                                                                           |
| --------------------------------- | -------------------------------------------------------------------------------------------------- |
| `npm test`                        | Typecheck + Vitest de la app                                                                       |
| `npm run test:rules`              | Tests de reglas de Firestore/Storage contra los emuladores (`firebase emulators:exec`)             |
| `npm run test:functions`          | Typecheck + Vitest de Cloud Functions contra los emuladores de Firestore y Storage (necesita Java) |
| `npm run typecheck`               | `tsc --noEmit` en raíz, app y funciones                                                            |
| `npm run lint`                    | ESLint en raíz, app y funciones                                                                    |
| `npm run format` / `format:check` | Prettier                                                                                           |

Desde `apps/mobile`: `npm run test:watch`, `npm run test:coverage` y `npm run doctor` (expo-doctor).

## Problemas comunes

- **«Vitest failed to find the runner» en Windows:** la terminal está en una ruta con la unidad en minúscula (`c:\…`, habitual al abrirla desde VS Code con Git Bash), y Node acaba cargando dos copias de `vitest`. Abre la terminal en `C:\…`: en Git Bash, `cd /C/Users/...`; PowerShell lo normaliza solo.
- **Expo Go no abre el proyecto («SDK incompatible»):** el Expo Go de la tienda todavía no es el del SDK 58. En el emulador de Android, `npx expo start` + `a` instala el Expo Go correcto. En dispositivo físico, usa un _development build_ (`eas build --profile development`). Ver ADR-0001.
- **El móvil no conecta con los emuladores:** comprueba que `EXPO_PUBLIC_EMULATOR_HOST` es la IP LAN del ordenador, que el firewall permite los puertos 9099, 8080, 9199 y 5001, y que el móvil está en la misma red. En el emulador de Android usa `10.0.2.2`.
- **Puertos ocupados tras cerrar los emuladores:** detenlos siempre con `Ctrl+C` en su terminal. Si se matan desde fuera pueden quedar vivos procesos `java` o `node` escuchando en 8080 o 4000; en PowerShell, `Get-NetTCPConnection -LocalPort 8080` muestra el PID para cerrarlo.
- **Aviso `sun.misc.Unsafe` al arrancar Storage:** es un aviso de Java 24+ en el runtime de reglas de Storage. Es inocuo.
- **`firebase-export-metadata.json` no encontrado con `emulators:demo`:** falta el dataset exportado (por ejemplo, tras borrar la carpeta). Recupéralo con `git checkout -- emulator-data` o regénéralo con `npm run demo:export`.
- **`npm warn allow-scripts` al instalar:** npm 11 bloquea por defecto los scripts de instalación. Los pendientes (`@firebase/util`, que solo rellena la configuración de Firebase App Hosting, y `protobufjs`, que comprueba su CLI) no hacen falta en este proyecto. No hay que aprobarlos.
- **El Perfil dice que las notificaciones «no están disponibles»:** la app corre en Expo Go. Usa un _development build_ (sección «Notificaciones push»).
- **`getExpoPushTokenAsync` falla por el `projectId`:** falta `EXPO_PUBLIC_EAS_PROJECT_ID` en `apps/mobile/.env` (`npx eas-cli init`).
