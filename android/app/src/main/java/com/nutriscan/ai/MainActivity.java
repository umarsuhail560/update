package com.nutriscan.ai;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(android.os.Bundle state) {
        registerPlugin(PackagedFoods.class);
        registerPlugin(GoogleAccount.class);
        // Direct APK build. Register PlayUpdates only in a verified Play distribution.
        super.onCreate(state);
        getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) {
            private boolean pending;
            @Override public void handleOnBackPressed() {
                if (pending) return;
                pending = true;
                getBridge().getWebView().evaluateJavascript(
                    "window.dispatchEvent(new Event('nutriscan-back',{cancelable:true}))",
                    unhandled -> {
                        pending = false;
                        if ("true".equals(unhandled) && !isFinishing()) moveTaskToBack(true);
                    });
            }
        });
    }
}
