# futbolgestor

App móvil (Android + iOS) para gestionar clubes de fútbol amateur, con cinco roles: coordinador, entrenador, ayudante, jugador y familiar. Cubre la estructura del club, los entrenamientos y partidos, las convocatorias, el pase de lista, el bienestar, el partido en vivo, las estadísticas y la información médica. También tiene notificaciones push con respuesta rápida. Está en español e inglés y funciona sin conexión.

**Stack:** Expo SDK 58 (React Native 0.88, React 19.3, TypeScript strict) · Firebase (Auth, Firestore, Storage y Cloud Functions de 2.ª gen) · Vitest + React Native Testing Library.

## Demo

<p align="center">
  <img src="demo.webp" width="100%" alt="Tour guiado de futbolgestor con el Club Demo: coordinación, entrenador, jugador, familia, ayudante y partido en directo">
</p>

Tour guiado de 18 minutos con el Club Demo: el móvil a la izquierda y, a la derecha, el rol, la sección y los subtítulos ([demo.webp](demo.webp), sin sonido; pesa 32 MB y tarda un poco en cargar). Recorre los cinco roles:

- **Coordinación:** el panel del club, la gestión (club e identidad, temporadas, categorías, equipos, personas, sistemas de juego, recursos, auditoría, estadísticas y documentos médicos) y el calendario.
- **Entrenador:** crea un partido para hoy, publica la convocatoria y repasa la ficha, la salud y las estadísticas del equipo.
- **Jugador:** confirma la convocatoria, rellena el bienestar con una molestia y consulta sus estadísticas y sus avisos.
- **Familia:** una tarjeta por hijo con su próximo evento y lo que tiene pendiente, y los documentos médicos de cada uno.
- **Ayudante:** valida la asistencia antes del partido.
- **Partido en directo:** la alineación arrastrando jugadores, goles, tarjeta y cambio, el reloj por partes y el cierre del acta, que calcula las estadísticas y las sanciones.
- **Perfil y ajustes:** idioma, tema, avisos, desbloqueo con huella o cara y descarga de los datos personales.

## Arranque rápido

Requisitos: Node 24 LTS, Java 21+ y Expo Go (SDK 58) o un _development build_. Detalle en [docs/SETUP.md](docs/SETUP.md).

```bash
npm run install:all                            # dependencias (raíz, app y funciones)
cp apps/mobile/.env.example apps/mobile/.env   # configuración (emulador por defecto)
npm run emulators:demo                         # Firebase Emulator Suite con el Club Demo (UI en http://127.0.0.1:4000)
npm run mobile                                 # en otra terminal: Expo (escanea el QR con Expo Go o pulsa «a»)
```

- **Usuarios de demo**, todos con la contraseña `A123456789`: `coordinador@demo.com`, `entrenador@demo.com`, `ayudante@demo.com`, `jugador1@demo.com`, `jugador2@demo.com`, `familiar1@demo.com`, `familiar2@demo.com` y `multirol@demo.com` (varios roles).
- **En un móvil físico:** pon antes en `EXPO_PUBLIC_EMULATOR_HOST` la IP de tu ordenador en la red local.
- **El Club Demo** está en `emulator-data/`:
  - `emulators:demo` guarda al salir lo que cambies durante la sesión; para descartarlo, `git checkout -- emulator-data`;
  - `npm run demo:export` lo regenera desde cero.
- **Las notificaciones push** solo funcionan en un _development build_, no en Expo Go ([docs/SETUP.md](docs/SETUP.md), «Notificaciones push»).

## Comprobaciones

```bash
npm test                  # typecheck + tests de la app
npm run test:rules        # reglas de Firestore y Storage (arranca el emulador)
npm run test:functions    # Cloud Functions (arranca los emuladores)
npm run lint && npm run typecheck && npm run format:check
```

La CI de GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) ejecuta todo esto en cada push a `main`. Corre en Linux con la hora en UTC; los tests de la app fijan la zona horaria de Madrid para dar el mismo resultado en cualquier máquina (ADR-0092).

En Windows, lanza Vitest desde una ruta con la unidad en mayúscula (`C:\…`). Ver «Problemas comunes» en [docs/SETUP.md](docs/SETUP.md).

## Estado

- **Plan completo:** las 13 fases (0–12). RF-001…RF-022 están implementados y RNF-001…RNF-011 tienen su evidencia ([docs/TRACEABILITY.md](docs/TRACEABILITY.md)).
- **Mejoras posteriores:** 18 del [backlog](docs/BACKLOG.md) hechas (BL-08, BL-10…BL-23 y BL-25…BL-27). Por ejemplo, editar o cancelar series de entrenamientos, zonas del cuerpo en salud, la sesión y los datos sin conexión cifrados en el móvil, y los push en el idioma de cada usuario.
- **Fallos corregidos al usar la app** en un emulador de Android: el entrenador no podía crear convocatorias nuevas (ADR-0093), y la familia veía identificadores en lugar del nombre de sus hijos y un panel de Inicio vacío (ADR-0094). Cada uno tiene ahora un test de reglas que reproduce lo que hace la app.
- **Pendiente:**
  - la QA en un móvil real ([docs/QA_MANUAL.md](docs/QA_MANUAL.md), «Ejecución»);
  - el icono, la pantalla de arranque y los textos legales definitivos, que aporta el club (BL-24).
- **Sin hacer:** reabrir una temporada cerrada desde la app (BL-09). Hoy no se puede a propósito, para proteger las estadísticas y las sanciones.
- **Publicación:** aplazada. La lista de comprobación está en [docs/DEPLOY.md](docs/DEPLOY.md).

## Estructura

```
apps/mobile/         App Expo (MVVM: View → ViewModel → domain/ + services/ → Firebase)
functions/           Cloud Functions (TypeScript, 2.ª gen)
scripts/             Seed del Club Demo y utilidades (firebase-admin)
tests/rules/         Tests de reglas de Firestore/Storage con el emulador
emulator-data/       Club Demo exportado (lo carga `npm run emulators:demo`)
.github/workflows/   CI (lint, formato, typecheck y los tres grupos de tests)
docs/                Decisiones, progreso, trazabilidad, arquitectura, modelo de datos, setup, QA y despliegue
demo.webp            Tour guiado en vídeo (ver «Demo»)
```

## Documentación

- [docs/PROGRESS.md](docs/PROGRESS.md): estado por fase y mejoras del backlog.
- [docs/DECISIONS.md](docs/DECISIONS.md): decisiones de arquitectura (ADR).
- [docs/TRACEABILITY.md](docs/TRACEABILITY.md): RF/RNF → código → tests → QA.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/DATA_MODEL.md](docs/DATA_MODEL.md) · [docs/SETUP.md](docs/SETUP.md) · [docs/DEPLOY.md](docs/DEPLOY.md) · [docs/QA_MANUAL.md](docs/QA_MANUAL.md) · [docs/BACKLOG.md](docs/BACKLOG.md)
