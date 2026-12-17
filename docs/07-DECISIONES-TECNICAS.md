# 07 — Decisiones técnicas (registro)

Cada decisión tiene número, fecha, contexto y consecuencia. Una decisión no se borra: si cambia, se
agrega una nueva que la reemplaza.

## DT-001 — Modelo solo APK (2026-12-17)

**Contexto.** La arquitectura original (Supabase + Vercel) exigía cuentas, servidor y mantenimiento para
un grupo de amigos. **Decisión del dueño:** un APK autónomo en el celular del banquero, con SQLite. La
nube pasa a la fase 3. **Consecuencia:** el jugador confirma con PIN en el celular del banquero; ver la
tabla de cambios en `01`.

## DT-002 — Fronteras de paquetes (2026-12-17)

`core` (reglas puras) ← `application` (casos de uso + puertos) ← `storage-sqlite` (adaptadores de base)
← `apps/app` (UI + adaptadores de plataforma). Las flechas van hacia lo que se importa. `core` y
`application` no conocen SQLite, Capacitor ni React; en la fase 3 se reutilizan en el servidor.
ESLint prohíbe las importaciones en el sentido contrario.

## DT-003 — Dinero (2026-12-17)

`Pesos` es un `number` entero seguro (`Number.isSafeInteger`) con marca de tipo; se valida en cada
borde. Los productos intermedios de los repartos usan `BigInt`. Nunca `float` para plata. El formato
`$1.250.000` lo hace una función propia (no depende del `Intl` del celular). Los porcentajes de premios
van en puntos básicos (10.000 = 100 %).

## DT-004 — Modelo de errores (2026-12-17)

- **Errores de negocio esperables** (PIN incorrecto, % que no suman 100, autorizar sin foto): el caso de
  uso devuelve `Result<T, ErrorDeDominio>` con un `codigo` estable; la UI traduce el código a español.
- **Errores de programación** (invariante roto, como un cuadre que no da): se lanza una excepción. Nunca
  se atrapa para seguir adelante.

## DT-005 — Tiempo y zona horaria (2026-12-17)

Fechas guardadas como milisegundos UTC. El tiempo entra por el puerto `Clock` (inyectable en pruebas).
Las agrupaciones por día, mes o año (ranking) usan la **fecha de inicio de la partida en hora de
Colombia** (`America/Bogota`, UTC−5, sin horario de verano): una noche que cruza la medianoche cuenta
en el día en que empezó.

## DT-006 — Ids y huella (2026-12-17)

Ids **UUIDv7** generados en el celular, para que la huella no cambie al migrar a la nube. Hash con
`@noble/hashes` (SHA-256 síncrono, igual en todas las plataformas).

### Formato congelado de la huella, versión 1

```
huella = hex(SHA-256(UTF-8(canonico(documento))))
canonico: JSON sin espacios; claves de objetos ordenadas por código UTF-16; arreglos en el orden dado;
          solo enteros seguros (no decimales, no NaN); sin undefined; fechas como texto ISO 8601 UTC
          con milisegundos ("2026-12-17T03:04:05.000Z").
documento = {
  "v": 1,
  "session": { id, type, settings…, createdAt, closedAt },
  "players": [ { id, seat, finalChips|place, leftAt } ]        ordenados por seat
  "transactions": [ { id, playerId, kind, amount, chips, method, photoSha256, status,
                      createdAt, confirmedAt, authorizedAt, rejectedAt, voidedAt, reason } ] por createdAt, id
  "expenses": [ { id, description, amount, paidBy, method, photoSha256, sharedBy: [ids] } ] por createdAt, id
  "payouts": [ { id, to, amount, method, paidAt } ]             por id
  "debts": [ { id, playerId, amount } ]                         por id
}
```

Cambiar el formato exige `"v": 2` y conservar la función de la versión 1 para verificar partidas viejas.
Los nombres exactos de los campos quedan definidos en `packages/core/src/ledger` y sus pruebas incluyen
un **vector fijo** (documento → huella esperada) que no puede cambiar.

## DT-007 — Integridad en SQLite (2026-12-17)

Ver `02`, "Integridad". Se descarta un `audit_log` encadenado con hashes: el dueño del celular podría
reescribir toda la cadena, así que no aporta evidencia real. La evidencia externa es la huella enviada
a los jugadores por WhatsApp (y en la fase 2, la blockchain).

## DT-008 — Pruebas (2026-12-17)

- Vitest en todos los paquetes. Umbrales de cobertura en CI: `core` 100 % (líneas, ramas, funciones),
  `application` y `storage-sqlite` ≥ 90 %. En `apps/app` se prueban hooks y lógica de presentación; los
  flujos completos se prueban con Playwright.
- Pruebas de propiedades (fast-check) para el reparto y la liquidación: la suma siempre cuadra.
- Los casos de `03` son pruebas con nombre propio. Si cambia una regla, primero cambia la prueba.
- `storage-sqlite` se prueba contra SQLite real (sql.js), con una **suite de contrato** del `SqlDriver`
  que en H1 corre también en el celular.
- Cada migración nueva trae una prueba que parte de una base de la versión anterior.

## DT-009 — Herramientas (2026-12-17)

Node 24 LTS (Capacitor 9 lo exige; antes era 22), pnpm 10 (fijados en `package.json` y `.nvmrc`). TypeScript 6.0: typescript-eslint 8 aún no
soporta TypeScript 7. ESLint `strictTypeChecked`. Dependabot semanal agrupado.

## DT-010 — Respuesta a la revisión adversarial del plan (2026-12-17)

Un agente revisor atacó el plan. Lo que se adoptó:

| Hallazgo | Decisión |
|---|---|
| Las alarmas no suenan tras el primer cambio con pantalla apagada | Programar todas las alarmas restantes; `USE_EXACT_ALARM`, `POST_NOTIFICATIONS`; pantalla encendida + sonido como vía principal; prueba en celular real en H1 |
| Pérdida de datos (un solo celular, llave de firma) | Llave de release única antes del primer celular real; respaldo automático al finalizar; respaldo en H2 |
| Triggers vs. deudas pagadas y restaurar | `debt_payments` de solo inserción; restaurar reemplaza el archivo de la base |
| Requisitos recortados sin decirlo | Tabla de cambios en `01`; se agrega **anular** movimientos autorizados |
| Gastos de quien ya se fue | Cada gasto guarda quiénes lo comparten; decisión de negocio en `06` #13 |
| Regla 8 ambigua | Movimiento neto de la noche por cuenta; caso 4 en `03` |
| Desempates y desbordes | Orden de asiento / mejor puesto; puntos básicos; `BigInt` |
| Semántica del reloj | Reglas formales en `03` |
| Casos de uso dentro de storage | Paquete `application` con puertos |
| Diferencias entre drivers SQLite | Suite de contrato, mutex, `foreign_keys = ON`; sql.js también en web |
| SHA-256 en `core` "sin dependencias" | `@noble/hashes` |
| Continuidad de la huella | UUIDv7, `"v": 1`, vector fijo; huella en el resumen de WhatsApp |
| Construir UI antes de probar lo nativo | Nuevo H1: esqueleto APK en celular real |
| Caso 2 no prueba el ranking | Compras por jugador en `03` |
| Otros | `.nvmrc`, modelo de errores, zona horaria, ADRs, Dependabot |

Lo que se ajustó o descartó: `audit_log` encadenado (ver DT-007); la cobertura de `apps/app` no tiene
umbral numérico (DT-008); se mantiene `exactOptionalPropertyTypes`.

## DT-011 — El APK (H1) (2026-12-17)

| Tema | Decisión |
|---|---|
| Node | **Node 24 LTS**: la CLI de Capacitor 9 lo exige. |
| Capacitor | 9.2.0, con `@capacitor-community/sqlite` 9.0.0, `camera` 9.0.1, `filesystem` 9.0.0 y `local-notifications` 9.0.0, todos fijados. `appId` `co.cuentaspoker.app`, que no cambia nunca. |
| SDK | `minSdk` 26 (Android 8), `compileSdk`/`targetSdk` 37. |
| Firma | Llave RSA 4096 (PKCS12, alias `cuentas-poker`), creada una sola vez. Vive en 4 secretos del repo (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) y el dueño guarda una copia. `build.gradle` la lee de variables de entorno. `.gitignore` excluye `*.jks` y `*.keystore`. |
| CI del APK | `android.yml` compila, firma, verifica con `apksigner` y sube el APK como artefacto (30 días). `versionCode` es el número de corrida, así cada APK actualiza al anterior. **No publica Releases.** |
| Driver nativo | `CapacitorSqliteDriver` pasa siempre `transaction = false` al plugin, porque las transacciones son de `UnitOfWork`. Los guiones se parten con `splitSqlStatements` antes de llegar al plugin, porque su heurística daña los triggers de varias líneas y lo que siga a `--`. Se niega a mandar un texto con `--` o un salto de línea. |
| Bases del autodiagnóstico | Cada chequeo usa una base nueva con nombre único y se borra al final. Nunca toca la base de la plata. |
| APK de prueba | Mientras no estén los secretos, `android.yml` sube un APK de **prueba** firmado con la llave de desarrollo (guardada en la caché de Actions, no en el repo) para que cada versión de prueba actualice a la anterior. Para pasar al APK de release hay que desinstalar el de prueba. |
| Foto | Se guarda en la carpeta privada de la app (`Directory.Data`), con su SHA-256 como nombre. Se vuelve a leer y se compara la huella. No va a la galería. |
| Alarmas | Canal `alarmas_torneo_v1`, creado en `MainActivity.java` (no desde JS): importancia alta, **volumen de alarma** (`USAGE_ALARM`), sonido propio `res/raw/alarma_torneo.wav` de ~6 s (se genera con `resources/alarma-torneo.py`), vibración y visible con la pantalla bloqueada. Motivo: en la prueba real el canal del plugin sonaba con el volumen de notificaciones y un sonido corto, muy bajito para la mesa. Si el sonido cambia, el id sube de versión (Android no deja cambiar el sonido de un canal ya creado). `USE_EXACT_ALARM` y `allowWhileIdle`. **Para H4:** que la alarma repita hasta apagarla (pantalla completa o `FLAG_INSISTENT`) y, en Doze profundo, `allowWhileIdle` suena como máximo una vez cada ~9 min: evaluar `setAlarmClock` o un servicio en primer plano. |
| Respaldo de Android | `allowBackup="false"`: la base no se copia sola a la nube de Google. El respaldo propio llega en H2. |
| Minificación | Apagada en H1, para no arriesgar la reflexión de los plugins. |

## DT-012 — Los gastos no van en la app (2026-12-17)

El dueño decidió que los gastos de comida y trago se manejan por fuera (`06` #13). Ya estaban programados
en H0 hasta el fondo: reglas de `03`, liquidación, cuadre por cuenta, tablas `expenses` y
`expense_shares`, y el campo `expenses` de la huella v1, que está congelada (DT-006).

Decisión: **se quitan de la app, no del motor.** No hay pantalla ni caso de uso expuesto para registrar
gastos, y la liquidación siempre recibe la lista vacía. Con la lista vacía, `neto = premio` y la huella
lleva `"expenses": []`, así que el formato v1 no cambia. Es reversible: activarlos es solo construir la
pantalla. Quitarlos del todo obligaría a cambiar la huella congelada y las reglas probadas, sin beneficio
para el usuario.

## DT-013 — Buscar al jugador en los contactos del celular (2026-12-17)

El dueño pidió tomar el nombre (y el celular) de los contactos para no escribirlos.

Decisión: un **plugin propio de la app** (`ContactPickerPlugin.java`, registrado en `MainActivity`) que
abre el selector de contactos del sistema (`ACTION_PICK` sobre los teléfonos) y devuelve el nombre y el
número del contacto escogido. La app **no pide `READ_CONTACTS`**: Android le deja leer solo el contacto
que el banquero escogió, y nunca ve la libreta completa. Nada se guarda hasta que el banquero confirma
el formulario. En la web no hay contactos y el botón no aparece; escribir a mano sigue igual.

Se descartó `@capacitor-community/contacts`: lee la libreta completa con permiso, más de lo que hace falta,
y es una dependencia más que mantener al día con Capacitor.

La app limpia el celular que trae la libreta (solo dígitos y el `+` del indicativo) para el WhatsApp.

## DT-014 — Respaldo y cómo no perder los datos (2026-12-17)

La revisión de QA (`docs/qa/2026-12-17-revision.md`) mostró que todo se perdía si se desinstalaba la app,
se tocaba "Borrar datos" en Android, se pasaba del APK de prueba al de release o se perdía el celular. Se
adelanta el respaldo de H2.5:

| Pieza | Decisión |
|---|---|
| Formato | JSON con todas las tablas, versión del esquema y huella SHA-256 de las filas (`storage-sqlite/src/backup.ts`). Lleva los PIN como están guardados (PBKDF2 con sal), nunca en claro. |
| Automático | Al abrir la app, cada 2 minutos y al irse al fondo, **si algo cambió** (cuenta y hora del último `audit_log`). Va a `Documentos/CuentasPoker/respaldo-automatico-<instalación>.json`, una carpeta pública que **sobrevive a la desinstalación**. Lleva el id de la instalación porque Android no deja sobrescribir el archivo de una instalación anterior. Si falla, Ajustes lo dice. |
| Manual | "Guardar un respaldo ahora" en Ajustes: `respaldo-AAAA-MM-DD-HHmm.json`, para mandarlo por WhatsApp o al computador. En la web es una descarga. |
| Restaurar | Desde la primera pantalla ("¿Vienes de otro celular?") o en Ajustes, escogiendo el archivo. Solo en una base sin jugadores ni partidas; todo o nada. Después se entra con el PIN de banquero del respaldo. |
| Android | `hasFragileUserData` (al desinstalar, Android pregunta si conservar los datos) y `manageSpaceActivity` ("Borrar datos" abre una advertencia en vez de borrar). `WRITE_EXTERNAL_STORAGE` solo hasta Android 9 y `requestLegacyExternalStorage` para Android 10. |
| Llave de prueba | Sigue en la caché de Actions, pero un trabajo semanal (desde `main`) la usa para que GitHub no la bote, y la CI avisa en el pre-release si la llave es nueva (ese APK no actualiza al instalado). La solución de fondo es la llave de release en los secretos, antes de Google Play. |
| CI | El pre-release `prueba` se publica en un trabajo aparte, de a uno en todo el repo (`concurrency: prueba-release`). |

Riesgo aceptado: el archivo está en una carpeta pública del celular, sin cifrar. Lo puede leer una app con
permiso de archivos. Los PIN van con PBKDF2, pero un PIN de 4 dígitos se puede adivinar con el archivo en la
mano. Cifrar el respaldo con una clave aparte queda para la nube (fase 3).


## DT-015 — Atrás de Android, doble toque y scroll entre pantallas (2026-12-17)

La revisión de QA (puntos 12 a 14) mostró que Atrás cerraba la app, incluso con el jugador en medio del
PIN, que un doble toque anotaba o sentaba dos veces, y que cada pantalla abría con el scroll de la
anterior.

| Pieza | Decisión |
|---|---|
| Atrás | `@capacitor/app` escucha el botón (`src/native/android-back-button.ts`). Cada pantalla dice qué hace Atrás con `useBackHandler(nivel, acción)` (`src/back-button.ts`); gana el nivel más hondo a la vista: app < pestaña < mesa < movimiento < celular del jugador. Los niveles son explícitos porque React monta los hijos antes que los padres. Si nadie lo atiende, la app se **minimiza**, no se cierra. Con el celular en manos del jugador, Atrás no hace nada. |
| Cambio de pantalla | `useScreenChange` (`src/screen-change.ts`): la pantalla nueva abre arriba y, por 350 ms, `Button` ignora los toques (el segundo toque de un doble toque caería en el botón nuevo). En las pruebas la espera es cero. |
| Ocupado | `runBusy` (`src/ui.tsx`) deja el botón ocupado mientras corre la acción y siempre lo suelta, aunque falle. "Sentar a otro jugador" queda ocupado mientras sienta, para no sentar a dos. |
| Campos de números | Una coma o un signo menos no se tragan: el campo deja el valor anterior y lo explica. |

## DT-016 — La mesa más clara (2026-12-17)

La revisión de QA (puntos 20 a 27) mostró que la mesa no decía cuánto había por cada medio, que la
mesa ovalada se rompía con muchos jugadores o montos grandes, y que la app se apagaba en plena noche.

| Pieza | Decisión |
|---|---|
| Cuadre en vivo | La mesa muestra "Cuadre de esta noche" con `reconcileAccounts` de `core`: cuánto entró por cada medio y cuántas fichas hay en juego. |
| Medio de pago | Los medios van directo en la ficha del jugador, y debajo de cada uno sale la cuenta (Nequi, Daviplata o banco) de Ajustes. |
| Mesa ovalada | El tamaño de los puestos y del pozo se ajusta al número de jugadores y de dígitos; en pantallas bajas (la de afuera del Flip, horizontal) el óvalo es más compacto. |
| Accesibilidad | Al cambiar de panel el foco va al título (`focusTitle`). Los avisos salen en un `Toast` de 6 s que no empuja la lista. Los textos usan `rem` y crecen con la fuente del sistema. "Rechazar" se ve como peligroso. |
| Menos toques | Al cambiar de pestaña se vuelve a la mesa abierta. El splash completo sale solo la primera vez (después, 700 ms). |
| Pantalla encendida | `@capacitor-community/keep-awake` (`src/native/android-keep-awake.ts`) mientras hay una mesa abierta; `src/keep-awake.ts` lo envuelve y en la web no hace nada. |
| Diagnóstico | Ya no es una pestaña: se abre desde Ajustes con "Revisar el celular" y habla en español normal. |

## DT-017 — Listo para Google Play (2026-12-17)

La revisión de QA (puntos 28 a 31) mostró lo que Google Play iba a rechazar o a pedir.

| Pieza | Decisión |
|---|---|
| Alarmas exactas | Se quita `USE_EXACT_ALARM` (Play lo deja solo a despertadores y calendarios) y queda `SCHEDULE_EXACT_ALARM` en todas las versiones. Desde Android 14 ese permiso viene apagado: "Revisar el celular" dice si falta y abre la pantalla de Android para darlo. Sin él, la alarma suena, pero puede llegar tarde. |
| `versionCode` | Minutos desde 2026-01-01 UTC, calculado en la CI. Siempre crece, en cualquier rama, y no depende del número de corrida. Es mayor que los números de corrida de antes, así que el APK nuevo actualiza al instalado. |
| AAB | Con la llave de release, la CI compila también el AAB (`bundleRelease`), que es lo que se sube a Play. |
| APK de prueba | Es un release firmado con la llave de desarrollo: ya no es depurable y sigue actualizando al instalado (misma llave). |
| Tamaño | El APK no lleva los sourcemaps ni el wasm de sql.js (`ignoreAssetsPattern`); la web sí. La CI verifica que el APK no sea depurable y que no los lleve. |
| Privacidad | `docs/PRIVACIDAD.md`. Como el repo es público, su link de GitHub sirve como URL de la política en la ficha de Play. |

Queda para el dueño: la llave de release en los secretos de GitHub, la cuenta de Google Play
(cuesta plata: se pregunta antes) y el correo de contacto de la ficha.

## DT-018 — Reloj de ciegas en la mesa (2026-12-17)

El dueño pidió adelantar H4 y tenerlo también en la mesa sencilla.

| Pieza | Decisión |
|---|---|
| Datos | Tabla `session_clocks` (migración 3): un reloj por partida con el ancla de `docs/03` (estado, nivel ancla, inicio ancla, pausado desde), la copia de los niveles en JSON y el aviso previo en segundos. No se borra y con la partida cerrada no cambia (triggers). Va en el respaldo; un respaldo de antes la trae vacía. |
| Casos de uso | `configureClock` (deja el reloj sin arrancar; si ya corría, vuelve a empezar) y `runClock` (arrancar, pausar, seguir, saltar, volver, ajustar). Ambos exigen la partida abierta y quedan en `audit_log` como `clock.*`. |
| Propuesta | `generateBlindStructure` de `core` con lo de `docs/06` #8. La ciega grande inicial es 1/100 de las fichas de la entrada (100 ciegas grandes por jugador). Cada fila se puede editar (pequeña, grande, ante, minutos), quitar o agregar, también descansos. |
| Pantalla | Arriba de la mesa, el reloj en pequeño; al tocarlo, en grande (`screens/clock-screen.tsx`). La pantalla sigue encendida con la mesa abierta (DT-016). Si la hora del sistema salta más de 5 s frente a `performance.now()`, avisa. |
| Alarmas | `src/blind-alarms.ts` arma los textos con `upcomingAlarms` de `core`; `src/native/android-blind-alarms.ts` cancela las anteriores (ids 7000+) y programa todas las que faltan en cada cambio, con el canal de alarma (DT-010). Pausado o sin arrancar, no queda ninguna. Sin permiso de alarmas exactas se programan inexactas y la pantalla ofrece "Permitir alarmas a tiempo" (DT-017). |
| Límites | Las alarmas son de un solo reloj a la vez (el último que se tocó). La alarma suena una vez; que repita hasta apagarla queda pendiente (DT-010). Las plantillas guardadas (`blind_structures`) quedan pendientes. |


## DT-019 — Botones ficha, movimiento y vibración (2026-12-17)

Pedido del dueño: "una super mejora en UI/UX, animaciones y botones hermosos". Detalle en `DESIGN.md`
y `.design/decisiones.md`.

| Pieza | Decisión |
|---|---|
| Botones | CSS puro (`.btn-chip` en `index.css`): canto y cara, presión con `transform`. Sin JavaScript por toque, para que el WebView no tire cuadros. |
| Movimiento | `motion` (ya estaba). Los paneles de la mesa solo animan la entrada: sin `AnimatePresence` de salida, nunca hay dos pantallas a la vez (las pruebas y TalkBack ven una sola). Los tokens van en `src/motion-tokens.ts`. |
| Vibración | `@capacitor/haptics` 9.0.0 (compatible con Capacitor 9). `src/haptics.ts` no hace nada en la web y limita a una cada 50 ms; `main.tsx` registra `src/native/android-haptics.ts` en el celular. |
| Alarma de prueba | `BlindAlarms.test()` programa una sola alarma a 5 s con el id 7999, fuera de los del reloj (7000–7119): no toca las que ya estaban. |
| Pausa desde la mesa | La tarjeta del reloj llama a `runClock` y vuelve a programar las alarmas, igual que la pantalla del reloj. |
