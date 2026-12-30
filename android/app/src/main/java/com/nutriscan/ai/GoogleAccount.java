package com.nutriscan.ai;

import android.os.CancellationSignal;
import androidx.core.content.ContextCompat;
import androidx.credentials.*;
import androidx.credentials.exceptions.*;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

@CapacitorPlugin(name = "GoogleAccount")
public class GoogleAccount extends Plugin {
    // Public OAuth web client ID for the Firebase project.
    private static final String CLIENT_ID =
        "151486498554-hnbdael909oarsdugft6qhbkdag7h4cv.apps.googleusercontent.com";

    @PluginMethod
    public void choose(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                GetSignInWithGoogleOption option =
                    new GetSignInWithGoogleOption.Builder(CLIENT_ID).build();
                GetCredentialRequest request = new GetCredentialRequest.Builder()
                    .addCredentialOption(option).build();
                CredentialManager.create(getActivity()).getCredentialAsync(
                    getActivity(), request, new CancellationSignal(),
                    ContextCompat.getMainExecutor(getActivity()),
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override public void onResult(GetCredentialResponse response) {
                            Credential credential = response.getCredential();
                            if (!(credential instanceof CustomCredential) ||
                                !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                                call.reject("Unexpected credential.", "google/unavailable");
                                return;
                            }
                            try {
                                String token = GoogleIdTokenCredential.createFrom(credential.getData()).getIdToken();
                                JSObject result = new JSObject();
                                result.put("idToken", token);
                                call.resolve(result);
                            } catch (Exception e) {
                                call.reject("Google could not verify this account.", "google/unavailable");
                            }
                        }
                        @Override public void onError(GetCredentialException error) {
                            if (error instanceof GetCredentialCancellationException) {
                                call.reject("Account selection canceled.", "google/canceled");
                            } else if (error instanceof NoCredentialException) {
                                call.reject("No Google account available.", "google/no-account");
                            } else {
                                call.reject("Google account chooser unavailable.", "google/unavailable");
                            }
                        }
                    });
            } catch (Exception e) {
                call.reject("Google account chooser unavailable.", "google/unavailable");
            }
        });
    }
}
