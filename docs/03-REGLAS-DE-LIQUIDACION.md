# 03 — Reglas de liquidación y del reloj de ciegas

Todo esto vive en `packages/core` como funciones puras, con pruebas Vitest. Los casos de prueba de abajo deben estar en la suite y pasar siempre.

> **v2 (modelo solo APK, revisión adversarial).** Se precisaron: desempates del redondeo, porcentajes en puntos básicos, a quién se reparte cada gasto, el cuadre por cuenta (regla 8), anulación de movimientos, casos 2 y 4, y las reglas formales del reloj. Lo marcado con **(v2)** es nuevo o cambió.

## Definiciones

- Solo cuentan los movimientos **autorizados**.
- **Entró** = suma de entradas + recompras + add-ons autorizados.
- **Cuota de la casa** = valor fijo de la partida (por defecto $100.000). Si es mayor que lo que entró, se limita a lo que entró y se avisa.
- **Pozo** = Entró − Cuota de la casa.
- **(v2)** Un movimiento autorizado que se registró mal se **anula** con motivo (antes del cierre). Un movimiento anulado deja de contar, igual que uno rechazado, y no se borra.
- **(2026-12-17) Mesa sencilla:** al crear una mesa el banquero puede escoger la mesa **sencilla**: se
  dice cuántos jugadores hay y cada uno es un número (Jugador 1, 2, 3…), que existe solo esa noche y no
  entra a la lista del grupo ni al ranking. En la mesa sencilla **el banquero registra y autoriza cada
  movimiento de una vez, sin foto y sin el PIN del jugador** (decisión del dueño). Por eso en la mesa
  sencilla nadie queda BLOQUEADO. La liquidación y el cuadre son los mismos de las demás mesas.
- **(2026-12-17) Control en la mesa** (revisión de QA, `docs/qa/2026-12-17-revision.md`):
  - **Fichas en juego** = fichas de los movimientos que cuentan (autorizados, ni rechazados ni anulados)
    − las fichas anotadas a los que ya se fueron. **Un jugador que se va antes no puede irse con más
    fichas de las que hay en juego.** La salida se puede **corregir** con motivo (el jugador vuelve a la
    mesa y se anota otra vez); queda en `audit_log`.
  - **Una foto es el comprobante de un solo movimiento.** No se acepta una foto (misma huella SHA-256) que
    ya respalda otro movimiento vigente; sí la de uno rechazado o anulado (por ejemplo, para registrarlo
    bien).
  - **BLOQUEADO es en todas las mesas:** un jugador con un movimiento sin resolver en una mesa abierta no
    puede comprar en ninguna otra.
  - **La entrada no se anula mientras haya recargas o add-ons vigentes** de ese jugador en esa mesa: se
    anulan primero esos.
- **(v2) Orden de asiento:** el orden en que cada jugador entró a la partida. Es la clave estable de desempate.

## Reglas

1. **Mesa libre:** cada jugador recibe una parte del pozo **proporcional a sus fichas finales**:
   `premio_i = pozo × fichas_i / suma de fichas finales`.
   Así los $100.000 de la casa se descuentan en proporción a las fichas, como se acordó.
   Si la suma de fichas finales no coincide con las fichas vendidas, se muestra un aviso antes de confirmar (se reparte igual con las fichas contadas).
   Si la suma de fichas finales es 0: error, no se puede liquidar.
2. **Torneo:** `premio del puesto k = pozo × %k`. Los % deben sumar exactamente 100. Cada puesto pagado debe tener un jugador y no se puede repetir.
   **(v2)** Los % se guardan como enteros en **puntos básicos** (100 % = 10.000), para permitir valores como 33,33 %. No puede haber más puestos pagados que jugadores.
3. **Gastos:** **(2026-12-17) El dueño decidió que los gastos de comida y trago no van en la app** (`06` #13,
   DT-012). La app no tiene pantalla de gastos y la lista siempre llega vacía; esta regla y los casos con
   gastos se conservan porque `core` sigue sabiendo liquidarlos, por si un día se activan.
   El total de gastos se divide **por partes iguales** entre los jugadores de la mesa. Si un jugador pagó un gasto de su bolsillo, se le reembolsa ese monto.
   **(v2)** Cada gasto guarda la **lista de quiénes lo comparten** y se reparte por separado (residuo mayor por gasto). Quién entra en esa lista por defecto es una decisión de negocio (ver `06`, #13); `core` solo reparte entre la lista que recibe.
4. **Neto de cada jugador:** `neto = premio − su parte de gastos + lo que pagó en gastos`.
   - Neto > 0: la banca le paga.
   - Neto < 0: el jugador le paga a la banca antes de irse (si no paga, queda como deuda).
5. **Resultado del juego** (para ranking): `resultado = premio − lo que puso`. No incluye los gastos de comida o trago.
6. **Redondeo:** todo en pesos enteros. Cuando un reparto deja fracciones, se usa el **método del residuo mayor**: se redondea hacia abajo y los pesos que sobran se asignan a las partes con mayor fracción. La suma siempre da exacta.
   **(v2) Desempate:** si dos partes tienen la misma fracción, el peso va primero a la que aparece antes: en mesa libre y gastos, por **orden de asiento**; en torneo, al **mejor puesto**. Los productos intermedios (`pozo × fichas`) se calculan con enteros grandes (`BigInt`) para no perder precisión.
7. **Cuadre obligatorio:** `Entró = cuota de la casa + gastos pagados por la banca + suma de los netos`. Si no da, la mesa no se cierra (es un error de programación, debe tener prueba).
8. **Cuadre por cuenta:** para cada medio de pago (efectivo, Nequi, Daviplata, banco):
   `debe haber = entró por ese medio − pagos hechos por ese medio − gastos pagados por la banca con ese medio + pagos recibidos de jugadores por ese medio`.
   **(v2)** Se interpreta como el **movimiento neto de la noche** en cada cuenta, no como el saldo total (la cuenta del banquero puede tener plata propia). Puede dar negativo. "Pagos hechos" incluye el pago a la casa. Las deudas de noches anteriores que se pagan o cobran esta noche se muestran en una **línea aparte** del cuadre de esta noche; no entran en su liquidación ni en su ranking.
   Comprobación: la suma de los movimientos de todas las cuentas = lo que la banca todavía debe al finalizar − lo que todavía le deben.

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
- **(v2) Compras por jugador** (para probar el ranking): P1 entrada + 2 recompras + add-on (180.000); P2 entrada + 1 recompra + add-on (130.000); P3 entrada + 1 recompra + add-on (130.000); P4 entrada + add-on (80.000); P5 entrada + add-on (80.000); P6 solo entrada (50.000). Puestos: 1.º P2, 2.º P5, 3.º P1.
- Resultados: P1 −70.000 · P2 +145.000 · P3 −130.000 · P4 −80.000 · P5 +85.000 · P6 −50.000. Suma −100.000 = cuota de la casa.

## Caso de prueba 3 — Errores y avisos

- % de premios que suman 99 → error "Los porcentajes de premios deben sumar 100 %".
- Dos jugadores en el puesto 1 → error.
- Falta el puesto 3 → error.
- Mesa libre con todas las fichas finales en 0 → error.
- Fichas contadas ≠ vendidas → aviso, no error.
- Cuota de la casa mayor que lo que entró → se limita y avisa.
- Gasto de $100.000 entre 3 jugadores → partes 33.334 / 33.333 / 33.333 (suma exacta; el peso extra va al primero por orden de asiento).
- **(v2)** Más puestos pagados que jugadores → error.
- **(v2)** Premios 33,33 / 33,33 / 33,34 % (3.333 / 3.333 / 3.334 puntos básicos) con pozo de $100.000 → 33.330 / 33.330 / 33.340.

## Caso de prueba 4 (v2) — Cuadre por cuenta con varios medios y deuda

3 jugadores (orden de asiento X, Y, Z). 1 ficha = $10. Entrada $50.000 = 5.000 fichas. Recarga $50.000 = 5.000 fichas. Cuota de la casa $100.000.

- X: entrada por Nequi + recarga en efectivo = $100.000. Y: entrada por Daviplata = $50.000. Z: entrada por banco + recarga por Nequi = $100.000.
- Entró $250.000 (efectivo 50.000, Nequi 100.000, Daviplata 50.000, banco 50.000). Pozo $150.000. Fichas vendidas 25.000.
- Fichas finales: X 0, Y 15.000, Z 10.000.
- Gasto: $30.000 de comida, **pagado por la banca en efectivo**, compartido por los tres ($10.000 cada uno).

| Jugador | Puso | Premio | Parte gastos | Neto | Resultado |
|---|---|---|---|---|---|
| X | 100.000 | 0 | 10.000 | −10.000 (paga) | −100.000 |
| Y | 50.000 | 90.000 | 10.000 | 80.000 | +40.000 |
| Z | 100.000 | 60.000 | 10.000 | 50.000 | −40.000 |

Regla 7: 250.000 = 100.000 (casa) + 30.000 (gastos de la banca) + 120.000 (netos). ✓

Pagos: casa $100.000 por banco (hecho); Y $80.000 por Nequi (hecho); X paga $10.000 por Daviplata (recibido); **Z no se paga** → al finalizar queda deuda de la banca con Z por +$50.000.

| Cuenta | Cálculo | Movimiento de la noche |
|---|---|---|
| Efectivo | 50.000 − 30.000 (gasto) | +20.000 |
| Nequi | 100.000 − 80.000 (pago a Y) | +20.000 |
| Daviplata | 50.000 + 10.000 (recibido de X) | +60.000 |
| Banco | 50.000 − 100.000 (casa) | −50.000 |
| **Total** | | **+50.000** = deuda pendiente con Z ✓ |

Noche siguiente: la banca le paga a Z los $50.000 por Nequi. En el cuadre de esa noche aparece en la línea "Deudas de noches anteriores": Nequi −50.000. No cambia la liquidación ni el ranking de esa noche.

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

### Reglas formales del reloj (v2)

En el modelo solo APK no hay servidor: la hora es la del celular del banquero. El estado guardado es `niveles`, `estado` (`sin_iniciar`, `corriendo`, `pausado`), `nivel_ancla`, `inicio_ancla` (ms), y `pausado_desde` (ms o vacío). La `pausa_acumulada` deja de hacer falta: al reanudar se re-ancla.

- **Derivar, no escribir.** El nivel actual se **calcula**: desde `nivel_ancla` se resta la duración de cada nivel al tiempo transcurrido hasta que sobre menos que un nivel. Nadie tiene que oprimir nada para que suban las ciegas, y no se acumula atraso: el nivel N+1 empieza exactamente en `inicio + duración del nivel N + pausas`. Esto reemplaza "el banquero avanza al siguiente nivel".
- **Re-anclar:** toda acción del banquero (pausar, reanudar, saltar, volver, ajustar) primero fija el nivel derivado como nuevo ancla y después aplica el cambio.
- **Último nivel:** al vencer, el restante queda en 0 y el reloj marca "terminado"; no se pasa del final. La alarma suena una sola vez.
- **Saltar:** pasa al siguiente nivel con su tiempo completo. **Volver:** pasa al anterior con su tiempo completo. En el primer nivel, volver reinicia el nivel.
- **Ajustar tiempo:** suma o resta segundos al restante del nivel actual; el restante queda entre 0 y la duración del nivel.
- **Descansos:** son niveles con `descanso = sí`. Al entrar a un descanso, la alarma dice "Descanso"; al salir, "Suben las ciegas".
- **Aviso previo:** N segundos antes de cada cambio de nivel (configurable; 0 = sin aviso).
- **Cambios de hora del celular:** la app compara el reloj del sistema con un reloj monotónico; si difieren más de 5 segundos, muestra un aviso al banquero.

Casos de prueba adicionales: un descanso entre niveles; tres niveles seguidos sin tocar nada (se derivan solos); volver desde el primer nivel; ajustar +60 s y −600 s (se limita a 0); pausar dentro de un descanso.
