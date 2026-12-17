package co.cuentaspoker.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.os.Bundle;

/**
 * Android abre esta pantalla cuando alguien toca "Borrar datos" o "Administrar espacio" de la app en
 * los ajustes del celular. En vez de borrar la plata de todas las noches, avisa y manda a guardar un
 * respaldo. Para borrar de verdad hay que desinstalar, y Android pregunta si conservar los datos
 * (hasFragileUserData). Ver DT-014.
 */
public class ManageSpaceActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle("Aquí está la plata de todas las noches")
            .setMessage(
                "Cuentas Póker no borra sus datos desde aquí, para que no se pierdan las cuentas. " +
                "Si vas a cambiar de celular, abre la app y guarda un respaldo en Ajustes. " +
                "Los respaldos automáticos quedan en Documentos/CuentasPoker."
            )
            .setPositiveButton("Abrir la app", (dialog, which) -> {
                Intent open = new Intent(this, MainActivity.class);
                open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                startActivity(open);
                finish();
            })
            .setNegativeButton("Cerrar", (dialog, which) -> finish())
            .setOnCancelListener(dialog -> finish())
            .show();
    }
}
