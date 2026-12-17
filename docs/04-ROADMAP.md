# 04 — Roadmap de trabajo (v2: solo APK)

> **v2.** Ajustado al modelo solo APK (ver `02`) y a la revisión adversarial (ver `07`). Cambios
> principales: no hay Supabase ni Vercel; el APK se prueba en un celular real **antes** de construir las
> pantallas (H1); el respaldo llega con la mesa libre (H2) y no al final. La versión original está en el
> historial de git.

Cada hito termina con un criterio de aceptación verificable. No se empieza el siguiente sin cumplir el
anterior. Cada hito se entrega en una rama con su pull request.

```mermaid
flowchart LR
  H0["H0 Fundaciones"] --> H1["H1 Esqueleto APK<br/>en celular real"]
  H1 --> H2["H2 Mesa libre<br/>de punta a punta"]
  H2 --> H3["H3 Torneos"]
  H2 --> H4["H4 Reloj de ciegas<br/>y alarma"]
  H3 --> H5["H5 Historial, ranking,<br/>deudas"]
  H4 --> H5
  H5 --> H6["H6 Piloto en<br/>una noche real"]
  H6 --> F3["Fase 3<br/>Nube"]
  F3 --> F2["Fase 2<br/>Blockchain"]
```

## Fase 1

### H0 — Fundaciones

- [x] Monorepo pnpm: `apps/app`, `packages/core`, `packages/application`, `packages/storage-sqlite`, `docs`.
- [x] Documentos en `docs/`, `CLAUDE.md`, registro de decisiones técnicas (`07`).
- [x] TypeScript estricto, ESLint (type-checked), Prettier, Vitest con umbrales de cobertura, Dependabot.
- [x] `core`: `Pesos` y formato `$1.250.000`, reparto por residuo mayor, liquidación (mesa libre, torneo,
      gastos, netos, resultado, cuadre), cuadre por cuenta, máquinas de estado de movimientos y
      partidas, reloj de ciegas y generador, JSON canónico y huella. Casos 1–4 de `03`, casos del reloj
      y pruebas de propiedades.
- [x] `application`: puertos y casos de uso de mesa libre, con pruebas sobre repositorios en memoria.
- [x] `storage-sqlite`: `SqlDriver`, adaptador sql.js, migración 001 (tablas, `CHECK`, triggers),
      repositorios; suite de contrato del driver; pruebas de integridad (no se puede borrar ni editar
      una partida cerrada).
- [x] `apps/app`: esqueleto Vite + React + Tailwind que compila.
- [x] `ci.yml`: install con lockfile congelado, formato, lint, typecheck, pruebas con cobertura, build.

**Listo cuando:** CI en verde; casos 1–4 y del reloj pasan; la base de pruebas rechaza borrar o editar una
partida cerrada.

### H1 — Esqueleto APK en un celular real

Objetivo: probar lo nativo **antes** de construir pantallas sobre ello.

- [x] Capacitor Android (versión fijada, minSdk/targetSdk definidos), nombre e ícono.
- [x] Adaptador `SqlDriver` de Capacitor SQLite; la migración 001 corre en el celular.
- [x] Pantalla de **autodiagnóstico**: corre la suite de contrato del driver en el celular, toma una foto
      y guarda su SHA-256, programa tres notificaciones seguidas con sonido.
- [x] Llave de firma de release creada **una sola vez**; el dueño guarda una copia. `android.yml` compila
      y firma el APK y lo deja como artefacto del workflow. **Diferido por decisión del dueño
      (2026-12-17):** mientras se construye la app se usa el APK de prueba (llave de desarrollo). Los 4
      secretos se cargan antes de publicar en Google Play; ese día hay que desinstalar el APK de prueba.
- [x] Instrucciones de instalación ([`INSTALAR-APK.md`](INSTALAR-APK.md)).

**Listo cuando:** en el celular del banquero (modelo y versión de Android anotados), el autodiagnóstico
pasa, la foto se guarda, y las tres notificaciones suenan **con la pantalla apagada**.

> **Cumplido el 2026-12-17** en el Galaxy Z Flip7 (Android 17), con el APK de prueba: 12 de 12, foto
> verificada y las tres notificaciones sonaron con la pantalla apagada. Hallazgo: sonaban bajito (volumen
> de notificaciones, sonido corto). Se cambió a un canal con el volumen de **alarma** y un sonido propio
> de ~6 s (DT-011), y el dueño confirmó que quedó bien.

### H2 — Mesa libre de punta a punta

- [ ] PIN del banquero. Configuración: casa, cuota, valor de ficha, cuentas Nequi/Daviplata/banco.
- [ ] Jugadores del grupo: crear, editar, desactivar, PIN (crear y reiniciar).
- [ ] Crear mesa libre: valores, jugadores de la noche (orden de asiento).
- [ ] Registrar entrada/recarga: jugador, medio, foto (cámara o galería, comprimida).
- [ ] El jugador confirma con su PIN. Autorizar, rechazar y anular con motivo. **BLOQUEADO** visible.
- ~~Gastos con quiénes lo comparten.~~ No van en la app: decisión del dueño (`06` #13, DT-012).
- [ ] **Mesa sencilla** (2026-12-17, pedido del dueño): al crear la mesa se escoge la cantidad de
      jugadores, que son números solo de esa noche (Jugador 1, 2, 3…); el banquero autoriza al registrar,
      sin foto ni PIN (`03`, "Mesa sencilla"). A cada número se le puede poner nombre en la noche.
- [ ] **Buscar en los contactos** (2026-12-17): el nombre y el celular del jugador se toman de la libreta
      del celular (DT-013); escribirlos a mano sigue igual.
- [ ] Salida anticipada (fichas al salir; se le paga al cierre).
- [ ] Cierre: fichas finales, vista previa, liquidación, pagos, cuadre por cuenta, finalizar, huella.
- [ ] Resumen por WhatsApp (con la huella) y respaldo automático al finalizar.
- [x] **Respaldo adelantado (2026-12-17, DT-014):** automático en Documentos/CuentasPoker cuando algo
      cambia, manual desde Ajustes y restaurar en un celular nuevo.
- [ ] `audit_log` en cada caso de uso.
- [ ] Playwright sobre la build web (driver sql.js): el caso 1 completo.

**Listo cuando:** el caso 1 cuadra al peso en Playwright y en el APK instalado; un respaldo restaurado en
otra instalación da la misma huella.

### H3 — Torneos

- [ ] Sin recompras, con recompras, con recompras y add-on.
- [ ] Puestos que pagan y % (puntos básicos, deben sumar 100 %).
- [ ] Cerrar el periodo de recompras y de add-on.
- [ ] Eliminaciones y puestos al cierre.

**Listo cuando:** el caso 2 (con compras por jugador) se juega y liquida de punta a punta.

### H4 — Reloj de ciegas y alarma

Adelantado por pedido del dueño (2026-12-17), en todas las mesas, también la sencilla (DT-018).

- [x] Generador de ciegas con descansos, editable nivel por nivel. Plantillas guardadas: pendiente.
- [x] Reloj derivado (reglas formales de `03`): iniciar, pausar, reanudar, saltar, volver, ajustar.
- [x] Pantalla de reloj grande, siempre encendida.
- [x] Todas las alarmas restantes programadas en cada cambio; aviso previo configurable.
- [x] Aviso si cambia la hora del celular.
- [ ] Prueba en el celular del banquero (el criterio de abajo).

**Listo cuando:** en el celular del banquero, con pantalla apagada y en modo normal, suenan tres cambios de
nivel seguidos y el aviso previo; el resultado con modo silencio queda documentado.

### H5 — Historial, ranking y deudas

- [ ] Partidas pasadas con su detalle (solo lectura) y verificación de la huella.
- [ ] Ranking por mes, año y total (por fecha de inicio en hora de Colombia); estadísticas por jugador.
- [ ] Deudas: se crean al finalizar, aparecen en la siguiente partida, se pagan con `debt_payments` y salen
      en el cuadre de esa noche.
- [ ] Exportar una partida a CSV.

**Listo cuando:** tras tres partidas de prueba, el ranking y las deudas son correctos.

### H6 — Piloto en una noche real

- [ ] Respaldo antes del piloto.
- [ ] Jugar una noche real, anotar problemas y corregirlos.
- [ ] Usabilidad: recarga en pocos toques, botones grandes, modo oscuro.

**Listo cuando:** una noche real se cierra sin discusiones y sin ajustes manuales.

## Fase 3 — Nube (por definir)

Sincronización con un servidor, link/QR del jugador en su propio celular, reloj en vivo para los
jugadores, varios banqueros. Reutiliza `core` y `application`.

## Fase 2 — Blockchain

Ver `05`. Requiere la fase 3, porque la llave de la billetera no puede ir dentro del APK.
