package com.minionlabs.orbit;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Log;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * "Share to Orbit" (UX-29): a PDF, a screenshot or text shared from another app is copied into
 * the app's cache under shared/, with shared/pending.json describing it. The web app reads that
 * through the Filesystem plugin (Directory.Cache) on start, on resume and on the "orbitshare"
 * window event, asks which trip it's for, then opens the import with it. No extra plugin.
 */
public class MainActivity extends BridgeActivity {
    private static final String TAG = "OrbitShare";
    private static final long MAX_BYTES = 25L * 1024 * 1024;

    /** True while Capacitor starts up: it hands the launch intent to onNewIntent then too */
    private boolean starting;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        starting = true;
        super.onCreate(savedInstanceState);
        starting = false;
        // Draw under the status and navigation bars on every Android version; the
        // web app pads itself with the safe-area insets (SystemBars, insetsHandling "css").
        // After super.onCreate: BridgeActivity swaps the splash theme for AppTheme.NoActionBar
        // there, and enabling edge-to-edge first built the window with the splash theme's
        // action bar (a dark "Orbit" bar with the stretched splash logo).
        EdgeToEdge.enable(this);
        // Only a fresh launch: after a rotation or a restore the share was already taken
        if (savedInstanceState == null) takeShare(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (starting) return;
        if (takeShare(intent) && bridge != null) bridge.triggerWindowJSEvent("orbitshare");
    }

    /** Saves what was shared for the web app to pick up. True when there was something. */
    private boolean takeShare(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return false;
        try {
            File dir = new File(getCacheDir(), "shared");
            if (!dir.exists() && !dir.mkdirs()) return false;
            JSONObject info = new JSONObject();
            String type = intent.getType() == null ? "" : intent.getType();
            Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (uri == null) {
                String text = intent.getStringExtra(Intent.EXTRA_TEXT);
                if (text == null || text.trim().isEmpty()) return false;
                info.put("text", text.length() > 200_000 ? text.substring(0, 200_000) : text);
                String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
                if (subject != null) info.put("name", subject);
            } else {
                String name = displayName(uri);
                String mime = getContentResolver().getType(uri);
                if (mime == null || mime.isEmpty()) mime = type;
                String ext = mime.equals("application/pdf") ? ".pdf" : mime.startsWith("image/") ? ".img" : ".txt";
                File out = new File(dir, "file-" + System.currentTimeMillis() + ext);
                long size = copy(uri, out);
                if (size <= 0) return false;
                info.put("path", "shared/" + out.getName());
                info.put("name", name == null ? out.getName() : name);
                info.put("mime", mime);
                info.put("bytes", size);
            }
            info.put("at", System.currentTimeMillis());
            try (OutputStream os = new FileOutputStream(new File(dir, "pending.json"))) {
                os.write(info.toString().getBytes(StandardCharsets.UTF_8));
            }
            // Handled: a rotation or a return to the app doesn't share it again
            setIntent(new Intent(Intent.ACTION_MAIN));
            return true;
        } catch (Exception e) {
            Log.w(TAG, "Couldn't take the shared item", e);
            return false;
        }
    }

    private long copy(Uri uri, File out) throws Exception {
        long total = 0;
        try (InputStream in = getContentResolver().openInputStream(uri); OutputStream os = new FileOutputStream(out)) {
            if (in == null) return 0;
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > MAX_BYTES) throw new Exception("Shared file is over 25 MB");
                os.write(buf, 0, n);
            }
        }
        return total;
    }

    private String displayName(Uri uri) {
        try (Cursor c = getContentResolver().query(uri, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {
            // Some apps share without a name
        }
        return null;
    }
}
