package com.kliniktv.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Cihaz açılınca (ve uygulama güncellenince) ekranı başlatır. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Intent i = new Intent(context, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        try {
            context.startActivity(i);
        } catch (Exception ignored) {
            // Android 10+: "Diğer uygulamaların üzerinde göster" izni yoksa engellenebilir.
            // Bu durumda uygulamayı varsayılan ana ekran yapmak en sağlam yoldur (KURULUM.md).
        }
    }
}
