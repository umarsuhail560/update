package com.nutriscan.ai;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(android.os.Bundle state) {
        registerPlugin(PackagedFoods.class);
        registerPlugin(GoogleAccount.class);
        registerPlugin(PlayUpdates.class);
        super.onCreate(state);
    }
}
