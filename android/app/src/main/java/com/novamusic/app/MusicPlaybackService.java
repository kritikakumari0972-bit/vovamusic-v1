package com.novamusic.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MusicPlaybackService extends Service {
    public static final String CHANNEL_ID = "novamusic_playback_channel";
    public static final int NOTIFICATION_ID = 7701;

    public static final String ACTION_UPDATE = "com.novamusic.app.action.UPDATE";
    public static final String ACTION_PLAY = "com.novamusic.app.action.PLAY";
    public static final String ACTION_PAUSE = "com.novamusic.app.action.PAUSE";
    public static final String ACTION_TOGGLE = "com.novamusic.app.action.TOGGLE";
    public static final String ACTION_NEXT = "com.novamusic.app.action.NEXT";
    public static final String ACTION_PREV = "com.novamusic.app.action.PREV";
    public static final String ACTION_STOP = "com.novamusic.app.action.STOP";

    public static final String ACTION_MEDIA_CONTROL_EVENT = "com.novamusic.app.MEDIA_CONTROL_EVENT";
    public static final String EXTRA_CONTROL_ACTION = "control_action";
    public static final String EXTRA_SEEK_POSITION_SEC = "seek_position_sec";

    public static final String EXTRA_PLAYING = "playing";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_ARTIST = "artist";
    public static final String EXTRA_ALBUM = "album";
    public static final String EXTRA_ARTWORK_URL = "artwork_url";
    public static final String EXTRA_DURATION_MS = "duration_ms";
    public static final String EXTRA_POSITION_MS = "position_ms";
    public static final String EXTRA_RATE = "playback_rate";

    private MediaSession mediaSession;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private PowerManager.WakeLock wakeLock;
    private NotificationManager notificationManager;
    private final ExecutorService artworkExecutor = Executors.newSingleThreadExecutor();

    private String currentTitle = "NovaMusic";
    private String currentArtist = "Ready to play";
    private String currentAlbum = "NovaMusic";
    private String currentArtworkUrl = "";
    private Bitmap cachedArtworkBitmap = null;
    private String cachedArtworkBitmapUrl = "";
    private boolean isPlaying = false;
    private long durationMs = 0L;
    private long positionMs = 0L;
    private float playbackRate = 1.0f;
    private boolean noisyReceiverRegistered = false;

    private final AudioManager.OnAudioFocusChangeListener audioFocusChangeListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            if (isPlaying) {
                emitControlEvent("pause", -1.0);
            }
        }
    };

    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent != null ? intent.getAction() : null)) {
                if (isPlaying) {
                    emitControlEvent("pause", -1.0);
                }
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        createNotificationChannel();
        initMediaSession();

        try {
            IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(noisyReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(noisyReceiver, filter);
            }
            noisyReceiverRegistered = true;
        } catch (Exception ignored) {
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && notificationManager != null) {
            NotificationChannel existing = notificationManager.getNotificationChannel(CHANNEL_ID);
            if (existing == null) {
                NotificationChannel channel = new NotificationChannel(
                        CHANNEL_ID,
                        "Now Playing",
                        NotificationManager.IMPORTANCE_LOW
                );
                channel.setDescription("Playback controls for NovaMusic");
                channel.setShowBadge(false);
                channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                notificationManager.createNotificationChannel(channel);
            }
        }
    }

    private void initMediaSession() {
        mediaSession = new MediaSession(this, "NovaMusicMediaSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                emitControlEvent("play", -1.0);
            }

            @Override
            public void onPause() {
                emitControlEvent("pause", -1.0);
            }

            @Override
            public void onSkipToNext() {
                emitControlEvent("next", -1.0);
            }

            @Override
            public void onSkipToPrevious() {
                emitControlEvent("prev", -1.0);
            }

            @Override
            public void onSeekTo(long pos) {
                emitControlEvent("seekto", Math.max(0.0, pos / 1000.0));
            }

            @Override
            public void onStop() {
                emitControlEvent("stop", -1.0);
                stopPlaybackForeground(true);
            }
        });
        mediaSession.setActive(true);
    }

    private void emitControlEvent(String action, double seekPosSec) {
        Intent event = new Intent(ACTION_MEDIA_CONTROL_EVENT);
        event.setPackage(getPackageName());
        event.putExtra(EXTRA_CONTROL_ACTION, action);
        if (seekPosSec >= 0.0) {
            event.putExtra(EXTRA_SEEK_POSITION_SEC, seekPosSec);
        }
        sendBroadcast(event);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_PLAY.equals(action)) {
            emitControlEvent("play", -1.0);
            return START_STICKY;
        }
        if (ACTION_PAUSE.equals(action)) {
            emitControlEvent("pause", -1.0);
            return START_STICKY;
        }
        if (ACTION_TOGGLE.equals(action)) {
            emitControlEvent("toggle", -1.0);
            return START_STICKY;
        }
        if (ACTION_NEXT.equals(action)) {
            emitControlEvent("next", -1.0);
            return START_STICKY;
        }
        if (ACTION_PREV.equals(action)) {
            emitControlEvent("prev", -1.0);
            return START_STICKY;
        }
        if (ACTION_STOP.equals(action)) {
            emitControlEvent("stop", -1.0);
            stopPlaybackForeground(true);
            return START_NOT_STICKY;
        }

        if (ACTION_UPDATE.equals(action)) {
            isPlaying = intent.getBooleanExtra(EXTRA_PLAYING, false);
            String t = intent.getStringExtra(EXTRA_TITLE);
            String a = intent.getStringExtra(EXTRA_ARTIST);
            String alb = intent.getStringExtra(EXTRA_ALBUM);
            String artUrl = intent.getStringExtra(EXTRA_ARTWORK_URL);
            durationMs = Math.max(0L, intent.getLongExtra(EXTRA_DURATION_MS, 0L));
            positionMs = Math.max(0L, intent.getLongExtra(EXTRA_POSITION_MS, 0L));
            playbackRate = intent.getFloatExtra(EXTRA_RATE, 1.0f);
            if (playbackRate <= 0f) playbackRate = 1.0f;

            if (t != null && !t.trim().isEmpty()) {
                currentTitle = t.trim();
            } else {
                currentTitle = "NovaMusic";
            }
            if (a != null && !a.trim().isEmpty()) {
                currentArtist = a.trim();
            } else {
                currentArtist = "";
            }
            if (alb != null && !alb.trim().isEmpty()) {
                currentAlbum = alb.trim();
            } else {
                currentAlbum = "NovaMusic";
            }

            String nextArtUrl = (artUrl != null && artUrl.startsWith("http")) ? artUrl.trim() : "";
            if (!nextArtUrl.equals(currentArtworkUrl)) {
                currentArtworkUrl = nextArtUrl;
                if (!nextArtUrl.isEmpty() && nextArtUrl.equals(cachedArtworkBitmapUrl)) {
                    // already cached
                } else if (nextArtUrl.isEmpty()) {
                    cachedArtworkBitmap = null;
                    cachedArtworkBitmapUrl = "";
                } else {
                    loadArtworkAsync(nextArtUrl);
                }
            }

            if (currentTitle.equals("NovaMusic") && currentArtist.isEmpty() && !isPlaying) {
                stopPlaybackForeground(true);
                return START_NOT_STICKY;
            }

            updateAudioFocusAndWakeLock(isPlaying);
            updateSessionAndNotification();
        }

        return START_STICKY;
    }

    private void loadArtworkAsync(final String urlStr) {
        artworkExecutor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(6000);
                conn.setReadTimeout(8000);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty(
                        "User-Agent",
                        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
                );
                if (conn.getResponseCode() >= 200 && conn.getResponseCode() < 400) {
                    try (InputStream is = conn.getInputStream()) {
                        Bitmap decoded = BitmapFactory.decodeStream(is);
                        if (decoded != null) {
                            int maxDim = 512;
                            Bitmap scaled = decoded;
                            if (decoded.getWidth() > maxDim || decoded.getHeight() > maxDim) {
                                float ratio = Math.min((float) maxDim / decoded.getWidth(), (float) maxDim / decoded.getHeight());
                                int w = Math.max(1, Math.round(decoded.getWidth() * ratio));
                                int h = Math.max(1, Math.round(decoded.getHeight() * ratio));
                                scaled = Bitmap.createScaledBitmap(decoded, w, h, true);
                                if (scaled != decoded) decoded.recycle();
                            }
                            if (urlStr.equals(currentArtworkUrl)) {
                                cachedArtworkBitmap = scaled;
                                cachedArtworkBitmapUrl = urlStr;
                                updateSessionAndNotification();
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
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

    private void updateAudioFocusAndWakeLock(boolean active) {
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
                                    .setOnAudioFocusChangeListener(audioFocusChangeListener)
                                    .build();
                        }
                        audioManager.requestAudioFocus(audioFocusRequest);
                    } else {
                        audioManager.requestAudioFocus(
                                audioFocusChangeListener,
                                AudioManager.STREAM_MUSIC,
                                AudioManager.AUDIOFOCUS_GAIN
                        );
                    }
                }
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    if (wakeLock == null) {
                        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "NovaMusic::ServiceAudioWakeLock");
                        wakeLock.setReferenceCounted(false);
                    }
                    if (!wakeLock.isHeld()) {
                        wakeLock.acquire(3 * 60 * 60 * 1000L);
                    }
                }
            } else {
                if (wakeLock != null && wakeLock.isHeld()) {
                    wakeLock.release();
                }
            }
        } catch (Exception ignored) {
        }
    }

    private Bitmap getNotificationArtwork() {
        if (cachedArtworkBitmap != null && !cachedArtworkBitmap.isRecycled() && currentArtworkUrl.equals(cachedArtworkBitmapUrl)) {
            return cachedArtworkBitmap;
        }
        try {
            return BitmapFactory.decodeResource(getResources(), R.mipmap.ic_launcher);
        } catch (Exception ignored) {
            return null;
        }
    }

    private PendingIntent makeActionPendingIntent(String action, int reqCode) {
        Intent i = new Intent(this, MusicPlaybackService.class);
        i.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getService(this, reqCode, i, flags);
    }

    private void updateSessionAndNotification() {
        if (mediaSession == null) return;
        Bitmap art = getNotificationArtwork();

        MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum);
        if (durationMs > 0) {
            metaBuilder.putLong(MediaMetadata.METADATA_KEY_DURATION, durationMs);
        }
        if (art != null) {
            metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art);
        }
        mediaSession.setMetadata(metaBuilder.build());

        long actions = PlaybackState.ACTION_PLAY
                | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                | PlaybackState.ACTION_SEEK_TO
                | PlaybackState.ACTION_STOP;
        int state = isPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
        PlaybackState playbackState = new PlaybackState.Builder()
                .setActions(actions)
                .setState(state, positionMs, isPlaying ? playbackRate : 0.0f)
                .build();
        mediaSession.setPlaybackState(playbackState);
        mediaSession.setActive(true);

        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int contentFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            contentFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentPending = PendingIntent.getActivity(this, 0, launchIntent, contentFlags);

        Notification.Builder nb = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        nb.setContentTitle(currentTitle)
                .setContentText(currentArtist.isEmpty() ? currentAlbum : currentArtist)
                .setSubText(currentAlbum)
                .setSmallIcon(R.drawable.ic_stat_music)
                .setContentIntent(contentPending)
                .setDeleteIntent(makeActionPendingIntent(ACTION_STOP, 19))
                .setOngoing(isPlaying)
                .setShowWhen(false)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_TRANSPORT);

        if (art != null) {
            nb.setLargeIcon(art);
        }

        nb.addAction(new Notification.Action.Builder(
                android.R.drawable.ic_media_previous,
                "Previous",
                makeActionPendingIntent(ACTION_PREV, 11)
        ).build());
        nb.addAction(new Notification.Action.Builder(
                isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                isPlaying ? "Pause" : "Play",
                makeActionPendingIntent(isPlaying ? ACTION_PAUSE : ACTION_PLAY, 12)
        ).build());
        nb.addAction(new Notification.Action.Builder(
                android.R.drawable.ic_media_next,
                "Next",
                makeActionPendingIntent(ACTION_NEXT, 13)
        ).build());

        Notification.MediaStyle mediaStyle = new Notification.MediaStyle()
                .setMediaSession(mediaSession.getSessionToken())
                .setShowActionsInCompactView(0, 1, 2);
        nb.setStyle(mediaStyle);

        Notification notification = nb.build();
        try {
            if (isPlaying) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                } else {
                    startForeground(NOTIFICATION_ID, notification);
                }
            } else {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(Service.STOP_FOREGROUND_DETACH);
                } else {
                    stopForeground(false);
                }
                if (notificationManager != null) {
                    notificationManager.notify(NOTIFICATION_ID, notification);
                }
            }
        } catch (Exception e) {
            if (notificationManager != null) {
                try {
                    notificationManager.notify(NOTIFICATION_ID, notification);
                } catch (Exception ignored) {
                }
            }
        }
    }

    private void stopPlaybackForeground(boolean stopSelfNow) {
        updateAudioFocusAndWakeLock(false);
        try {
            if (audioManager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            }
        } catch (Exception ignored) {
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(Service.STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {
        }
        if (notificationManager != null) {
            try {
                notificationManager.cancel(NOTIFICATION_ID);
            } catch (Exception ignored) {
            }
        }
        if (stopSelfNow) {
            stopSelf();
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        super.onTaskRemoved(rootIntent);
        stopPlaybackForeground(true);
    }

    @Override
    public void onDestroy() {
        stopPlaybackForeground(false);
        if (noisyReceiverRegistered) {
            try {
                unregisterReceiver(noisyReceiver);
            } catch (Exception ignored) {
            }
            noisyReceiverRegistered = false;
        }
        if (mediaSession != null) {
            try {
                mediaSession.setActive(false);
                mediaSession.release();
            } catch (Exception ignored) {
            }
            mediaSession = null;
        }
        artworkExecutor.shutdownNow();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
