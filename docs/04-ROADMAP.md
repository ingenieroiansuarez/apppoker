# 04 — Roadmap de trabajo

La **fase 1** es la app completa sin blockchain, dividida en 7 hitos. La **fase 2** agrega el sello en blockchain. Cada hito termina con un criterio de aceptación verificable. No se empieza el siguiente sin cumplir el anterior.

```mermaid
flowchart LR
  H0["H0 Fundaciones"] --> H1["H1 Mesa libre<br/>de punta a punta"]
  H1 --> H2["H2 APK del banquero"]
  H1 --> H3["H3 Torneos"]
  H3 --> H4["H4 Reloj de ciegas<br/>y alarma"]
  H2 --> H4
  H4 --> H5["H5 Historial, ranking<br/>y deudas"]
  H5 --> H6["H6 Piloto en<br/>una noche real"]
  H6 --> F2["Fase 2<br/>Blockchain"]
```

## Fase 1

### H0 — Fundaciones

- [ ] Monorepo con pnpm workspaces: `apps/app`, `packages/core`, `supabase`, `contracts` (vacío), `docs`.
- [ ] Copiar estos documentos a `docs/` y crear `CLAUDE.md` con las reglas del proyecto.
- [ ] TypeScript estricto, ESLint, Prettier.
- [ ] `packages/core`: liquidación, redondeo por residuo mayor, formato de pesos (`$1.250.000`), huella SHA-256 canónica. Pruebas Vitest con los casos 1, 2 y 3 de `03-REGLAS-DE-LIQUIDACION.md`.
- [ ] Supabase local con la CLI; primera migración con todas las tablas, RLS y `seed.sql`.
- [ ] GitHub Actions `ci.yml`: instalar, lint, typecheck, pruebas.
- [ ] Crear el proyecto de Supabase y el de Vercel (**pedir confirmación al dueño antes de crear cuentas o proyectos**).

**Listo cuando:** CI en verde, las pruebas de liquidación pasan, la base local se levanta con datos de prueba.

### H1 — Mesa libre de punta a punta (en el navegador)

- [ ] Login del banquero (Supabase Auth). Configuración del grupo: cuota de la casa, nombre de la casa, cuentas Nequi/Daviplata/banco.
- [ ] Jugadores del grupo: crear, editar, desactivar, link personal + QR, regenerar link.
- [ ] Crear mesa libre: valor y fichas de la entrada y de la recarga, jugadores de la noche.
- [ ] Registrar entrada/recarga desde el banquero: jugador, medio, foto (cámara o galería, compresión en el celular).
- [ ] Página del jugador (por token): ver su mesa, sus movimientos y las cuentas de la banca; **Pedir recarga** con foto; **Confirmar** movimientos.
- [ ] Autorizar / rechazar con motivo. Estado **BLOQUEADO** visible para banquero y jugador.
- [ ] Actualización en vivo con Realtime.
- [ ] Gastos de la noche.
- [ ] Cierre: fichas finales, vista previa, liquidación oficial (Edge Function), pagos, cuadre por cuenta, finalizar, huella.
- [ ] `audit_log` de cada acción.
- [ ] Pruebas Playwright del flujo completo de una noche.

**Listo cuando:** se simula una noche completa con 4 jugadores (caso de prueba 1) desde dos navegadores (banquero y jugador) y el cierre cuadra al peso.

### H2 — APK del banquero

- [ ] Capacitor en `apps/app`, proyecto Android, ícono y nombre de la app.
- [ ] Plugin de cámara nativa para los comprobantes.
- [ ] Workflow `android.yml`: compila el APK en GitHub Actions, lo firma con la llave guardada en secretos y lo publica en GitHub Releases.
- [ ] Instrucciones de instalación (permitir apps de origen desconocido).

**Listo cuando:** el APK descargado del Release se instala en un Android real, inicia sesión y registra una recarga con foto de la cámara.

### H3 — Torneos

- [ ] Los tres tipos de torneo: sin recompras, con recompras, con recompras y add-on.
- [ ] Configurar puestos que pagan y % de cada uno (con validación de 100 %).
- [ ] Cerrar el periodo de recompras y de add-on (el banquero lo cierra cuando quiera).
- [ ] Registrar eliminaciones y asignar puestos al cierre.
- [ ] Pruebas con el caso de prueba 2.

**Listo cuando:** un torneo con recompras y add-on de 6 jugadores se juega y liquida de punta a punta.

### H4 — Reloj de ciegas y alarma

- [ ] Plantillas de estructura de ciegas por grupo, con descansos; generador de ciegas propuesto.
- [ ] Reloj sincronizado con el servidor (`session_clock`), controles: iniciar, pausar, reanudar, saltar, volver, ajustar tiempo.
- [ ] Pantalla de reloj grande, siempre encendida.
- [ ] Alarma con notificaciones locales en el APK (suena con pantalla apagada) y aviso previo configurable.
- [ ] Reloj en vivo en la página del jugador.
- [ ] Pruebas del cálculo del reloj (ver `03`).

**Listo cuando:** con la pantalla apagada, el APK suena al cambiar de nivel, y el reloj del jugador coincide con el del banquero.

### H5 — Historial, ranking y deudas

- [ ] Lista de partidas pasadas con su detalle y liquidación (solo lectura).
- [ ] Ranking por mes, año y total; estadísticas por jugador (noches, ganancia, torneos ganados).
- [ ] Deudas entre noches: se crean al finalizar, aparecen en la siguiente partida, se marcan pagadas.
- [ ] Exportar una partida a CSV o PDF.

**Listo cuando:** tras tres partidas de prueba, el ranking y las deudas son correctos.

### H6 — Piloto en una noche real

- [ ] Workflow `keepalive.yml` para que Supabase gratis no se pause (o decidir plan Pro).
- [ ] Respaldo de la base antes del piloto.
- [ ] Jugar una noche real, anotar problemas y corregirlos.
- [ ] Revisión de usabilidad: registrar una recarga en pocos toques, botones grandes, modo oscuro.

**Listo cuando:** una noche real se cierra sin discusiones y sin ajustes manuales.

## Fase 2 — Blockchain

### H7 — Sello en red de pruebas (Base Sepolia)

- [ ] Contrato `PokerLedger` con Foundry: `anchor(sessionId, hash)` y evento, solo el servidor puede escribir. O, si existe en Base en ese momento, Ethereum Attestation Service.
- [ ] Billetera del servidor en secretos de Supabase; Edge Function que publica la huella al finalizar.
- [ ] Botón **Verificar** en cada partida: recalcula la huella y la compara con la de la cadena, con link al explorador.

### H8 — Red principal (Base) y firmas

- [ ] Despliegue en Base mainnet (confirmar costo real antes).
- [ ] Opcional: cada jugador firma la liquidación desde su link y las firmas entran en la huella.
- [ ] Sellar también las partidas cerradas antes de la fase 2.

**Listo cuando:** una partida cerrada muestra su transacción en Basescan y el botón Verificar da "coincide".
