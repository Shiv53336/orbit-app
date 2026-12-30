package com.minionlabs.orbit;

import android.content.Intent;
import android.content.res.Configuration;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Log;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;

/**
 * "Share to Orbit" (UX-29): a PDF, a screenshot or text shared from another app is copied into
 * the app's cache under shared/, with shared/pending.json describing it. The web app reads that
 * through the Filesystem plugin (Directory.Cache) on start, on resume and on the "orbitshare"
 * window event, asks which trip it's for, then opens the import with it. No extra plugin.
 */
public class MainActivity extends BridgeActivity {
    private static final String TAG = "OrbitShare";
    private static final long MAX_BYTES = 25L * 1024 * 1024;
    /** What copy() answers for a file over MAX_BYTES */
    private static final long TOO_BIG = -1;
    /** As many photos as the import reads in one go (lib/import/gemini.ts MAX_IMAGES) */
    private static final int MAX_FILES = 12;

    /** True while Capacitor starts up: it hands the launch intent to onNewIntent then too */
    private boolean starting;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        starting = true;
        registerPlugin(GalleryPlugin.class);
        registerPlugin(InstallPlugin.class);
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

    /**
     * The phone turned light or dark while Orbit is open. The activity isn't restarted for that (uiMode is in
     * configChanges), so its DayNight theme is read again here, before the web view looks at it: that is
     * where the web view's prefers-color-scheme comes from (Look: Auto, in Profile).
     */
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        getTheme().applyStyle(R.style.AppTheme_NoActionBar, true);
        super.onConfigurationChanged(newConfig);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (starting) return;
        if (takeShare(intent) && bridge != null) bridge.triggerWindowJSEvent("orbitshare");
    }

    /** Saves what was shared for the web app to pick up. True when there was something. */
    private boolean takeShare(Intent intent) {
        if (intent == null || !(Intent.ACTION_SEND.equals(intent.getAction()) || Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction()))) return false;
        try {
            File dir = new File(getCacheDir(), "shared");
            if (!dir.exists() && !dir.mkdirs()) return false;
            JSONObject info = new JSONObject();
            String type = intent.getType() == null ? "" : intent.getType();
            boolean several = Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction());
            ArrayList<Uri> uris = several ? intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM) : null;
            Uri uri = several ? null : (Uri) intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (several) {
                // The pages of one plan, as photos: read together, in the order they were picked
                if (uris == null || uris.isEmpty()) return false;
                JSONArray items = new JSONArray();
                for (Uri one : uris) {
                    if (items.length() >= MAX_FILES) break;
                    if (one == null) continue;
                    JSONObject item = take(one, type, dir, items.length());
                    if (item == null) continue;
                    if (item.optBoolean("tooBig")) {
                        info.put("tooBig", true);
                        info.put("name", item.optString("name"));
                        break;
                    }
                    items.put(item);
                }
                if (items.length() == 0 && !info.optBoolean("tooBig")) return false;
                if (!info.optBoolean("tooBig")) info.put("items", items);
            } else if (uri == null) {
                String text = intent.getStringExtra(Intent.EXTRA_TEXT);
                if (text == null || text.trim().isEmpty()) return false;
                info.put("text", text.length() > 200_000 ? text.substring(0, 200_000) : text);
                String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
                if (subject != null) info.put("name", subject);
            } else {
                JSONObject item = take(uri, type, dir, 0);
                if (item == null) return false;
                info = item;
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

    /** One shared file copied into the cache and described; {tooBig} when it is over the limit, null when there is nothing in it. */
    private JSONObject take(Uri uri, String type, File dir, int n) throws Exception {
        String name = displayName(uri);
        String mime = getContentResolver().getType(uri);
        if (mime == null || mime.isEmpty()) mime = type;
        String ext = mime.equals("application/pdf") ? ".pdf" : mime.startsWith("image/") ? ".img" : ".txt";
        File out = new File(dir, "file-" + System.currentTimeMillis() + "-" + n + ext);
        JSONObject item = new JSONObject();
        item.put("name", name == null ? out.getName() : name);
        long size = copy(uri, out);
        if (size == TOO_BIG) {
            // Said in the app: opening it as if nothing was shared leaves people guessing
            if (!out.delete()) Log.w(TAG, "Couldn't delete a shared file that is too big");
            item.put("tooBig", true);
            return item;
        }
        if (size <= 0) return null;
        item.put("path", "shared/" + out.getName());
        item.put("mime", mime);
        item.put("bytes", size);
        return item;
    }

    private long copy(Uri uri, File out) throws Exception {
        long total = 0;
        try (InputStream in = getContentResolver().openInputStream(uri); OutputStream os = new FileOutputStream(out)) {
            if (in == null) return 0;
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > MAX_BYTES) return TOO_BIG;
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
