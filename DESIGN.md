# DESIGN.md — Cuentas Póker

Dirección **"Paño y ficha"** (2026-12-17). La app se usa de noche, en la mesa, con una mano.
Negro de casino de fondo, el **paño verde** como superficie de juego y la **ficha roja** como marca.
Las referencias y las direcciones descartadas están en `.design/`.

## Marca

| Color                | Uso                                                                 | Token                |
| -------------------- | ------------------------------------------------------------------- | -------------------- |
| Negro `#0a0a0b`      | Fondo de toda la app, del ícono y del arranque                      | `ink-950`            |
| Rojo ficha `#e01e2f` | Logo, pestaña activa, botones de marca, BLOQUEADO                   | `chip-500` (300–900) |
| Verde paño `#0f6b3b` | La mesa, acciones que suman (abrir, autorizar, guardar), estados OK | `felt-700` (300–950) |
| Marfil `#f3ebdd`     | Texto principal y las incrustaciones de la ficha                    | `ivory-100`          |

- Reparto aproximado: 70 % negro, 20 % verde, 10 % rojo. El rojo nunca rellena un botón destructivo:
  **Rechazar** y **Anular** van con borde rojo (`variant="danger"`).
- El logo es la ficha (`ChipMark` en `src/brand.tsx`): ocho incrustaciones marfil, anillo punteado y `$`.

## Tipografía

- Títulos y montos: **Bricolage Grotesque** (`font-display`), peso 700–800.
- Texto: **Manrope** (`font-sans`).
- Los montos usan `.tabular` (cifras del mismo ancho).
- Las fuentes van empaquetadas (Fontsource): la app no usa internet.

## Piezas (`src/ui.tsx`)

| Pieza             | Para qué                                                                                                                                                                                                                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`          | Ficha en relieve: `primary` (verde), `brand` (rojo), `secondary`, `danger` (borde rojo), `ghost`. Admite `icon`, `size="lg"` (la acción principal de la pantalla, con la incrustación punteada) y `busy` (gira una ficha sin cambiar el ancho). |
| `BackButton`      | Volver: círculo con la flecha y a dónde se vuelve. Siempre arriba a la izquierda.                                                                                                                                                               |
| `Section`         | Tarjeta `.surface` con título; `aside` para un conteo o una etiqueta.                                                                                                                                                                           |
| `ChipAvatar`      | Cada jugador es una ficha con sus iniciales; `blocked` late en rojo, `faded` para el que se fue.                                                                                                                                                |
| `Money`           | Monto que cuenta al cambiar, da un golpecito y se tiñe: verde si sube, rojo si baja.                                                                                                                                                            |
| `Badge`, `Notice` | Etiquetas (BLOQUEADO) y avisos de lo que acaba de pasar. `Toast` flota opaco y se descarta deslizando.                                                                                                                                          |
| `StepChips`       | Pasos de un movimiento: Método → Foto → PIN → Autorizar.                                                                                                                                                                                        |
| `PinPad`          | Teclas redondas; los puntos son fichas rojas; tiembla si el PIN está malo.                                                                                                                                                                      |

Íconos: `Icon` en `src/brand.tsx`, de trazo, hechos a mano (sin librería).

## Botones ficha

Cada botón es una ficha vista de canto (técnica del "botón 3D" de Josh W. Comeau): un **canto**
oscuro abajo (`.btn-edge`) y la **cara** encima (`.btn-front`), levantada 4 px. Al tocarlo la cara
baja en 40 ms y sube en 420 ms con un rebote corto. Solo se mueve con `transform`. Los verdes y
rojos llevan un brillo que cruza la cara una vez al aparecer. Deshabilitado es plano y gris, para
que no se confunda con "cargando". El foco es un contorno marfil. Las clases viven en `index.css`
(`.btn-chip`, `.btn-primary`, `.btn-brand`, `.btn-secondary`, `.btn-danger`, `.btn-lg`).

## Movimiento

Cada animación revela (de dónde viene algo), conecta (causa y efecto) o explica (un cambio de
estado). Los tokens están en `src/motion-tokens.ts`: tres springs (`snappy` para pestañas y
botones, `panel` para pantallas, `bouncy` para fichas que caen, `soft` para avisos) y las curvas
`ease.out` (entra), `ease.in` (sale, más rápido) y `ease.inout`.

- Entrada (`Splash`): la ficha cae girando sobre el paño, rebota y aparece el nombre. 1,9 s, se salta con un toque.
- Paneles de la mesa: el nuevo entra 48 px desde el lado al que se va (más adentro desde la derecha, volver desde la izquierda).
- Al sentarse un jugador, su ficha cae girando en el puesto. Al anotar una compra, cuatro fichas vuelan del puesto al pozo y el pozo late.
- Reloj: la mecha del nivel se consume bajo el tiempo; el último minuto late cada segundo y los últimos 10 s brillan; al subir las ciegas la tarjeta destella (verde si es descanso) y las ciegas nuevas entran desde abajo. En pausa, los números respiran.
- PIN: cada dígito cae como una ficha en su hueco; el error tiembla.
- Pestañas: una pastilla roja suave se desliza detrás del ícono, que da un saltito.
- Tarjetas y listas: suben al aparecer (`animate-rise`), las filas en cascada de 35 ms (máximo 8).
- Todo respeta `prefers-reduced-motion`: sin giros, conteos, vuelos ni latidos.
- Solo se animan `transform` y `opacity` (salvo el splash, una sola vez).

## Vibración

`src/haptics.ts` (`@capacitor/haptics`, solo en el celular; nunca más de una cada 50 ms):
toque suave en botones y teclas del PIN, selección al cambiar de pestaña, golpe medio cuando las
fichas caen en el pozo, éxito o aviso con los avisos, error con el PIN malo, golpe fuerte en lo
destructivo y aviso cuando suben las ciegas (3, 2, 1 antes, con la app abierta).

## La mesa

`PokerTable` en `screens/session-screen.tsx`: un óvalo de paño con riel negro y filo rojo, el pozo
en el centro y los jugadores como fichas alrededor (el puesto 1 abajo). Los puestos son un atajo
para el dedo; la lista de jugadores de debajo es la versión accesible.

## Ícono y arranque nativo

Las fuentes están en `apps/app/resources/` (`icon.svg`, `splash.svg` y sus PNG). Al cambiarlas,
se vuelven a generar los PNG de `android/app/src/main/res/` en los mismos tamaños.
El arranque de Android 12+ usa `windowSplashScreenBackground` negro.
