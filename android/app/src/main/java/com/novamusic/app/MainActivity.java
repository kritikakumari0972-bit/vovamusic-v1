package com.novamusic.app;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.speech.RecognizerIntent;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends BridgeActivity {
    private static final int REQ_VOICE_SEARCH = 7401;
    private static final int REQ_POST_NOTIFICATIONS = 7402;

    private PowerManager.WakeLock playbackWakeLock;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private final Map<String, PendingSaveSession> pendingSaves = new ConcurrentHashMap<>();
    private final ExecutorService networkExecutor = Executors.newCachedThreadPool();
    private volatile WebView configuredWebView = null;
    private boolean mediaControlReceiverRegistered = false;
    private boolean requestedNotificationPerm = false;

    private final BroadcastReceiver mediaControlReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || !MusicPlaybackService.ACTION_MEDIA_CONTROL_EVENT.equals(intent.getAction())) {
                return;
            }
            String action = intent.getStringExtra(MusicPlaybackService.EXTRA_CONTROL_ACTION);
            if (action == null || action.isEmpty()) return;
            try {
                JSONObject detail = new JSONObject();
                detail.put("action", action);
                if (intent.hasExtra(MusicPlaybackService.EXTRA_SEEK_POSITION_SEC)) {
                    detail.put("positionSec", intent.getDoubleExtra(MusicPlaybackService.EXTRA_SEEK_POSITION_SEC, 0.0));
                }
                dispatchJsCustomEvent("novamusic:native-media-action", detail.toString());
            } catch (Exception ignored) {
            }
        }
    };

    private static final class PendingSaveSession {
        final String filename;
        final String mimeType;
        final OutputStream outputStream;
        final Uri mediaStoreUri;
        final File legacyFile;

        PendingSaveSession(
                String filename,
                String mimeType,
                OutputStream outputStream,
                Uri mediaStoreUri,
                File legacyFile
        ) {
            this.filename = filename;
            this.mimeType = mimeType;
            this.outputStream = outputStream;
            this.mediaStoreUri = mediaStoreUri;
            this.legacyFile = legacyFile;
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        registerMediaControlReceiver();
        requestNotificationPermissionIfNeeded();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            configureWebView(this.bridge.getWebView());
        }
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            configureWebView(this.bridge.getWebView());
        }
    }

    private void registerMediaControlReceiver() {
        if (mediaControlReceiverRegistered) return;
        try {
            IntentFilter filter = new IntentFilter(MusicPlaybackService.ACTION_MEDIA_CONTROL_EVENT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(mediaControlReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(mediaControlReceiver, filter);
            }
            mediaControlReceiverRegistered = true;
        } catch (Exception ignored) {
        }
    }

    private void requestNotificationPermissionIfNeeded() {
        if (requestedNotificationPerm || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return;
        requestedNotificationPerm = true;
        try {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                        this,
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        REQ_POST_NOTIFICATIONS
                );
            }
        } catch (Exception ignored) {
        }
    }

    private void configureWebView(WebView webView) {
        if (webView == null || configuredWebView == webView) return;
        configuredWebView = webView;

        WebSettings settings = webView.getSettings();
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setJavaScriptEnabled(true);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            cookieManager.setAcceptThirdPartyCookies(webView, true);
        }

        webView.addJavascriptInterface(new NovaAndroidBridge(), "NovaAndroidBridge");

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(
                    String url,
                    String userAgent,
                    String contentDisposition,
                    String mimetype,
                    long contentLength
            ) {
                if (url == null || (!url.startsWith("http://") && !url.startsWith("https://"))) {
                    return;
                }
                try {
                    String guessedName = URLUtil.guessFileName(url, contentDisposition, mimetype);
                    DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                    req.setMimeType(mimetype);
                    req.addRequestHeader("User-Agent", userAgent);
                    req.setTitle(guessedName);
                    req.setDescription("Downloading from NovaMusic");
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, guessedName);
                    DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(req);
                        runOnUiThread(() ->
                                Toast.makeText(MainActivity.this, "Downloading " + guessedName, Toast.LENGTH_SHORT).show()
                        );
                    }
                } catch (Exception ignored) {
                }
            }
        });
    }

    private void dispatchJsCustomEvent(String eventName, String detailJson) {
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        WebView webView = this.bridge.getWebView();
        String js = "window.dispatchEvent(new CustomEvent(" +
                JSONObject.quote(eventName) +
                ", { detail: " + detailJson + " }));";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_VOICE_SEARCH) {
            if (resultCode == Activity.RESULT_OK && data != null) {
                ArrayList<String> matches = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                if (matches != null && !matches.isEmpty() && matches.get(0) != null && !matches.get(0).trim().isEmpty()) {
                    String transcript = matches.get(0).trim();
                    dispatchJsCustomEvent(
                            "novamusic:native-voice-result",
                            "{\"transcript\":" + JSONObject.quote(transcript) + "}"
                    );
                    return;
                }
            }
            dispatchJsCustomEvent(
                    "novamusic:native-voice-error",
                    "{\"message\":\"Voice input cancelled or no lyrics recognized\"}"
            );
        }
    }

    private void updatePlaybackWakeAndAudioFocus(boolean active) {
        try {
            if (active) {
                if (audioManager != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        if (audioFocusRequest == null) {
                            AudioAttributes attrs = new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_MEDIA)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                                    .build();
                            audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                                    .setAudioAttributes(attrs)
                                    .setAcceptsDelayedFocusGain(true)
                                    .setOnAudioFocusChangeListener(focusChange -> {})
                                    .build();
                        }
                        audioManager.requestAudioFocus(audioFocusRequest);
                    } else {
                        audioManager.requestAudioFocus(
                                null,
                                AudioManager.STREAM_MUSIC,
                                AudioManager.AUDIOFOCUS_GAIN
                        );
                    }
                }
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    if (playbackWakeLock == null) {
                        playbackWakeLock = pm.newWakeLock(
                                PowerManager.PARTIAL_WAKE_LOCK,
                                "NovaMusic::AudioPlaybackWakeLock"
                        );
                        playbackWakeLock.setReferenceCounted(false);
                    }
                    if (!playbackWakeLock.isHeld()) {
                        playbackWakeLock.acquire(2 * 60 * 60 * 1000L);
                    }
                }
            } else {
                if (playbackWakeLock != null && playbackWakeLock.isHeld()) {
                    playbackWakeLock.release();
                }
                if (audioManager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                    audioManager.abandonAudioFocusRequest(audioFocusRequest);
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void pushStateToPlaybackService(
            boolean playing,
            String title,
            String artist,
            String album,
            String artworkUrl,
            long durationMs,
            long positionMs,
            float playbackRate
    ) {
        try {
            if (playing) {
                requestNotificationPermissionIfNeeded();
            }
            Intent serviceIntent = new Intent(this, MusicPlaybackService.class);
            serviceIntent.setAction(MusicPlaybackService.ACTION_UPDATE);
            serviceIntent.putExtra(MusicPlaybackService.EXTRA_PLAYING, playing);
            serviceIntent.putExtra(MusicPlaybackService.EXTRA_TITLE, title != null ? title : "");
            serviceIntent.putExtra(MusicPlaybackService.EXTRA_ARTIST, artist != null ? artist : "");
            serviceIntent.putExtra(MusicPlaybackService.EXTRA_ALBUM, album != null ? album : "");
            serviceIntent.putExtra(MusicPlaybackService.EXTRA_ARTWORK_URL, artworkUrl != null ? artworkUrl : "");
            serviceIntent.putExtra(MusicPlaybackService.EXTRA_DURATION_MS, Math.max(0L, durationMs));
            serviceIntent.putExtra(MusicPlaybackService.EXTRA_POSITION_MS, Math.max(0L, positionMs));
            serviceIntent.putExtra(MusicPlaybackService.EXTRA_RATE, playbackRate > 0f ? playbackRate : 1.0f);

            if (playing && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(serviceIntent);
            } else {
                startService(serviceIntent);
            }
        } catch (Exception ignored) {
        }
        updatePlaybackWakeAndAudioFocus(playing);
    }

    @Override
    public void onDestroy() {
        for (PendingSaveSession session : pendingSaves.values()) {
            try {
                session.outputStream.close();
            } catch (Exception ignored) {
            }
        }
        pendingSaves.clear();
        networkExecutor.shutdownNow();
        if (mediaControlReceiverRegistered) {
            try {
                unregisterReceiver(mediaControlReceiver);
            } catch (Exception ignored) {
            }
            mediaControlReceiverRegistered = false;
        }
        try {
            stopService(new Intent(this, MusicPlaybackService.class));
        } catch (Exception ignored) {
        }
        updatePlaybackWakeAndAudioFocus(false);
        super.onDestroy();
    }

    public final class NovaAndroidBridge {
        @JavascriptInterface
        public boolean isBridgeReady() {
            return true;
        }

        @JavascriptInterface
        public void httpRequestAsync(
                String requestId,
                String rawUrl,
                String method,
                String headersJson,
                String body,
                String responseMode
        ) {
            if (requestId == null || requestId.isEmpty()) return;
            networkExecutor.execute(() -> {
                HttpURLConnection conn = null;
                try {
                    if (rawUrl == null || (!rawUrl.startsWith("http://") && !rawUrl.startsWith("https://"))) {
                        throw new IllegalArgumentException("Unsupported URL scheme");
                    }

                    String currentUrl = rawUrl;
                    String reqMethod = (method == null || method.trim().isEmpty())
                            ? "GET"
                            : method.trim().toUpperCase(Locale.ROOT);
                    int status = 0;

                    for (int hop = 0; hop < 5; hop++) {
                        URL url = new URL(currentUrl);
                        conn = (HttpURLConnection) url.openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(10000);
                        conn.setReadTimeout(18000);
                        conn.setRequestMethod(reqMethod);
                        conn.setRequestProperty(
                                "User-Agent",
                                "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
                        );
                        conn.setRequestProperty("Accept", "*/*");

                        if (headersJson != null && !headersJson.trim().isEmpty()) {
                            try {
                                JSONObject hdrs = new JSONObject(headersJson);
                                Iterator<String> keys = hdrs.keys();
                                while (keys.hasNext()) {
                                    String k = keys.next();
                                    String v = hdrs.optString(k, "");
                                    if (k != null && !k.isEmpty() && v != null) {
                                        conn.setRequestProperty(k, v);
                                    }
                                }
                            } catch (Exception ignored) {
                            }
                        }

                        if (body != null && !body.isEmpty() && ("POST".equals(reqMethod) || "PUT".equals(reqMethod))) {
                            conn.setDoOutput(true);
                            byte[] outBytes = body.getBytes(StandardCharsets.UTF_8);
                            try (OutputStream os = conn.getOutputStream()) {
                                os.write(outBytes);
                            }
                        }

                        status = conn.getResponseCode();
                        if (status == HttpURLConnection.HTTP_MOVED_TEMP
                                || status == HttpURLConnection.HTTP_MOVED_PERM
                                || status == HttpURLConnection.HTTP_SEE_OTHER
                                || status == 307
                                || status == 308) {
                            String loc = conn.getHeaderField("Location");
                            conn.disconnect();
                            conn = null;
                            if (loc == null || loc.isEmpty()) break;
                            currentUrl = new URL(url, loc).toString();
                            if (status == HttpURLConnection.HTTP_SEE_OTHER) {
                                reqMethod = "GET";
                            }
                            continue;
                        }
                        break;
                    }

                    if (conn == null) {
                        throw new IllegalStateException("Connection failed");
                    }

                    String contentType = conn.getContentType();
                    if (contentType == null) contentType = "application/octet-stream";

                    InputStream is = (status >= 200 && status < 400)
                            ? conn.getInputStream()
                            : conn.getErrorStream();

                    byte[] bytes = new byte[0];
                    if (is != null) {
                        ByteArrayOutputStream baos = new ByteArrayOutputStream();
                        byte[] buf = new byte[16384];
                        int n;
                        int total = 0;
                        // Cap in-memory base64 response at 28 MB so mobile IPC stays reliable
                        while ((n = is.read(buf)) != -1 && total < 28 * 1024 * 1024) {
                            baos.write(buf, 0, n);
                            total += n;
                        }
                        bytes = baos.toByteArray();
                        is.close();
                    }

                    boolean isBase64 = "base64".equalsIgnoreCase(responseMode);
                    String payloadData = isBase64
                            ? Base64.encodeToString(bytes, Base64.NO_WRAP)
                            : new String(bytes, StandardCharsets.UTF_8);

                    JSONObject detail = new JSONObject();
                    detail.put("requestId", requestId);
                    detail.put("ok", status >= 200 && status < 400);
                    detail.put("status", status);
                    detail.put("contentType", contentType);
                    detail.put("encoding", isBase64 ? "base64" : "utf8");
                    detail.put("data", payloadData);
                    dispatchJsCustomEvent("novamusic:native-http-response", detail.toString());
                } catch (Exception e) {
                    try {
                        JSONObject detail = new JSONObject();
                        detail.put("requestId", requestId);
                        detail.put("ok", false);
                        detail.put("status", 0);
                        detail.put("error", e.getMessage() != null ? e.getMessage() : "Network error");
                        dispatchJsCustomEvent("novamusic:native-http-response", detail.toString());
                    } catch (Exception ignored) {
                    }
                } finally {
                    if (conn != null) {
                        try {
                            conn.disconnect();
                        } catch (Exception ignored) {
                        }
                    }
                }
            });
        }

        @JavascriptInterface
        public String beginFileSave(String rawFilename, String rawMimeType) {
            String safeName = (rawFilename == null || rawFilename.trim().isEmpty())
                    ? "novamusic-track.mp3"
                    : rawFilename.replaceAll("[/\\\\?%*:|\"<>]", "_").trim();
            String mimeType = (rawMimeType == null || rawMimeType.trim().isEmpty())
                    ? "application/octet-stream"
                    : rawMimeType.trim();

            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/NovaMusic");
                    values.put(MediaStore.Downloads.IS_PENDING, 1);

                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return "";
                    OutputStream os = resolver.openOutputStream(uri, "w");
                    if (os == null) return "";
                    String token = UUID.randomUUID().toString();
                    pendingSaves.put(
                            token,
                            new PendingSaveSession(safeName, mimeType, new BufferedOutputStream(os), uri, null)
                    );
                    return token;
                } else {
                    boolean canWritePublic = ContextCompat.checkSelfPermission(
                            MainActivity.this,
                            Manifest.permission.WRITE_EXTERNAL_STORAGE
                    ) == PackageManager.PERMISSION_GRANTED;

                    File dir = canWritePublic
                            ? new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "NovaMusic")
                            : getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir == null) return "";
                    if (!dir.exists() && !dir.mkdirs()) return "";
                    File target = new File(dir, safeName);
                    OutputStream os = new BufferedOutputStream(new FileOutputStream(target));
                    String token = UUID.randomUUID().toString();
                    pendingSaves.put(
                            token,
                            new PendingSaveSession(safeName, mimeType, os, null, target)
                    );
                    return token;
                }
            } catch (Exception ignored) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean appendFileChunk(String token, String base64Chunk) {
            if (token == null || base64Chunk == null) return false;
            PendingSaveSession session = pendingSaves.get(token);
            if (session == null) return false;
            try {
                byte[] decoded = Base64.decode(base64Chunk, Base64.DEFAULT);
                session.outputStream.write(decoded);
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public String finishFileSave(String token) {
            if (token == null) return "{\"ok\":false}";
            PendingSaveSession session = pendingSaves.remove(token);
            if (session == null) return "{\"ok\":false}";

            try {
                session.outputStream.flush();
                session.outputStream.close();

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && session.mediaStoreUri != null) {
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.Downloads.IS_PENDING, 0);
                    getContentResolver().update(session.mediaStoreUri, done, null, null);
                    String loc = "Downloads/NovaMusic/" + session.filename;
                    runOnUiThread(() ->
                            Toast.makeText(MainActivity.this, "Saved to " + loc, Toast.LENGTH_SHORT).show()
                    );
                    return "{\"ok\":true,\"location\":" + JSONObject.quote(loc) + "}";
                }

                if (session.legacyFile != null) {
                    MediaScannerConnection.scanFile(
                            MainActivity.this,
                            new String[]{session.legacyFile.getAbsolutePath()},
                            new String[]{session.mimeType},
                            null
                    );
                    String loc = session.legacyFile.getAbsolutePath();
                    runOnUiThread(() ->
                            Toast.makeText(MainActivity.this, "Saved " + session.filename, Toast.LENGTH_SHORT).show()
                    );
                    return "{\"ok\":true,\"location\":" + JSONObject.quote(loc) + "}";
                }
                return "{\"ok\":true}";
            } catch (Exception ignored) {
                return "{\"ok\":false}";
            }
        }

        @JavascriptInterface
        public void cancelFileSave(String token) {
            if (token == null) return;
            PendingSaveSession session = pendingSaves.remove(token);
            if (session == null) return;
            try {
                session.outputStream.close();
            } catch (Exception ignored) {
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && session.mediaStoreUri != null) {
                try {
                    getContentResolver().delete(session.mediaStoreUri, null, null);
                } catch (Exception ignored) {
                }
            } else if (session.legacyFile != null && session.legacyFile.exists()) {
                try {
                    //noinspection ResultOfMethodCallIgnored
                    session.legacyFile.delete();
                } catch (Exception ignored) {
                }
            }
        }

        @JavascriptInterface
        public boolean openExternalUrl(String url) {
            if (url == null || (!url.startsWith("http://") && !url.startsWith("https://"))) {
                return false;
            }
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (intent.resolveActivity(getPackageManager()) != null) {
                    startActivity(intent);
                    return true;
                }
                return false;
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean shareText(String title, String text) {
            if (text == null || text.trim().isEmpty()) return false;
            try {
                Intent sendIntent = new Intent(Intent.ACTION_SEND);
                sendIntent.setType("text/plain");
                if (title != null && !title.trim().isEmpty()) {
                    sendIntent.putExtra(Intent.EXTRA_SUBJECT, title);
                }
                sendIntent.putExtra(Intent.EXTRA_TEXT, text);
                Intent chooser = Intent.createChooser(sendIntent, title != null ? title : "Share Song");
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(chooser);
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean startVoiceSearch(String lang) {
            try {
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(
                        RecognizerIntent.EXTRA_LANGUAGE,
                        (lang != null && !lang.trim().isEmpty()) ? lang : Locale.getDefault().toLanguageTag()
                );
                intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Sing lyrics or speak song name...");
                if (intent.resolveActivity(getPackageManager()) == null) {
                    return false;
                }
                runOnUiThread(() -> startActivityForResult(intent, REQ_VOICE_SEARCH));
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public void setPlaybackActive(boolean playing, String title, String artist) {
            runOnUiThread(() ->
                    pushStateToPlaybackService(playing, title, artist, "NovaMusic", "", 0L, 0L, 1.0f)
            );
        }

        @JavascriptInterface
        public void updateNativeMediaState(
                boolean playing,
                String title,
                String artist,
                String album,
                String artworkUrl,
                long durationMs,
                long positionMs,
                float playbackRate
        ) {
            runOnUiThread(() ->
                    pushStateToPlaybackService(
                            playing,
                            title,
                            artist,
                            album,
                            artworkUrl,
                            durationMs,
                            positionMs,
                            playbackRate
                    )
            );
        }
    }
}
