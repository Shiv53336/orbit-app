package com.minionlabs.orbit;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.text.format.DateFormat;
import android.util.Size;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Two things a WebView can't do with a photo (lib/native.ts): put it in the phone's gallery, where "Save" is expected
 * to put it, and read a HEIC picture, which many phones' cameras make. Files come and go through the app's own
 * cache/shared folder. No permission is needed: Android 10 and later let an app add its own pictures to the gallery,
 * and on older phones the web app opens the share sheet instead.
 * And one thing it isn't told: whether the phone's clock is set to 24 hours (lib/clock.ts).
 */
@CapacitorPlugin(name = "OrbitGallery")
public class GalleryPlugin extends Plugin {
    /** The album in the gallery */
    private static final String ALBUM = "Orbit";
    /** Longest side of a picture made from a HEIC one: 12 MP cameras stay whole, 200 MP ones don't run out of memory */
    private static final int MAX_SIDE = 4096;

    @PluginMethod
    public void can(PluginCall call) {
        JSObject out = new JSObject();
        out.put("gallery", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q);
        out.put("heic", Build.VERSION.SDK_INT >= Build.VERSION_CODES.P);
        call.resolve(out);
    }

    @PluginMethod
    public void clock(PluginCall call) {
        JSObject out = new JSObject();
        out.put("h24", DateFormat.is24HourFormat(getContext()));
        call.resolve(out);
    }

    @PluginMethod
    public void save(PluginCall call) {
        String mime = call.getString("mime", "image/jpeg");
        boolean video = mime.startsWith("video/");
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !(video || mime.startsWith("image/"))) {
            call.reject("Not for the gallery");
            return;
        }
        ContentResolver files = getContext().getContentResolver();
        Uri made = null;
        try {
            File from = ours(call.getString("uri"));
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, call.getString("name", from.getName()));
            v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, (video ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES) + "/" + ALBUM);
            // Hidden from the gallery until all of it is written
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            made = files.insert(video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            if (made == null) throw new IOException("The gallery took nothing");
            try (InputStream in = new FileInputStream(from); OutputStream out = files.openOutputStream(made)) {
                if (out == null) throw new IOException("The gallery gave no file");
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            }
            ContentValues ready = new ContentValues();
            ready.put(MediaStore.MediaColumns.IS_PENDING, 0);
            files.update(made, ready, null, null);
            // The gallery has it: no second copy stays in Orbit's storage
            if (!from.delete()) from.deleteOnExit();
            call.resolve();
        } catch (Exception e) {
            if (made != null) files.delete(made, null, null);
            call.reject("Couldn't save to the gallery", e);
        }
    }

    @PluginMethod
    public void toJpeg(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            call.reject("This Android can't read HEIC");
            return;
        }
        try {
            File from = ours(call.getString("uri"));
            // Turned the right way up by the decoder
            Bitmap picture = ImageDecoder.decodeBitmap(ImageDecoder.createSource(from), (decoder, info, source) -> {
                decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                Size s = info.getSize();
                float scale = (float) MAX_SIDE / Math.max(s.getWidth(), s.getHeight());
                if (scale < 1) decoder.setTargetSize(Math.max(1, Math.round(s.getWidth() * scale)), Math.max(1, Math.round(s.getHeight() * scale)));
            });
            File to = new File(from.getParentFile(), System.currentTimeMillis() + "-heic.jpg");
            try (OutputStream out = new FileOutputStream(to)) {
                if (!picture.compress(Bitmap.CompressFormat.JPEG, 92, out)) throw new IOException("Couldn't write the JPEG");
            } finally {
                picture.recycle();
            }
            JSObject out = new JSObject();
            out.put("path", to.getName());
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Couldn't read this HEIC photo", e);
        }
    }

    /** Only a file in cache/shared: nothing else of the app may leave this way */
    private File ours(String uri) throws IOException {
        if (uri == null) throw new IOException("No file");
        String path = Uri.parse(uri).getPath();
        if (path == null) throw new IOException("No file");
        File file = new File(path).getCanonicalFile();
        String dir = new File(getContext().getCacheDir(), "shared").getCanonicalPath() + File.separator;
        if (!file.getPath().startsWith(dir) || !file.isFile()) throw new IOException("Not a file to share");
        return file;
    }
}
