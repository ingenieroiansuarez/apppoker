# 03 — Reglas de liquidación y del reloj de ciegas

Todo esto vive en `packages/core` como funciones puras, con pruebas Vitest. Los casos de prueba de abajo deben estar en la suite y pasar siempre.

## Definiciones

- Solo cuentan los movimientos **autorizados**.
- **Entró** = suma de entradas + recompras + add-ons autorizados.
- **Cuota de la casa** = valor fijo de la partida (por defecto $100.000). Si es mayor que lo que entró, se limita a lo que entró y se avisa.
- **Pozo** = Entró − Cuota de la casa.

## Reglas

1. **Mesa libre:** cada jugador recibe una parte del pozo **proporcional a sus fichas finales**:
   `premio_i = pozo × fichas_i / suma de fichas finales`.
   Así los $100.000 de la casa se descuentan en proporción a las fichas, como se acordó.
   Si la suma de fichas finales no coincide con las fichas vendidas, se muestra un aviso antes de confirmar (se reparte igual con las fichas contadas).
   Si la suma de fichas finales es 0: error, no se puede liquidar.
2. **Torneo:** `premio del puesto k = pozo × %k`. Los % deben sumar exactamente 100. Cada puesto pagado debe tener un jugador y no se puede repetir.
3. **Gastos:** el total de gastos se divide **por partes iguales** entre los jugadores de la mesa. Si un jugador pagó un gasto de su bolsillo, se le reembolsa ese monto.
4. **Neto de cada jugador:** `neto = premio − su parte de gastos + lo que pagó en gastos`.
   - Neto > 0: la banca le paga.
   - Neto < 0: el jugador le paga a la banca antes de irse (si no paga, queda como deuda).
5. **Resultado del juego** (para ranking): `resultado = premio − lo que puso`. No incluye los gastos de comida o trago.
6. **Redondeo:** todo en pesos enteros. Cuando un reparto deja fracciones, se usa el **método del residuo mayor**: se redondea hacia abajo y los pesos que sobran se asignan a las partes con mayor fracción. La suma siempre da exacta.
7. **Cuadre obligatorio:** `Entró = cuota de la casa + gastos pagados por la banca + suma de los netos`. Si no da, la mesa no se cierra (es un error de programación, debe tener prueba).
8. **Cuadre por cuenta:** para cada medio de pago (efectivo, Nequi, Daviplata, banco):
   `debe haber = entró por ese medio − pagos hechos por ese medio − gastos pagados por la banca con ese medio + pagos recibidos de jugadores por ese medio`.

## Caso de prueba 1 — Mesa libre con gastos

4 jugadores. 1 ficha = $10. Entrada: $100.000 = 10.000 fichas. Cuota de la casa: $100.000.

- A: entrada + 1 recarga = $200.000. D: entrada + 1 recarga = $200.000. B y C: solo entrada.
- Entró: $600.000. Pozo: $500.000. Fichas vendidas: 60.000.
- Fichas finales: A 0, B 25.000, C 20.000, D 15.000 (suma 60.000).
- Gasto: $80.000 de trago, pagado por C. Parte de cada uno: $20.000.

| Jugador | Puso | Fichas | Premio | Parte gastos | Reembolso | Neto | Resultado |
|---|---|---|---|---|---|---|---|
| A | 200.000 | 0 | 0 | 20.000 | 0 | −20.000 (paga) | −200.000 |
| B | 100.000 | 25.000 | 208.333 | 20.000 | 0 | 188.333 | +108.333 |
| C | 100.000 | 20.000 | 166.667 | 20.000 | 80.000 | 226.667 | +66.667 |
| D | 200.000 | 15.000 | 125.000 | 20.000 | 0 | 105.000 | −75.000 |

Comprobaciones: suma de netos = 500.000 = pozo (no hubo gastos pagados por la banca). Suma de resultados = −100.000 = cuota de la casa. Redondeo: 208.333,33 / 166.666,67 / 125.000 → 208.333 / 166.667 / 125.000 (el peso sobrante va a la fracción mayor).

## Caso de prueba 2 — Torneo con recompras y add-on

6 jugadores. Entrada $50.000. Recompra $50.000. Add-on $30.000. Cuota de la casa $100.000. Premios: 50 / 30 / 20.

- 6 entradas ($300.000) + 4 recompras ($200.000) + 5 add-ons ($150.000) = $650.000.
- Pozo: $550.000.
- 1.º: $275.000 · 2.º: $165.000 · 3.º: $110.000. Suma $550.000.
- Sin gastos: neto = premio.

## Caso de prueba 3 — Errores y avisos

- % de premios que suman 99 → error "Los porcentajes de premios deben sumar 100 %".
- Dos jugadores en el puesto 1 → error.
- Falta el puesto 3 → error.
- Mesa libre con todas las fichas finales en 0 → error.
- Fichas contadas ≠ vendidas → aviso, no error.
- Cuota de la casa mayor que lo que entró → se limita y avisa.
- Gasto de $100.000 entre 3 jugadores → partes 33.334 / 33.333 / 33.333 (suma exacta).

## Reloj de ciegas

Estado guardado en la base (no en el celular), para que todos vean lo mismo:

- `niveles`: lista de `{ ciega_pequena, ciega_grande, ante, minutos, descanso }`.
- `nivel_actual`, `inicio_nivel` (hora del servidor), `pausado_desde` (o vacío), `pausa_acumulada` (segundos).

Cálculo, en `packages/core`:

- `transcurrido = ahora − inicio_nivel − pausa_acumulada − (si está pausado: ahora − pausado_desde)`.
- `restante = minutos × 60 − transcurrido`.
- Cuando `restante ≤ 0`, el banquero (o una Edge Function) avanza al siguiente nivel: `nivel_actual + 1`, nuevo `inicio_nivel`, `pausa_acumulada = 0`.
- Pausar: guardar `pausado_desde`. Reanudar: sumar la pausa a `pausa_acumulada` y vaciar `pausado_desde`.
- Alarma: en el APK, al iniciar o reanudar un nivel se programan **notificaciones locales con sonido** para el fin del nivel y para el aviso previo (ej. 1 minuto antes); se cancelan y reprograman al pausar, saltar o ajustar. Además la pantalla del reloj se mantiene encendida (keep-awake) y reproduce el sonido si está abierta. En la página del jugador suena solo si la página está abierta (limitación de los navegadores, sobre todo en iPhone).
- Propuesta automática de ciegas: dada la ciega inicial y el número de niveles, generar una progresión típica (ej. 100/200, 200/400, 300/600, 400/800, 500/1.000, 600/1.200, 800/1.600, 1.000/2.000…), que el banquero puede editar.

Casos de prueba del reloj: avance de nivel exacto al llegar a 0; pausa de 3 minutos no consume tiempo del nivel; saltar nivel reinicia el tiempo; el último nivel se queda en el último (no se pasa del final).
