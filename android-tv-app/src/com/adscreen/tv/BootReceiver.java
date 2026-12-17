package com.adscreen.tv;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || "android.intent.action.QUICKBOOT_POWERON".equals(action)
                || "com.htc.intent.action.QUICKBOOT_POWERON".equals(action)) {
            SharedPreferences prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
            boolean autoStart = prefs.getBoolean(MainActivity.KEY_AUTO_START, true);
            String serverUrl = prefs.getString(MainActivity.KEY_SERVER_URL, "");
            if (autoStart && serverUrl != null && !serverUrl.trim().isEmpty()) {
                Intent launch = new Intent(context, MainActivity.class);
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                try {
                    context.startActivity(launch);
                } catch (Exception ignored) {
                    // Android 10+ may restrict background start if SYSTEM_ALERT_WINDOW is not granted yet
                }
            }
        }
    }
}
