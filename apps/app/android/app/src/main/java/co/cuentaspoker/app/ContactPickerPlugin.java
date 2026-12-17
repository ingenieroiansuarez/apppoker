package co.cuentaspoker.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Abre la lista de contactos del celular para escoger a un jugador y devuelve su nombre y celular.
 * Usa el selector del sistema (ACTION_PICK): Android le da a la app permiso de leer solo el contacto
 * escogido, así que la app no pide READ_CONTACTS ni ve la libreta completa.
 */
@CapacitorPlugin(name = "ContactPicker")
public class ContactPickerPlugin extends Plugin {

    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
        try {
            startActivityForResult(call, intent, "picked");
        } catch (ActivityNotFoundException error) {
            call.reject("Este celular no tiene una app de contactos.");
        }
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        JSObject answer = new JSObject();
        if (uri == null) {
            answer.put("cancelled", true);
            call.resolve(answer);
            return;
        }
        String[] columns = {
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        };
        try (Cursor cursor = getContext().getContentResolver().query(uri, columns, null, null, null)) {
            if (cursor == null || !cursor.moveToFirst()) {
                call.reject("No se pudo leer el contacto.");
                return;
            }
            answer.put("cancelled", false);
            answer.put("name", cursor.getString(0));
            answer.put("phone", cursor.getString(1));
            call.resolve(answer);
        } catch (SecurityException error) {
            call.reject("El celular no dejó leer el contacto.");
        }
    }
}
