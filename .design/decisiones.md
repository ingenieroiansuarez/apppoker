# Decisiones de diseño

- Acciones positivas (abrir mesa, autorizar) en **verde paño**; el **rojo** es la marca (logo, pestaña activa, fichas) y también lo destructivo y BLOQUEADO. Lo destructivo siempre lleva confirmación y texto explícito, así el rojo no confunde.
- Fuentes empaquetadas (Fontsource): la app no usa internet.
- Vibración con `@capacitor/haptics` (pulido del 17-dic-2026). Usa el permiso `VIBRATE`, que es normal: Android no le pregunta nada al usuario.
- `prefers-reduced-motion`: el splash se vuelve un fundido corto y no hay giros ni conteos.
- Lo destructivo (Rechazar, Anular) va con borde rojo y sin relleno; el relleno rojo es solo de marca ("Nueva mesa libre", "Agregar jugador") y de BLOQUEADO.
- La mesa de paño en la pantalla de la mesa: los puestos alrededor son un atajo para el dedo y van ocultos para los lectores de pantalla; la lista de jugadores debajo es la versión accesible (mismas acciones).
- Cada jugador es una ficha con sus iniciales; el color sale del nombre, así siempre es el mismo.
- El monto del pozo cuenta hacia arriba cuando cambia (0,7 s); con movimiento reducido cambia de una.
- El ícono y el arranque nativo se generan desde `apps/app/resources/` (SVG → PNG con Playwright y Pillow), porque `@capacitor/assets` no instala `sharp` en este entorno.

## Pulido del 17-dic-2026 (botones, movimiento y reloj)

Cuatro opiniones antes de tocar nada: una crítica visual, una propuesta de movimiento, un banquero
de verdad recorriendo la noche y una investigación de apps de referencia (Blinds Are Up, Poker
Blinds Timer de DazzleAppz, The Tournament Director, Blind Valet, Poker Night, PartyPot, Settle Up,
ExodeUI y el "botón 3D" de Josh W. Comeau). Lo que se hizo y por qué:

- Botones ficha en relieve: los cinco grises iguales del reloj no se distinguían y el verde no pasaba AA (2,9:1). Ahora el texto va sobre felt-700 con sombra (unos 6:1).
- Volver siempre arriba, en un círculo: "← La mesa" quedaba debajo de la barra de pestañas.
- Aviso opaco: el translúcido dejaba leer el cuadre a través.
- Barra de pestañas con menos rojo: el bloque rojo era la mancha más grande de la pantalla y competía con el botón de marca.
- Reloj como mando: anterior, el botón grande de arrancar o pausar, y siguiente. La mecha del nivel (idea de DazzleAppz) y el destello al subir las ciegas (Tournament Director).
- Pausar desde la tarjeta del reloj en la mesa ("¡pará, voy al baño!" costaba dos pantallas).
- Tarjeta propia de Alarmas con "Probar la alarma" (Blinds Are Up): el dueño no encontraba dónde se configuraban.
- Editor de niveles en grilla con encabezados: los montos se cortaban ("1.00C").
- Mesa sencilla sin números repetidos: el número ya está en la ficha.
- Estado vacío con el paño y la ficha que cae, en lugar de un "0" gigante y una tarjeta vacía.

Quedan anotadas para después (no son de este pulido): el cierre de la noche (H2.4), el reloj a
pantalla completa en horizontal o con el Flip medio doblado, "repetir la mesa del viernes", plantillas
de ciegas, la hoja "Ya se las di" al entregar fichas, el resumen de la noche para WhatsApp y la voz
al subir las ciegas.
