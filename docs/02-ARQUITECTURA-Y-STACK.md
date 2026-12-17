# 02 — Arquitectura y tech stack (v2: solo APK)

> **v2.** El dueño aprobó cambiar la arquitectura original (Supabase + Vercel) por un **APK autónomo, sin
> servidor**. La nube pasa a una **fase 3**. La versión original de este documento está en el historial
> de git. Los requisitos de `01` que cambian por esto están en `01`, sección "Cambios por el modelo solo
> APK". Las decisiones técnicas y su porqué están en `07-DECISIONES-TECNICAS.md`.

## Decisión en una línea

Un monorepo en **TypeScript**: una app **React + Vite** empaquetada como **APK con Capacitor** que corre
solo en el celular del banquero, con **SQLite** local. La lógica de negocio vive en paquetes sin
dependencias de plataforma, para poder llevarla tal cual a un servidor en la fase 3.

## Tech stack

| Capa | Elección | Por qué |
|---|---|---|
| Lenguaje | TypeScript 6.0 (estricto) en todo el proyecto | Un solo lenguaje; typescript-eslint aún no soporta TS 7 |
| Repositorio | Monorepo con **pnpm workspaces** | Paquetes con fronteras claras y probados por separado |
| Interfaz | **React + Vite**, **Tailwind** | Rápido de construir, pensado para celular |
| Formularios y rutas | **React Router**, **react-hook-form + zod** | Validación declarativa sin código de más |
| APK Android | **Capacitor** + `@capacitor/camera`, `@capacitor/filesystem`, `@capacitor/local-notifications`, `@capacitor/share`, `@capacitor-community/keep-awake` | La misma app web convertida en APK real |
| Base de datos | **SQLite** en el celular con `@capacitor-community/sqlite` | Transacciones, `CHECK`, triggers y llaves foráneas |
| Base en web / pruebas | **sql.js** (SQLite compilado a WebAssembly) detrás de la misma interfaz | Desarrollo en el navegador y pruebas en Node con SQLite real |
| Hash | **@noble/hashes** (SHA-256 síncrono, sin dependencias, auditado) | Igual en el celular, el navegador, Node y, más adelante, el servidor |
| Ids | **UUIDv7** generados en el celular | Estables al migrar a la nube: la huella no cambia |
| Pruebas | **Vitest** (+ **fast-check** para propiedades), **Testing Library**, **Playwright** | La liquidación debe cuadrar al peso |
| CI/CD | **GitHub Actions** | Pruebas, compilación y firma del APK |
| Distribución | **GitHub Releases** (con permiso del dueño en cada publicación) | Se instala desde un link, sin Play Store |

Costo: **$0**. No hay cuentas ni proyectos en la nube.

## Arquitectura

```mermaid
flowchart TB
  subgraph APK["APK del banquero (un solo celular)"]
    UI["apps/app<br/>React: pantallas y hooks"]
    PLAT["Adaptadores de plataforma<br/>cámara, archivos, alarmas, compartir"]
    APP["packages/application<br/>casos de uso + puertos"]
    STO["packages/storage-sqlite<br/>esquema, migraciones, repositorios"]
    CORE["packages/core<br/>reglas puras: plata, liquidación,<br/>reloj, estados, huella"]
    DB[("SQLite")]
    FS[("Fotos en almacenamiento<br/>privado de la app")]
  end
  UI --> APP
  UI --> PLAT
  APP --> CORE
  STO --> APP
  STO --> DB
  PLAT --> FS
```

Dependencias en **una sola dirección**:

| Paquete | Qué contiene | Puede importar |
|---|---|---|
| `packages/core` | Reglas puras y deterministas: `Pesos`, reparto por residuo mayor, liquidación (mesa libre, torneo, gastos, netos, resultado, cuadre), cuadre por cuenta, máquina de estados de movimientos y de partidas, reloj de ciegas, generador de ciegas, JSON canónico y huella SHA-256. Sin `Date.now`, sin aleatoriedad, sin E/S | solo `@noble/hashes` |
| `packages/application` | Casos de uso (registrar movimiento, confirmar con PIN, autorizar, rechazar, anular, gastos, cerrar, liquidar, pagar, finalizar, deudas, respaldo) y los **puertos** que necesitan: repositorios, `Clock`, `IdGenerator`, `PinHasher`, `PhotoStore`, `UnitOfWork`. Cada caso de uso escribe en `audit_log` | `core` |
| `packages/storage-sqlite` | Interfaz `SqlDriver`, adaptadores (Capacitor SQLite y sql.js), migraciones versionadas, repositorios que implementan los puertos de `application` | `application`, `core` |
| `apps/app` | Pantallas, hooks, textos en español, adaptadores de plataforma (cámara, archivos, notificaciones, compartir) | todos los anteriores |

En la fase 3, `core` y `application` se reutilizan en el servidor; solo cambian los adaptadores.

## Estructura del repositorio

```
/
├─ apps/
│  └─ app/                 React + Vite + Capacitor
│     ├─ android/          proyecto Android (desde H1)
│     └─ src/
├─ packages/
│  ├─ core/
│  ├─ application/
│  └─ storage-sqlite/
├─ docs/
├─ .github/workflows/      ci.yml, android.yml
└─ CLAUDE.md
```

## Modelo de datos

Montos en **pesos enteros** (`INTEGER`). Fechas en milisegundos UTC (`INTEGER`). Ids **UUIDv7** (`TEXT`).
**Nada se borra.**

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `settings` | Configuración de la banca | nombre de la casa, cuota por defecto, valor de ficha por defecto, cuentas Nequi/Daviplata/banco, hash del PIN del banquero |
| `players` | Jugadores del grupo | nombre, teléfono, hash y sal del PIN, intentos fallidos, activo |
| `blind_structures` | Plantillas de ciegas (pendiente: por ahora cada mesa trae la propuesta automática) | nombre, niveles (JSON) |
| `sessions` | Cada partida | tipo, valores y fichas de entrada/recompra/add-on, cuota de la casa, % de premios (puntos básicos), periodos de recompra/add-on abiertos, estado (`open`, `settling`, `closed`), huella, fechas |
| `session_players` | Quién juega | partida, jugador, orden de asiento, fichas finales o puesto, salió (fecha) |
| `session_clocks` | Reloj de ciegas, uno por partida (migración 3, DT-018) | niveles (copia, JSON), estado, nivel ancla, inicio ancla, pausado desde, aviso previo (segundos) |
| `transactions` | Entradas, recompras, add-ons | partida, jugador, tipo, monto, fichas, medio, foto (ruta + SHA-256), creado (fecha), confirmado por el jugador (fecha), autorizado, rechazado o anulado (fecha y motivo) |
| `expenses` | Gastos | partida, descripción, monto, pagado por (jugador o banca), medio, foto opcional |
| `expense_shares` | Quiénes comparten cada gasto | gasto, jugador |
| `payouts` | Pagos del cierre | partida, a quién (jugador o casa), monto (positivo: banca paga; negativo: jugador paga), medio, foto, pagado (fecha) |
| `debts` | Deudas entre noches | jugador, monto (mismo signo que `payouts`), partida de origen |
| `debt_payments` | Pagos de deudas (solo inserción) | deuda, partida en que se pagó, monto, medio, fecha |
| `audit_log` | Cada acción (solo inserción) | fecha, actor, acción, entidad, valor anterior y nuevo (JSON) |
| `schema_migrations` | Versión del esquema | versión, fecha |

Las tablas llegan con el hito que las usa, cada una en su migración: `blind_structures` y
`session_clock` se crean en H3/H4. Así cada actualización se prueba desde una base de la versión
anterior.

### Integridad (dos barreras)

1. **Casos de uso** (`application`): cada uno corre en **una sola transacción**, valida con `core` y
   escribe su entrada de `audit_log` en la misma transacción. Las transacciones se serializan con un
   mutex (una sola conexión).
2. **SQLite**: `PRAGMA foreign_keys = ON`; `CHECK` de montos enteros, signos y estados; **triggers** que
   impiden `DELETE` en todas las tablas, impiden modificar filas de una partida `closed` y hacen
   `audit_log`, `debts`, `debt_payments` y `expense_shares` de solo inserción. Marcar una deuda como pagada **agrega** un
   `debt_payment`; no modifica la partida cerrada.

**Respaldo (DT-014, 2026-12-17).** El respaldo es un archivo JSON con todas las tablas (menos
`schema_migrations`), la versión del esquema y una huella SHA-256 de las filas (`storage-sqlite/src/backup.ts`).
Se restaura **solo en una base sin jugadores ni partidas**: nada se borra ni se mezcla. Las filas entran en el
orden de sus llaves foráneas; las partidas entran abiertas y al final se ponen en su estado (cerrada, con
huella), para que los triggers de partida cerrada no las rechacen. Todo o nada, en una transacción, y queda
`backup.restore` en `audit_log`. Un respaldo de una versión más nueva de la app se rechaza.

## Flujo de una compra o recarga

```mermaid
stateDiagram-v2
  [*] --> Pendiente: el banquero la registra
  Pendiente --> ListaParaAutorizar: tiene foto y el jugador confirmó con su PIN
  ListaParaAutorizar --> Autorizada: el banquero verifica la plata y oprime Autorizar
  Pendiente --> Rechazada: motivo
  ListaParaAutorizar --> Rechazada: motivo
  Autorizada --> Anulada: motivo (solo antes del cierre)
  Autorizada --> [*]
  Rechazada --> [*]
  Anulada --> [*]
```

Mientras un jugador tenga un movimiento **Pendiente** o **ListaParaAutorizar**, queda **BLOQUEADO**.

En una **mesa sencilla** (`sessions.simple = 1`) el movimiento pasa de **Pendiente** a **Autorizada** en
el mismo registro, sin foto ni PIN, y se audita igual (`transaction.create` y `transaction.authorize`).
Sus jugadores son números que viven solo esa noche (`players.session_id` apunta a la mesa).
En SQLite la regla "sin foto y sin confirmación no se autoriza" deja de ser un `CHECK` (que no puede
mirar `sessions`) y pasa a los triggers `transactions_proof_insert` y `transactions_proof_update`
(migración 002), que la exigen siempre que la mesa no sea sencilla.

## Flujo del cierre

1. **Cerrar mesa:** no se aceptan más movimientos; los pendientes deben autorizarse o rechazarse antes.
2. Fichas finales (mesa libre) o puestos (torneo).
3. **Vista previa** con avisos (fichas que no cuadran, cuota limitada).
4. **Confirmar:** se calcula la liquidación con `core` y se crean los `payouts`, incluido el de la casa.
   Estado `settling`.
5. Se marca cada pago como hecho (medio y foto opcional).
6. **Finalizar:** los pagos sin hacer pasan a `debts`; se calcula la huella SHA-256; estado `closed`.
   Se ofrece **compartir el resumen por WhatsApp** (con la huella) y se exporta un **respaldo
   automático**.

## Huella SHA-256

- JSON canónico **versionado** (`"v": 1`): claves ordenadas, sin espacios, montos enteros, fechas ISO
  UTC, ids UUIDv7. Incluye la partida, jugadores (por id), movimientos (todos sus estados), gastos y sus
  repartos, pagos, deudas creadas y el SHA-256 de cada foto (no las fotos).
- La especificación del formato queda congelada en `07-DECISIONES-TECNICAS.md`; cambiarla exige subir
  la versión.
- La huella va en el resumen que reciben los jugadores por WhatsApp: es la evidencia externa hasta la
  fase 2.

## Seguridad y privacidad

- **PIN del jugador** (4 dígitos): lo teclea él en el celular del banquero para confirmar. Se guarda
  con sal y PBKDF2-SHA256. Tras 5 intentos fallidos, espera corta y creciente. El banquero puede
  reiniciar un PIN; queda en `audit_log` y en el resumen de la noche.
  Esto evita que el banquero confirme por un jugador sin que se note; no protege contra alguien con
  control total del celular.
- **PIN del banquero** para abrir la app.
- **Fotos**: comprimidas (~1600 px, JPEG, ~200 KB), en el almacenamiento privado de la app, con su
  SHA-256 en la base.
- **Llave de firma del APK**: solo en secretos de GitHub, con copia de seguridad del dueño. Se crea una
  sola vez, antes de instalar en un celular real: cambiarla obliga a desinstalar y **borra los datos**.
- No hay llaves ni secretos dentro del APK ni en el repo.

## Riesgos conocidos y cómo se mitigan

| Riesgo | Mitigación |
|---|---|
| Pérdida o daño del celular | Respaldo automático al finalizar cada partida + exportar/importar manual; aviso si hace días que no hay respaldo |
| La alarma no suena con la pantalla apagada (Android 12+: alarmas exactas, Doze, ahorro de batería) | Se programan **todas** las alarmas restantes al iniciar/reanudar; permiso `SCHEDULE_EXACT_ALARM` (DT-017) y `POST_NOTIFICATIONS`; la vía principal es pantalla encendida + celular conectado + sonido en la app; prueba temprana en un celular real (H1) |
| Diferencias entre el SQLite del celular y el de pruebas | Una suite de contrato de `SqlDriver` que corre con sql.js y, desde una pantalla de autodiagnóstico, en el celular; evitar funciones de SQLite muy nuevas |
| El banquero cambia la hora del celular | Aviso si el reloj del sistema y el monotónico difieren |
| Actualizar el esquema sin servidor para arreglar datos | Migraciones versionadas con pruebas desde una base de la versión anterior |
