# Despliegue

> **Estado:** completo (Fase 12). Cubre el proyecto de Firebase, las credenciales, EAS Build y EAS Update, el build `preview` y la publicación en Google Play y en el App Store. Las decisiones están en ADR-0003, ADR-0007, ADR-0011 y ADR-0072.

## 1. Firebase (proyecto real)

1. Crea el proyecto en la consola de Firebase:
   - Plan **Blaze**, necesario para Cloud Functions y Cloud Scheduler.
   - Firestore y Storage en una ubicación europea, coherente con `europe-west1` (ADR-0007).
2. Activa Authentication → Email/contraseña.
3. Vincula el proyecto: `npx firebase login` y después `npx firebase use --add` (alias `prod`).
4. Registra una **app web** y copia su configuración en las variables `EXPO_PUBLIC_FIREBASE_*` (sección 2.2). En local, en `apps/mobile/.env` con `EXPO_PUBLIC_USE_EMULATOR=false`.
5. Registra una **app Android** con el mismo paquete que `APP_ANDROID_PACKAGE` (por defecto `com.futbolgestor.app`) y descarga su `google-services.json`: lo necesita el push en Android (sección 2.3).
6. Despliega, en este orden (los índices antes que las funciones que los usan):

```bash
npx firebase deploy --only firestore:rules,firestore:indexes,storage --project prod
npx firebase deploy --only functions --project prod   # predeploy: lint + build
```

### Cloud Functions

| Función                                                                                                                                                                | Tipo                                 | Qué hace                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------- |
| `notificarConvocatoria`, `notificarRespuesta`, `notificarEntrenamiento`, `notificarPartido`, `notificarGol`, `notificarEquipo`, `notificarSalud`, `notificarSolicitud` | Triggers de Firestore                | Bandeja y push de cada evento (§12, ADR-0059…0061)                           |
| `responderConvocatoria`, `recordarConvocatoria`, `ping`                                                                                                                | Callables                            | Respuesta desde la notificación, recordatorio manual y comprobación de salud |
| `recordatorios`                                                                                                                                                        | Programada, cada 15 minutos          | Convocatorias pendientes 24 h antes y bienestar 2 h antes y 1 h después      |
| `recibosPush`                                                                                                                                                          | Programada, cada 30 minutos          | Recibos de Expo y limpieza de tokens inválidos                               |
| `caducidadDocumentos`                                                                                                                                                  | Programada, cada día a las 09:00     | Documentos médicos que caducan en 30 días (ADR-0063)                         |
| `limpiezaHuerfanos`                                                                                                                                                    | Programada, los domingos a las 03:30 | Ficheros de documentos médicos sin metadatos o eliminados (ADR-0069)         |

- Todas en `europe-west1`, Node 24, con la zona horaria `Europe/Madrid` en las programadas.
- Al desplegar las programadas por primera vez, Firebase activa Cloud Scheduler y Pub/Sub.
- `firestore:indexes` incluye los índices de campo _collection group_ que usan los recordatorios y el aviso de caducidad.
- `EXPO_ACCESS_TOKEN` es opcional: solo hace falta si se activa la seguridad de push en EAS («Enhanced security for push notifications»). Va en `functions/.env.prod`, que no se versiona, o como secreto.
- La cuenta de servicio por defecto de las funciones ya tiene acceso al bucket de Storage (limpieza de huérfanos) y a Firestore.

## 2. App (EAS)

### 2.1 Preparación

```bash
cd apps/mobile
npx eas-cli login
npx eas-cli init            # crea el proyecto en EAS; copia su ID en EXPO_PUBLIC_EAS_PROJECT_ID
```

Con el ID del proyecto, `app.config.ts` activa EAS Update (`updates.url`) y el push obtiene su `projectId`.

### 2.2 Variables de entorno

Las `EXPO_PUBLIC_*` se incrustan en el bundle: no son secretos (la seguridad la dan las reglas), pero tampoco se versionan. En EAS se definen por entorno (`development`, `preview`, `production`; cada perfil de `eas.json` usa el suyo) en expo.dev → proyecto → _Environment variables_, o con `npx eas-cli env` (`--help` muestra los subcomandos):

| Variable                                                                                                                                                                                                                | Valor                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`, `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`, `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `EXPO_PUBLIC_FIREBASE_APP_ID` | Los de la app web de Firebase                                               |
| `EXPO_PUBLIC_USE_EMULATOR`                                                                                                                                                                                              | `false` (en `development` puede ser `true` con `EXPO_PUBLIC_EMULATOR_HOST`) |
| `EXPO_PUBLIC_EAS_PROJECT_ID`                                                                                                                                                                                            | El ID de `eas init`                                                         |
| `APP_ANDROID_PACKAGE`, `APP_IOS_BUNDLE_ID`                                                                                                                                                                              | Opcionales: los IDs nativos propios (ADR-0003)                              |
| `GOOGLE_SERVICES_JSON`                                                                                                                                                                                                  | Variable de tipo **fichero** con el `google-services.json`                  |

### 2.3 Credenciales

- **Android (firma):** EAS genera y guarda el keystore en el primer build (`npx eas-cli credentials` para verlo o subir uno propio). Con Google Play, activa _Play App Signing_.
- **Android (push, FCM V1):**
  - `google-services.json` en la variable `GOOGLE_SERVICES_JSON` de EAS, o en `apps/mobile/google-services.json` para builds locales (está en `.gitignore`). Sin él la app funciona, pero Android no obtiene token de push.
  - La clave de la cuenta de servicio de Firebase (consola → Configuración → Cuentas de servicio → «Generar nueva clave privada») se sube a EAS: `npx eas-cli credentials` → Android → _Google Service Account_ → _FCM V1_. No se versiona.
  - Si la API key del `google-services.json` tiene restricción de aplicación, usa el SHA-1 de la clave de firma de Play (no el de la de subida).
- **iOS:** cuenta de Apple Developer. EAS crea el certificado, el perfil y la clave APNs del push con `npx eas-cli credentials` (o en el primer build).

### 2.4 Perfiles (`apps/mobile/eas.json`)

| Perfil        | Uso                                                             | Salida                                         | Canal de EAS Update |
| ------------- | --------------------------------------------------------------- | ---------------------------------------------- | ------------------- |
| `development` | _Development build_ con `expo-dev-client` (push, biometría, QA) | APK / build interno                            | `development`       |
| `preview`     | Pruebas internas y QA en dispositivo                            | Android APK, distribución interna              | `preview`           |
| `production`  | Tiendas                                                         | AAB / IPA, `autoIncrement` del número de build | `production`        |

La versión de la app (`version` en `app.config.ts`) la decide el equipo; el número de build lo lleva EAS (`appVersionSource: remote`).

### 2.5 Build `preview` (Android)

```bash
cd apps/mobile
npx eas-cli build --profile preview --platform android
```

1. EAS compila en la nube con las variables del entorno `preview` y da un enlace y un QR.
2. En el móvil (Android 10 o superior), abre el enlace, descarga el APK e instálalo (hay que permitir «instalar apps desconocidas» al navegador). También: `adb install futbolgestor.apk`.
3. Comprueba el caso BU-01 de `docs/QA_MANUAL.md`: icono y splash, entrada, push si el build lleva `google-services.json` y que no se instala en Android 9.

Para un build local sin la nube: `npx eas-cli build --profile preview --platform android --local` (necesita el SDK de Android y Java 17+).

### 2.6 EAS Update (cambios solo de JavaScript)

- `runtimeVersion` sigue a la versión de la app (`policy: appVersion`). Un cambio que solo toca JS, estilos o textos se publica sin pasar por las tiendas:

```bash
npx eas-cli update --channel preview --message "Corrige el texto del aviso offline"
npx eas-cli update --channel production --message "..."
```

- Un cambio nativo (una dependencia nueva con código nativo, permisos o `app.config.ts`) exige **subir la versión** de la app y un build nuevo: así los builds antiguos no reciben un JS que no podrían ejecutar.
- La app busca actualizaciones al abrirse y las aplica en el siguiente arranque. Para volver atrás, se publica de nuevo la actualización anterior (`npx eas-cli update:republish`).

### 2.7 Google Play

1. Crea la app en Play Console (nombre, idioma por defecto español) y activa _Play App Signing_.
2. Rellena la ficha:
   - **Política de privacidad:** una URL pública con el texto definitivo del club. El de la app es provisional (BL-24).
   - **Seguridad de los datos:**
     - se recogen datos personales, de salud, fotos y documentos, y el identificador del dispositivo (push);
     - van cifrados en tránsito;
     - el usuario puede pedir que se borren (Perfil → «Eliminar cuenta»);
     - no se comparten con terceros ni se usan para publicidad.
   - **Clasificación de contenido** y **público objetivo:** la app la usan adultos (staff y familias) y jugadores de cualquier edad del club. Los datos de menores se registran con el consentimiento del tutor (§14).
3. El **primer AAB** se sube a mano a la pista de prueba interna: `npx eas-cli build --profile production --platform android` y descarga el `.aab` desde EAS.
4. Los siguientes, con `npx eas-cli submit --platform android --profile production`. Van a la pista **interna** como **borrador** (`eas.json` → `submit`) y necesitan la clave JSON de una cuenta de servicio de Google Cloud con acceso a Play Console. EAS la pide la primera vez y la guarda; no se versiona.
5. Promociona de interna a cerrada, abierta o producción desde Play Console cuando la QA en dispositivo (`docs/QA_MANUAL.md` → «Ejecución») esté completa.

### 2.8 App Store

```bash
npx eas-cli build --profile production --platform ios
npx eas-cli submit --platform ios --profile production
```

En App Store Connect: ficha, política de privacidad (URL), «Privacidad de la app» (mismos datos que en Google Play) y TestFlight antes de publicar. El texto del permiso de Face ID, la cámara y las fotos está en `apps/mobile/locales/`.

## 3. Lista de comprobación antes de publicar

- [ ] Reglas, índices y funciones desplegados en el proyecto real (sección 1).
- [ ] Variables de cada entorno de EAS y `google-services.json` (sección 2.2).
- [ ] IDs nativos definitivos (`APP_ANDROID_PACKAGE`, `APP_IOS_BUNDLE_ID`): no se pueden cambiar después de publicar.
- [ ] Icono, splash y textos legales definitivos del club (BL-24): `apps/mobile/assets/` y las claves `legal.*` de `apps/mobile/src/i18n/`.
- [ ] QA en dispositivo de `docs/QA_MANUAL.md` («Ejecución»).
- [ ] CI en verde en la rama que se publica.
