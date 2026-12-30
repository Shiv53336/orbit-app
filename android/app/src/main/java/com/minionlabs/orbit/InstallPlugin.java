package com.minionlabs.orbit;

import com.android.installreferrer.api.InstallReferrerClient;
import com.android.installreferrer.api.InstallReferrerStateListener;
import com.android.installreferrer.api.ReferrerDetails;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.atomic.AtomicBoolean;

/**
 * What the Google Play link that installed Orbit carried (its "referrer"): the invite someone came for
 * (lib/installInvite.ts). Nothing is sent anywhere, and no permission is asked of the person.
 * Resolves empty when the phone has no such record (installed from a file, or no Play Store); rejects when Play
 * can't be reached now, so the web app asks again on the next start.
 */
@CapacitorPlugin(name = "OrbitInstall")
public class InstallPlugin extends Plugin {
    @PluginMethod
    public void referrer(PluginCall call) {
        final InstallReferrerClient client = InstallReferrerClient.newBuilder(getContext()).build();
        // Play may answer and then drop the connection: the call is answered once
        final AtomicBoolean answered = new AtomicBoolean();
        try {
            client.startConnection(new InstallReferrerStateListener() {
                @Override
                public void onInstallReferrerSetupFinished(int code) {
                    if (!answered.compareAndSet(false, true)) return;
                    try {
                        if (code == InstallReferrerClient.InstallReferrerResponse.OK) {
                            ReferrerDetails details = client.getInstallReferrer();
                            JSObject out = new JSObject();
                            out.put("referrer", details.getInstallReferrer());
                            out.put("begunAt", details.getInstallBeginTimestampSeconds());
                            call.resolve(out);
                        } else if (code == InstallReferrerClient.InstallReferrerResponse.FEATURE_NOT_SUPPORTED) {
                            call.resolve(new JSObject());
                        } else {
                            call.reject("Google Play didn't answer: " + code);
                        }
                    } catch (Exception e) {
                        call.reject("Couldn't read the install link", e);
                    } finally {
                        close(client);
                    }
                }

                @Override
                public void onInstallReferrerServiceDisconnected() {
                    if (answered.compareAndSet(false, true)) call.reject("Google Play went away");
                }
            });
        } catch (Exception e) {
            if (answered.compareAndSet(false, true)) call.reject("Couldn't ask Google Play", e);
        }
    }

    private static void close(InstallReferrerClient client) {
        try {
            client.endConnection();
        } catch (Exception ignored) {
            // Never opened, or closed already
        }
    }
}
