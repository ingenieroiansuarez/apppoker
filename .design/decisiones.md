# Decisiones de diseño

- Acciones positivas (abrir mesa, autorizar) en **verde paño**; el **rojo** es la marca (logo, pestaña activa, fichas) y también lo destructivo y BLOQUEADO. Lo destructivo siempre lleva confirmación y texto explícito, así el rojo no confunde.
- Fuentes empaquetadas (Fontsource): la app no usa internet.
- Sin vibración por ahora: necesitaría otro permiso de Android.
- `prefers-reduced-motion`: el splash se vuelve un fundido corto y no hay giros ni conteos.
- Lo destructivo (Rechazar, Anular) va con borde rojo y sin relleno; el relleno rojo es solo de marca ("Nueva mesa libre", "Agregar jugador") y de BLOQUEADO.
- La mesa de paño en la pantalla de la mesa: los puestos alrededor son un atajo para el dedo y van ocultos para los lectores de pantalla; la lista de jugadores debajo es la versión accesible (mismas acciones).
- Cada jugador es una ficha con sus iniciales; el color sale del nombre, así siempre es el mismo.
- El monto del pozo cuenta hacia arriba cuando cambia (0,7 s); con movimiento reducido cambia de una.
- El ícono y el arranque nativo se generan desde `apps/app/resources/` (SVG → PNG con Playwright y Pillow), porque `@capacitor/assets` no instala `sharp` en este entorno.
