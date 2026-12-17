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

| Pieza             | Para qué                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `Button`          | `primary` (verde), `brand` (rojo), `secondary`, `danger` (borde rojo), `ghost` (volver). Admite `icon`. |
| `Section`         | Tarjeta `.surface` con título; `aside` para un conteo o una etiqueta.                                   |
| `ChipAvatar`      | Cada jugador es una ficha con sus iniciales; `blocked` late en rojo, `faded` para el que se fue.        |
| `Money`           | Monto que cuenta hacia arriba al cambiar.                                                               |
| `Badge`, `Notice` | Etiquetas (BLOQUEADO) y avisos de lo que acaba de pasar.                                                |
| `StepChips`       | Pasos de un movimiento: Método → Foto → PIN → Autorizar.                                                |
| `PinPad`          | Teclas redondas; los puntos son fichas rojas; tiembla si el PIN está malo.                              |

Íconos: `Icon` en `src/brand.tsx`, de trazo, hechos a mano (sin librería).

## Movimiento

- Entrada (`Splash`): la ficha cae girando sobre el paño, rebota y aparece el nombre. 1,9 s, se salta con un toque.
- Pestañas: el indicador rojo se desliza entre pestañas (`motion`, `layoutId`).
- Tarjetas: suben al aparecer (`animate-rise`, 420 ms, `ease-out-quint`).
- Todo respeta `prefers-reduced-motion`: el splash es un fundido de 0,5 s y no hay giros ni conteos.
- Solo se animan `transform` y `opacity`.

## La mesa

`PokerTable` en `screens/session-screen.tsx`: un óvalo de paño con riel negro y filo rojo, el pozo
en el centro y los jugadores como fichas alrededor (el puesto 1 abajo). Los puestos son un atajo
para el dedo; la lista de jugadores de debajo es la versión accesible.

## Ícono y arranque nativo

Las fuentes están en `apps/app/resources/` (`icon.svg`, `splash.svg` y sus PNG). Al cambiarlas,
se vuelven a generar los PNG de `android/app/src/main/res/` en los mismos tamaños.
El arranque de Android 12+ usa `windowSplashScreenBackground` negro.
