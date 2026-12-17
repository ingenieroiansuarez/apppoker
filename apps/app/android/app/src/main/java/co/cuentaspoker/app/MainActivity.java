package co.cuentaspoker.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /**
     * Canal de las alarmas del torneo. Se crea aquí y no desde JavaScript porque el plugin
     * de notificaciones usa el volumen de notificaciones; este usa el volumen de ALARMA
     * (el del despertador) y un sonido propio, largo y fuerte (res/raw/alarma_torneo.wav).
     * Android no deja cambiar el sonido de un canal ya creado: si cambia, sube la versión del id.
     */
    static final String ALARM_CHANNEL_ID = "alarmas_torneo_v1";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Los plugins propios de la app se registran antes de que arranque el puente.
        registerPlugin(ContactPickerPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        createAlarmChannel();
    }

    private void createAlarmChannel() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(ALARM_CHANNEL_ID) != null) return;

        NotificationChannel channel = new NotificationChannel(
            ALARM_CHANNEL_ID,
            "Alarmas del torneo",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Suben las ciegas y otros avisos de la mesa. Usa el volumen de alarma.");
        Uri sound = Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + getPackageName() + "/raw/alarma_torneo");
        AudioAttributes attributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        channel.setSound(sound, attributes);
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[] { 0, 600, 200, 600, 200, 600 });
        channel.enableLights(true);
        channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);
    }
}
