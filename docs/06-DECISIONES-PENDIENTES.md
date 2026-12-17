# 06 — Decisiones pendientes

Preguntas que el dueño del proyecto debe responder. Claude las pregunta cuando el hito correspondiente las necesite, no antes.

Decisiones ya tomadas: #4, #5, #6 y #13 (respondidas el 2026-12-17), #2 (repo `ingenieroiansuarez/apppoker`, público para que GitHub Actions no tenga límite de minutos), modelo solo APK (v2). Las decisiones técnicas están en `07`.

| # | Pregunta | Hito | Propuesta por defecto |
|---|---|---|---|
| 1 | Nombre de la app (aparece en el APK) | H1 | "Cuentas Póker" |
| 2 | URL del repositorio de GitHub | H0 | (el dueño la pasa al iniciar) |
| 3 | ~~¿En qué cuentas se crean Supabase y Vercel?~~ **Obsoleta (v2):** no hay servidor en la fase 1 | — | — |
| 4 | Mesa libre: si un jugador se va antes de terminar, ¿se le paga en ese momento o al cierre? Pagarle antes obliga a estimar la parte de la casa y de los gastos | H2 | **Respondida:** se registran sus fichas al salir y se le paga al cierre |
| 5 | ¿La cuota fija de la casa aplica igual en torneos y en mesa libre? | H2 | **Respondida:** sí, $100.000 por noche en ambos, editable |
| 6 | Valor por defecto de la ficha en mesa libre | H2 | **Respondida:** $100.000 son 10.000 fichas, o sea 1 ficha = $10 (editable) |
| 7 | Torneos: ¿límite de recompras por jugador? | H3 | Sin límite, el banquero cierra el periodo |
| 8 | Estructura de ciegas por defecto y duración de los niveles | H4 | **Se usó la propuesta (DT-018):** 15 minutos por nivel, 12 niveles, descanso de 10 minutos cada 6 niveles, aviso 1 minuto antes; la ciega grande inicial es 1/100 de las fichas de la entrada. Todo editable |
| 9 | Sonido de la alarma | H4 | Campana fuerte + vibración |
| 10 | ¿Más de un banquero por grupo, o un suplente? | H5 | **(v2)** Un banquero por celular; el suplente recibe el celular o un respaldo. Varios banqueros: fase 3 |
| 11 | ¿Publicar en Play Store más adelante? | H6 | No por ahora; APK desde GitHub Releases |
| 12 | ¿Sellar en blockchain también las partidas anteriores a la fase 2? | Fase 2 | Sí |
| 13 | **(v2)** ¿Entre quiénes se reparte un gasto? | H2 | **Respondida:** los gastos de comida y trago **no van en la app** (ver DT-012) |
| 14 | **(v2)** Si el banquero o la casa no juegan, ¿comparten los gastos? | H2 | **Obsoleta:** los gastos no van en la app (#13) |
| 15 | **(v2)** Celular del banquero (modelo y versión de Android) para probar el APK | H1 | **Respondida:** Samsung Galaxy Z Flip7 (SM-F766B), Android 17, One UI 9.0 |
