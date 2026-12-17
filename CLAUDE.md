# CLAUDE.md — Cuentas Póker

App para llevar la plata de las noches de póker entre amigos (mesa libre y torneos).
**Modelo v2: solo APK.** Todo vive en el celular del banquero (SQLite). Sin servidor,
sin Supabase, sin Vercel. La nube es la fase 3 y la blockchain la fase 2 (que requiere la 3).

Lee `docs/` antes de cambiar reglas. El orden de autoridad es:

1. `docs/03-REGLAS-DE-LIQUIDACION.md`: las reglas de plata y del reloj, con los casos de prueba.
2. `docs/07-DECISIONES-TECNICAS.md`: las decisiones técnicas (DT-xxx).
3. `docs/02-ARQUITECTURA-Y-STACK.md`: el modelo de datos y la arquitectura.
4. `docs/04-ROADMAP.md`: los hitos y sus criterios de aceptación.
5. `docs/06-DECISIONES-PENDIENTES.md`: las preguntas abiertas y su propuesta por defecto.

## Reglas que no se negocian

- Los montos son **pesos colombianos enteros** en todo el sistema. Nunca hay decimales ni `float` para plata. El tipo es `Pesos` (`number` entero, validado con `assertPesos`). Los porcentajes van en puntos básicos (10.000 = 100 %).
- **La liquidación y el reloj viven en `packages/core`** y deben pasar los casos de prueba de `docs/03`. **Si cambias una regla, primero cambia la prueba.**
- **Nada se borra.** Se rechaza o se anula con motivo, y queda en `audit_log`. SQLite lo impide con triggers: no hay `DELETE` y una partida cerrada no admite `UPDATE`.
- **Ningún movimiento se autoriza sin foto y sin la confirmación del jugador** (su PIN de 4 dígitos en el celular del banquero). Un jugador con movimientos sin autorizar queda **BLOQUEADO**. **Única excepción: la mesa sencilla** (jugadores por número, solo esa noche), donde el banquero autoriza al registrar, sin foto ni PIN (decisión del dueño, `docs/03`).
- La interfaz está en **español de Colombia**, pensada para el celular y para usarla rápido en la mesa. El diseño (colores de marca rojo, negro y verde, tipografía, piezas y movimiento) está en `DESIGN.md`.
- **Las llaves y los secretos van solo en los secretos de GitHub** (por ejemplo, el keystore de firma del APK). Nunca van en el código, el APK ni el repo. El APK se compila y firma solo en la CI (`android.yml`, DT-011); este entorno no tiene el SDK de Android.
- La fase 2 (blockchain) no se construye hasta que el dueño lo diga. En la fase 1 solo se calcula la huella SHA-256 de cada partida cerrada (formato v1 congelado, ver DT-006 en `docs/07`).

## Pregúntale al dueño antes de

- Crear cuentas o proyectos en cualquier servicio.
- Hacer cualquier cosa que cueste plata.
- Publicar un Release del APK. (El pre-release `prueba`, que la CI reemplaza con cada APK de prueba, ya está aprobado.)
- Hacer cualquier acción en blockchain.

Las preguntas de `docs/06` se hacen cuando el hito las necesita. Si no hay respuesta, se usa la propuesta por defecto y se anota en el PR.

## Stack

| Capa                 | Herramienta                                                                       |
| -------------------- | --------------------------------------------------------------------------------- |
| Lenguaje             | TypeScript 6 estricto (`tsconfig.base.json`)                                      |
| Monorepo             | pnpm 10 workspaces, Node 24 LTS (`.nvmrc`)                                        |
| Pruebas              | Vitest 5 (proyectos por paquete), `@vitest/coverage-v8`, fast-check (propiedades) |
| Calidad              | ESLint 10 (`strictTypeChecked`), Prettier 3                                       |
| Hash                 | `@noble/hashes` (SHA-256, PBKDF2)                                                 |
| App (desde H1)       | React + Vite + Tailwind, Capacitor (Android), `@capacitor-community/sqlite`       |
| SQL en pruebas y web | sql.js                                                                            |
| E2E (desde H2)       | Playwright                                                                        |
| CI                   | GitHub Actions; el APK se publica en GitHub Releases (siempre se pregunta antes)  |

## Estructura

```
packages/core            Reglas puras: plata, liquidación, cuentas, reloj, ciegas, huella. Sin E/S.
packages/application     Casos de uso, puertos (repositorios, reloj, ids, PIN) y adaptadores puros.
packages/storage-sqlite  Repositorios SQLite, migraciones, triggers y respaldo.
apps/app                 React + Capacitor: pantallas, alarmas y la cámara. `src/screens/` son las pantallas,
                         `src/ui.tsx` las piezas compartidas, `src/brand.tsx` el logo, la entrada y los íconos,
                         `src/services.ts` arma las dependencias y `src/messages.ts` traduce los errores. `src/native/` es lo único que toca los plugins;
                         `src/contacts.ts` es el selector de contactos (en la web no hay) y `src/backups.ts` el
                         respaldo (automático, manual y restaurar; DT-014). `src/back-button.ts` (Atrás de
                         Android), `src/screen-change.ts` (scroll y doble toque) y `src/hand-over-mode.tsx`
                         (sin pestañas con el celular en manos del jugador) van en DT-015.
                         `src/keep-awake.ts` mantiene la pantalla encendida con una mesa abierta (DT-016).
                         `src/blind-alarms.ts` y `src/screens/clock-screen.tsx` son el reloj de ciegas (DT-018).
                         `src/motion-tokens.ts` (springs y curvas) y `src/haptics.ts` (vibración) van en DT-019.
                         `android/` es el proyecto nativo (`cap sync` copia la web y los plugins); el código propio
                         en Java está en `android/app/src/main/java/co/cuentaspoker/app/` (canal de alarmas y
                         `ContactPickerPlugin`, DT-013).
docs/                    La especificación (01–07). Se mantiene al día con el código.
DESIGN.md, .design/      El sistema de diseño, y las referencias, direcciones y capturas de antes y después.
```

Las dependencias van en un solo sentido: `core` ← `application` ← `storage-sqlite` ← `apps/app`.
ESLint lo impone con `no-restricted-imports` (ver `eslint.config.js`).

`core` es puro y determinista. No usa `Date.now()`, `new Date()` sin argumentos, `Math.random` ni WebCrypto: la hora y los bytes aleatorios llegan como parámetros.

## Convenciones

- El código (identificadores, tipos, nombres de archivo) va en inglés. La interfaz, la documentación, los comentarios que explican una regla del negocio y los mensajes de commit van en español.
- **Errores (DT-004):** los errores del negocio se devuelven como `Result<T, DomainError | AppError>`, con un `code` estable. Los errores de programación (una invariante rota) se lanzan con `throw`.
- Cada caso de uso corre en una transacción (`UnitOfWork.run`): valida antes de escribir y deja su rastro en `audit_log`. Un error del negocio igual confirma la transacción (por ejemplo, para guardar los intentos fallidos de PIN). Solo una excepción la deshace.
- Los ids son UUIDv7 y las fechas, ISO UTC. El ranking agrupa por la fecha local de America/Bogota (DT-005).
- El PIN nunca se guarda ni se audita en claro: se guarda como PBKDF2-SHA256 con sal. En la app se calcula con WebCrypto (`WebCryptoPinHasher`), que da el mismo resultado que el de `@noble/hashes`.
- Las pantallas usan los tokens de `src/index.css` (`ink`, `chip`, `felt`, `ivory`), no los colores de Tailwind por defecto.
- Las pantallas llaman a los casos de uso con `useDeps()` y muestran los errores con `messageFor`. En la web la base vive en memoria (sql.js); en el celular, en la base nativa `cuentas_poker`.
- Las pruebas van junto al código (`*.test.ts`). Los ayudantes de prueba van en `src/testing/` y no cuentan para la cobertura.
- **Cobertura mínima:** `core` 100 %; `application` y `storage-sqlite` 90 %.
- **Niveles de prueba:**
  - Unitarias: `core`, y `application` contra repositorios en memoria.
  - De integración: los mismos casos de uso contra SQLite real (sql.js), más la suite de contrato del driver y las pruebas de triggers.
  - E2E con Playwright desde H2.

## Comandos

```bash
pnpm install --frozen-lockfile
pnpm check          # format:check + lint + typecheck + pruebas con cobertura + build (lo mismo que la CI)
pnpm test           # solo las pruebas
pnpm vitest run --project core  # un paquete (core, application, storage-sqlite, app)
pnpm format         # aplica Prettier
pnpm dev            # la app en el navegador (http://localhost:5173), con sql.js
pnpm --filter @poker/app exec cap sync android  # copia la web y los plugins al proyecto Android
```

## Flujo de trabajo

- Se trabaja en ramas `hN/<n>-<tema>` y se abre un PR por hito o por bloque grande. El PR dice qué se hizo, cómo probarlo y qué decisiones por defecto se tomaron.
- Los PR de un mismo hito se apilan: cada rama sale de la anterior.
- Commits pequeños con Conventional Commits en español (`feat(core): …`, `test(application): …`, `docs: …`).
- No se empieza un hito sin cumplir el criterio de aceptación del anterior (`docs/04`).
- Al terminar cada hito se da un resumen corto: qué quedó, cómo se prueba y qué sigue.
- Este archivo se mantiene al día cuando cambie el stack, la estructura o una convención.
