# 01 — Requisitos de la app de cuentas de póker

## Problema

Un grupo de amigos juega póker en casa. La plata entra en efectivo y por transferencias (Nequi, Daviplata, banco). En medio de la noche alguien pide una recarga, no la paga o nadie la anota, y al final las cuentas no cuadran. La app debe hacer que **ningún movimiento de plata quede sin registrar, sin comprobante o sin autorizar**.

## Usuarios

| Rol | Qué hace | Cómo entra |
|---|---|---|
| Banquero | Crea la mesa, registra y autoriza movimientos, cierra y paga | APK de Android (usuario y contraseña) |
| Jugador | Confirma sus compras y recargas, sube su comprobante, ve sus cuentas | Link personal o QR en el navegador (Android o iPhone), sin instalar nada |
| Casa | Pone el sitio para jugar y cobra una cuota fija | No usa la app; aparece como un pago al cierre |

La casa y el banquero pueden ser la misma persona o personas distintas.

## Tipos de mesa

1. **Mesa libre (cash game):** fichas = plata; cada quien entra, recarga y sale cuando quiere.
2. **Torneo sin recompras:** entrada fija, premios por puesto.
3. **Torneo con recompras:** entrada fija + recompras.
4. **Torneo con recompras y add-on:** entrada fija + recompras + add-on.

Por mesa se configura: valor y fichas de la entrada, de la recompra y del add-on; número de jugadores y sus nombres (tomados del grupo fijo); en torneos, cuántos puestos pagan y el % de cada uno (debe sumar 100 %).

## Temporizador de ciegas

- Se define la **estructura de niveles** de la partida: ciega pequeña, ciega grande, ante (opcional) y duración de cada nivel en minutos. Se pueden intercalar **descansos**.
- Plantillas guardadas: el grupo guarda sus estructuras favoritas (por ejemplo, "Torneo rápido 15 min") y las reutiliza. También se puede usar la misma duración para todos los niveles y que la app proponga las ciegas.
- Pantalla de reloj grande: nivel actual, ciegas actuales, siguientes ciegas, tiempo restante.
- **Alarma sonora** al subir las ciegas, con un aviso previo opcional (por ejemplo, 1 minuto antes). Debe sonar aunque la pantalla del celular esté apagada o la app en segundo plano.
- Controles del banquero: iniciar, pausar, reanudar, saltar al nivel siguiente o volver al anterior, ajustar el tiempo.
- Los jugadores ven el reloj en vivo desde su link.
- Pensado sobre todo para torneos; opcional en mesa libre.
- El reloj corre con la hora del servidor (inicio del nivel + tiempo pausado), no con un contador local, para que todos vean lo mismo y no se desfase si el celular se bloquea.

## Cuota de la casa

- Suma **fija por noche**, por defecto **$100.000 COP**, editable en cada partida.
- Sale del pozo **antes** de repartir premios o pagar fichas.
- Al cierre aparece como un pago aparte a la casa.

## Movimientos de plata (compra, recarga, add-on)

- Medios de pago: **efectivo, Nequi, Daviplata, banco**. La banca tiene **una cuenta por medio** (se configura el número de cada una y se le muestra al jugador para que sepa a dónde transferir).
- Cada movimiento **exige foto**: pantallazo de la transferencia o foto del efectivo entregado. Se toma con la cámara o se sube de la galería.
- El movimiento lo puede iniciar el banquero (desde el APK) o el jugador (desde su link, con "Pedir recarga").
- **El jugador confirma** el movimiento desde su link/QR.
- **El banquero revisa que la plata llegó y oprime "Autorizar".** No se puede autorizar sin foto ni sin la confirmación del jugador.
- **Excepción (2026-12-17): mesa sencilla.** Los jugadores son números (solo esa noche) y el banquero
  autoriza cada movimiento al registrarlo, sin foto ni PIN (ver `03`, "Mesa sencilla").
- **Regla de bloqueo:** mientras un jugador tenga un movimiento sin autorizar, aparece **BLOQUEADO** y no puede seguir jugando.
- **(2026-12-17) El celular en manos del jugador.** Mientras el jugador tiene el celular para poner su
  PIN, la app solo le muestra eso: sin pestañas ni botones del banquero. Para seguir, el banquero pone
  **su** PIN ("Devuélvele el celular a la banca") y solo entonces aparece "Autorizar". Así el jugador no
  puede autorizarse solo ni entrar a otras pantallas.
- **(2026-12-17) Acciones del banquero con su PIN:** reiniciar el PIN de un jugador pide el PIN del
  banquero. La app se bloquea sola cuando se va al fondo por más de un minuto.
- **No se fía.** Toda recarga se paga en el momento.
- El banquero puede **rechazar** un movimiento con un motivo (queda registrado, no se borra).

## Gastos de la noche

- Trago, comida, etc. se registran aparte: descripción, monto, quién lo pagó (un jugador o la banca), medio, foto opcional.
- Se **dividen por partes iguales** entre los jugadores de la mesa. Al que puso plata de su bolsillo, la banca se la devuelve al cierre.

## Cierre y liquidación (banca central)

- Mesa libre: el banquero ingresa las **fichas finales** de cada jugador. Torneo: ingresa los **puestos** que pagan.
- La app calcula, para cada jugador, cuánto le paga la banca (o cuánto debe pagar él), y el pago a la casa. Reglas exactas en `03-REGLAS-DE-LIQUIDACION.md`.
- **Cuadre por cuenta:** la app muestra cuánto debe quedar en cada cuenta (Nequi, Daviplata, banco) y en efectivo.
- El banquero marca cada pago como hecho, con su medio y foto opcional de la transferencia.
- Al **finalizar**, la partida queda cerrada (no se puede editar) y se calcula su **huella SHA-256** (base de la fase 2).

## Historial entre noches

- **Grupo fijo de amigos** guardado: no hay que escribir los nombres cada vez.
- **Ranking y estadísticas** por mes, por año y total: ganancia/pérdida, noches jugadas, torneos ganados.
- **Deudas entre noches:** solo cuando la banca le queda debiendo a un ganador (no tenía la plata esa noche). La deuda aparece en la siguiente partida hasta que se marca pagada. Si un jugador quedó debiendo a la banca por su parte de gastos y no pagó, también queda como deuda.

## Requisitos no funcionales

- Interfaz en **español (Colombia)**, montos en pesos colombianos con separador de miles (`$1.250.000`).
- Diseñada para celular, botones grandes: se usa de noche, en la mesa y con tragos encima. Registrar una recarga debe tomar pocos toques.
- Siempre hay internet donde juegan: la app puede depender del servidor.
- Actualización en vivo: cuando un jugador confirma, el banquero lo ve sin recargar.
- Montos en **pesos enteros** en todo el sistema.
- **Nada se borra**: se rechaza o anula con motivo y queda en el historial.
- Fase 2: blockchain (ver `05-BLOCKCHAIN-FASE-2.md`). La fase 1 no la incluye, pero deja la huella calculada.

## Cambios por el modelo solo APK (v2)

El dueño aprobó una app **solo APK**, sin servidor (ver `02`). El texto de arriba se conserva como la intención original; donde choque con esta tabla, manda esta tabla.

| Requisito original | Ahora | Vuelve en |
|---|---|---|
| Banquero entra con usuario y contraseña | PIN del banquero para abrir la app | — |
| Jugador entra por link o QR en su celular | El jugador **no usa su celular**: confirma en el celular del banquero con su **PIN de 4 dígitos** | Fase 3 |
| "Pedir recarga" desde el link del jugador | La pide de palabra; el banquero la registra y el jugador la confirma con su PIN | Fase 3 |
| Se le muestran al jugador las cuentas de la banca | Se muestran en pantalla del banquero al registrar el movimiento | Fase 3 |
| El jugador ve sus cuentas | Las ve en el celular del banquero; al cierre recibe un resumen por WhatsApp con la huella | Fase 3 |
| Los jugadores ven el reloj en vivo | Reloj grande en el celular del banquero, puesto en la mesa | Fase 3 |
| El reloj corre con la hora del servidor | Corre con la hora del celular del banquero, derivado del estado guardado (ver `03`) | Fase 3 |
| "Siempre hay internet: la app puede depender del servidor" | La app funciona **sin internet** | — |
| Actualización en vivo entre banquero y jugador | No aplica: un solo dispositivo | Fase 3 |
| Suplente que entra con otro usuario (`06` #10) | Se pasa el celular, o se restaura un respaldo en otro celular | Fase 3 |
| Exportar a CSV o PDF | Solo CSV en la fase 1 | Más adelante |
| Anular con motivo | Se precisa: un movimiento autorizado mal registrado se **anula** con motivo antes del cierre | — |
| Sello en blockchain (fase 2) | Pospuesto hasta tener servidor | Después de la fase 3 |
