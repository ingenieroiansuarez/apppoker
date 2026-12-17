# Instalar el APK en el celular del banquero

El APK lo compila GitHub Actions en cada PR y en cada cambio a `main`. No hay tienda de aplicaciones.

## 1. Descargar

1. En el navegador del celular, abre la pestaña **Actions** del repo:
   <https://github.com/ingenieroiansuarez/apppoker/actions/workflows/android.yml>.
   Tienes que haber iniciado sesión en GitHub.
2. Entra a la corrida más reciente que tenga ✅.
3. Abajo, en **Artifacts**, toca `cuentas-poker-0.1.N`. Se descarga un `.zip`.
4. Abre el `.zip` con **Mis archivos** y extrae el `.apk`.

## 2. Instalar

1. Toca el `.apk`. La primera vez, Android pide permiso: **Ajustes → Permitir de esta fuente**
   (activa “Instalar apps desconocidas” para Mis archivos o el navegador).
2. **Instalar**. Si Play Protect pregunta, elige “Instalar de todas formas”. La app está firmada con
   nuestra llave, pero no viene de la Play Store.
3. Cada versión nueva se instala encima de la anterior y conserva los datos. Para eso todas deben estar
   firmadas con la misma llave. **No desinstales la app:** se borraría la base.

## 3. Ajustes del Samsung (una vez)

Para que las alarmas suenen con la pantalla apagada:

- Ajustes → Aplicaciones → Cuentas Póker → Batería → **Sin restricciones**.
- Ajustes → Batería → Límites de uso en segundo plano: que la app **no** esté en “Aplicaciones en
  suspensión”.
- Ajustes → Aplicaciones → Cuentas Póker → Notificaciones: permitidas, y la categoría “Alarmas del
  torneo” con sonido.
- Ajustes → Aplicaciones → Cuentas Póker → **Alarmas y recordatorios**: permitido.

## 4. Prueba de H1 (autodiagnóstico)

1. Abre la app. La sección **Autodiagnóstico** debe decir “Todo bien: 12 de 12 chequeos pasaron”.
2. **Foto:** toca “Tomar foto de prueba”, toma una foto y acepta. Debe decir “Foto guardada y
   verificada” y mostrar su SHA-256.
3. **Alarmas:** toca “Programar 3 alarmas”, acepta los permisos, **apaga la pantalla** y espera. Deben
   sonar tres notificaciones, la primera a los 30 segundos y las otras dos 10 segundos después. Revisa
   también si se ven en la pantalla externa del Flip.

Si algo falla, toma un pantallazo y pásaselo a Claude.
