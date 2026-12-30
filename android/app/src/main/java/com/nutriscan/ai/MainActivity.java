package com.nutriscan.ai;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(android.os.Bundle state) {
        registerPlugin(PackagedFoods.class);
        registerPlugin(GoogleAccount.class);
        // Direct APK build. Register PlayUpdates only in a verified Play distribution.
        super.onCreate(state);
    }
}
