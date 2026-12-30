package com.nutriscan.ai;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.appupdate.*;
import com.google.android.play.core.install.model.*;

@CapacitorPlugin(name = "PlayUpdates")
public class PlayUpdates extends Plugin {
    private AppUpdateManager manager;

    @Override public void load() {
        manager = AppUpdateManagerFactory.create(getContext());
    }

    @PluginMethod public void check(PluginCall call) {
        manager.getAppUpdateInfo().addOnSuccessListener(info -> {
            JSObject result = new JSObject();
            result.put("available", info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE);
            result.put("code", info.availableVersionCode());
            result.put("immediate", info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE));
            call.resolve(result);
        }).addOnFailureListener(e -> call.reject("Google Play unavailable", e));
    }

    private void launch(AppUpdateInfo info, PluginCall call) {
        try {
            boolean started = manager.startUpdateFlowForResult(info, getActivity(),
                AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build(), 6192);
            if (call != null) {
                if (started) call.resolve();
                else call.reject("Update unavailable");
            }
        } catch (Exception e) {
            if (call != null) call.reject("Cannot launch update", e);
        }
    }

    @PluginMethod public void start(PluginCall call) {
        manager.getAppUpdateInfo().addOnSuccessListener(info -> launch(info, call))
            .addOnFailureListener(e -> call.reject("Update check failed", e));
    }

    @Override protected void handleOnResume() {
        manager.getAppUpdateInfo().addOnSuccessListener(info -> {
            if (info.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS)
                launch(info, null);
        });
    }
}
