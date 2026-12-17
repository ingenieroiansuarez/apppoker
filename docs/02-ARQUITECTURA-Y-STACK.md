# 02 — Arquitectura y tech stack

## Decisión en una línea

Un monorepo en **TypeScript**: una sola app **React + Vite** que se empaqueta como **APK con Capacitor** para el banquero y se publica en **Vercel** como página web para los jugadores. **Supabase** pone la base de datos, el acceso, las fotos y las actualizaciones en vivo. La lógica de liquidación vive en un paquete compartido con pruebas automáticas.

## Tech stack

| Capa | Elección | Por qué | Alternativa descartada |
|---|---|---|---|
| Lenguaje | TypeScript en todo el proyecto | Un solo lenguaje; la liquidación se comparte entre app, servidor y pruebas | — |
| Repositorio | Monorepo con **pnpm workspaces** | App, lógica, base de datos y contratos juntos | Repos separados |
| Interfaz | **React + Vite**, **Tailwind**, componentes **shadcn/ui** | Rápido de construir, pensado para celular | Flutter (exige otro lenguaje para la web) |
| Datos en la app | **TanStack Query**, **React Router**, **react-hook-form + zod** | Caché, rutas y validación sin código de más | — |
| APK Android | **Capacitor** + plugins `@capacitor/camera`, `@capacitor/local-notifications`, `@capacitor-community/keep-awake` | La misma app web convertida en APK real, con cámara y alarma aunque la pantalla esté apagada | React Native (dos interfaces que mantener) |
| Página del jugador | La misma app en modo jugador, publicada en **Vercel** | Funciona en iPhone y Android desde link o QR | Netlify |
| Base de datos | **Supabase Postgres** con Row Level Security | Reglas de acceso dentro de la base; funciones SQL atómicas para autorizar y cerrar | Node + SQLite en Railway |
| Fotos | **Supabase Storage**, bucket privado, links firmados | Los comprobantes nunca quedan públicos | Cloudflare R2 |
| En vivo | **Supabase Realtime** | El banquero ve al instante cuando un jugador confirma; el reloj de ciegas se sincroniza | Consultar cada pocos segundos |
| Acceso | Banquero: **Supabase Auth** (email y contraseña). Jugador: link personal con token | Los jugadores no crean cuenta | PIN por jugador |
| Lógica de servidor | **Supabase Edge Functions** (Deno) | Endpoints del link de jugador, cierre de mesa, huella SHA-256 | — |
| QR | librería `qrcode` | Generar el QR del link de cada jugador | — |
| Pruebas | **Vitest** (cálculos) y **Playwright** (flujos completos) | La liquidación debe cuadrar al peso | — |
| CI/CD | **GitHub Actions** | Pruebas, compilación del APK firmado, migraciones de la base, ping para que Supabase gratis no se pause | — |
| Distribución del APK | **GitHub Releases** | Se instala desde un link, sin Play Store | Play Store, más adelante |
| Blockchain (fase 2) | Red **Base** (L2 de Ethereum), **viem**, **Foundry** | Un sello por partida cuesta centavos | Polygon PoS |

### Costos

- Arranque en **$0** con planes gratuitos de Supabase y Vercel.
- Plan gratuito de Supabase: 500 MB de base de datos, 1 GB de archivos, máximo 2 proyectos activos, y **se pausa tras 1 semana sin actividad**. Con fotos comprimidas a ~200 KB alcanza para varios miles de comprobantes. Para evitar la pausa: un workflow de GitHub Actions que consulta la base cada 2-3 días, o pasar al plan Pro (US$25/mes). (Fuente: https://supabase.com/pricing — verificar al crear el proyecto.)

## Arquitectura

```mermaid
flowchart LR
  subgraph Celulares
    B["APK del banquero<br/>(React + Capacitor)<br/>cámara, alarma de ciegas"]
    J["Página del jugador<br/>(misma app en Vercel)<br/>link personal o QR"]
  end
  subgraph Supabase
    DB[("Postgres + RLS<br/>funciones SQL")]
    ST[("Storage privado<br/>comprobantes")]
    RT["Realtime"]
    EF["Edge Functions<br/>link de jugador, cierre,<br/>huella SHA-256"]
  end
  CORE["packages/core<br/>liquidación y reloj<br/>(compartido)"]
  GH["GitHub Actions<br/>pruebas, APK, migraciones"]
  BASE["Red Base (fase 2)<br/>contrato PokerLedger"]

  B -- Supabase Auth --> DB
  B --> ST
  B <-- en vivo --> RT
  J -- token del link --> EF
  EF --> DB
  EF --> ST
  J <-- en vivo --> RT
  RT --- DB
  CORE -.-> B
  CORE -.-> EF
  GH -.-> B
  GH -.-> DB
  EF -. fase 2 .-> BASE
```

- El **banquero** habla directo con Supabase usando su sesión; las reglas RLS y las funciones SQL limitan lo que puede hacer.
- El **jugador** no tiene cuenta: su link lleva un token, y todas sus acciones pasan por Edge Functions que validan el token y solo le muestran sus datos y su mesa.
- `packages/core` tiene la liquidación y el cálculo del reloj de ciegas. Lo usan la app (vista previa del cierre) y la Edge Function de cierre (cálculo oficial), así nunca dan resultados distintos.

## Estructura del repositorio

```
/
├─ apps/
│  └─ app/                 React + Vite; modo banquero y modo jugador
│     ├─ android/          proyecto Capacitor (generado)
│     └─ src/
├─ packages/
│  └─ core/                liquidación, reloj de ciegas, formato de pesos, huella (con pruebas Vitest)
├─ supabase/
│  ├─ migrations/          esquema, RLS, funciones SQL
│  ├─ functions/           Edge Functions
│  └─ seed.sql             datos de prueba
├─ contracts/              fase 2 (Foundry)
├─ docs/                   estos documentos
├─ .github/workflows/      ci.yml, android.yml, keepalive.yml, db-migrate.yml
└─ CLAUDE.md               reglas del proyecto para Claude
```

## Modelo de datos

Montos en **pesos enteros** (`integer`/`bigint`). Fechas en `timestamptz`. Nada se borra.

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `groups` | El grupo de amigos y su configuración | nombre, cuota de la casa por defecto, nombre de la casa, cuenta Nequi, cuenta Daviplata, cuenta banco, dueño (banquero) |
| `players` | Jugadores del grupo | grupo, nombre, teléfono, token del link (hash), activo |
| `blind_structures` | Plantillas de ciegas | grupo, nombre, niveles (JSON: ciega pequeña, grande, ante, minutos, es_descanso) |
| `sessions` | Cada partida | grupo, tipo, valores y fichas de entrada/recompra/add-on, cuota de la casa, % de premios, estado (`open`, `settling`, `closed`), huella SHA-256, fecha de cierre |
| `session_players` | Quién juega en cada partida | partida, jugador, fichas finales o puesto, salió (fecha) |
| `session_clock` | Estado del reloj de ciegas | partida, niveles (copia de la plantilla), nivel actual, inicio del nivel, pausado desde, tiempo pausado acumulado |
| `transactions` | Compras, recargas, add-ons | partida, jugador, tipo, monto, fichas, medio, foto, creado por, confirmado por jugador (fecha), autorizado (fecha), rechazado (fecha y motivo) |
| `expenses` | Gastos de la noche | partida, descripción, monto, pagado por (jugador o banca), medio, foto |
| `payouts` | Pagos del cierre | partida, a quién (jugador o casa), monto (positivo: banca paga; negativo: jugador paga), medio, foto, pagado (fecha) |
| `debts` | Deudas entre noches | jugador, monto, partida de origen, pagada (fecha y medio) |
| `audit_log` | Cada acción | quién, qué, cuándo, valor anterior y nuevo |

## Flujo de una compra o recarga

```mermaid
stateDiagram-v2
  [*] --> Pendiente: banquero o jugador la crea
  Pendiente --> Pendiente: falta foto o confirmación del jugador
  Pendiente --> ListaParaAutorizar: tiene foto y el jugador confirmó
  ListaParaAutorizar --> Autorizada: banquero verifica la plata y oprime Autorizar
  Pendiente --> Rechazada: banquero rechaza con motivo
  ListaParaAutorizar --> Rechazada: banquero rechaza con motivo
  Autorizada --> [*]
  Rechazada --> [*]
  note right of Pendiente: el jugador queda BLOQUEADO mientras tenga un movimiento sin autorizar
```

## Flujo del cierre

1. El banquero oprime **Cerrar mesa**: no se aceptan más movimientos. Si hay movimientos pendientes, debe autorizarlos o rechazarlos primero.
2. Ingresa fichas finales (mesa libre) o puestos (torneo).
3. La app muestra la **vista previa de la liquidación** y avisos (por ejemplo, fichas que no cuadran).
4. Al confirmar, la Edge Function calcula la liquidación oficial con `packages/core` y crea los pagos (`payouts`), incluido el de la casa. Estado `settling`.
5. El banquero marca cada pago como hecho (medio y foto opcional). Los jugadores que deben plata pagan y el banquero lo marca.
6. **Finalizar:** los pagos que quedaron sin hacer pasan a `debts`. Se calcula la huella SHA-256 y la partida pasa a `closed`, sin edición posible.

## Seguridad y privacidad

- Los comprobantes tienen nombres y números de cuenta: **nunca públicos, nunca en blockchain**.
- **RLS en todas las tablas.** Autorizar, rechazar, cerrar y finalizar son funciones SQL que validan el estado (ej.: no se autoriza sin foto ni sin confirmación).
- **Token del jugador:** aleatorio de 32 bytes; en la base se guarda solo su hash. El banquero puede regenerarlo.
- **Fotos:** comprimidas en el celular (~1600 px, JPEG, ~200 KB); bucket privado; se ven con links firmados de pocos minutos.
- **Llaves** (service role de Supabase, llave de la billetera de la fase 2, llave de firma del APK): solo en secretos de Supabase y de GitHub. Nunca en el APK ni en el repo.
- Partidas cerradas: inmutables (bloqueado en SQL).
