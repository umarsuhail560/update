package com.nutriscan.ai;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(android.os.Bundle state) {
        registerPlugin(PackagedFoods.class);
        super.onCreate(state);
    }
}
