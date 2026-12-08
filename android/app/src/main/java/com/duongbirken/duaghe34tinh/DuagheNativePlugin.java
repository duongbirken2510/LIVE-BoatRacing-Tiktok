package com.duongbirken.duaghe34tinh;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import android.view.Window;
import android.view.WindowManager;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import okhttp3.Headers;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.ResponseBody;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;

@CapacitorPlugin(name = "DuagheNative")
public class DuagheNativePlugin extends Plugin {

    private static final String PREFS_NAME = "duaghe_34_tinh_prefs";
    private final ExecutorService ioPool = Executors.newCachedThreadPool();

    private OkHttpClient httpClient;
    private OkHttpClient wsClient;
    private volatile WebSocket activeWs = null;
    private TextToSpeech ttsEngine = null;
    private volatile boolean ttsReady = false;

    @Override
    public void load() {
        super.load();
        httpClient = new OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
            .writeTimeout(10, TimeUnit.SECONDS)
            .followRedirects(true)
            .followSslRedirects(true)
            .build();

        wsClient = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .pingInterval(15, TimeUnit.SECONDS)
            .followRedirects(true)
            .build();

        Context ctx = getContext();
        if (ctx != null) {
            ttsEngine = new TextToSpeech(ctx.getApplicationContext(), status -> {
                if (status == TextToSpeech.SUCCESS && ttsEngine != null) {
                    ttsEngine.setAudioAttributes(
                        new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build()
                    );
                    int langRes = ttsEngine.setLanguage(new Locale("vi", "VN"));
                    int enRes = ttsEngine.isLanguageAvailable(Locale.US);
                    ttsReady =
                        (langRes != TextToSpeech.LANG_MISSING_DATA && langRes != TextToSpeech.LANG_NOT_SUPPORTED) ||
                        (enRes != TextToSpeech.LANG_MISSING_DATA && enRes != TextToSpeech.LANG_NOT_SUPPORTED);
                }
            });
        }
    }

    @PluginMethod
    public void getDeviceInfo(PluginCall call) {
        String androidId = "";
        try {
            androidId = Settings.Secure.getString(getContext().getContentResolver(), Settings.Secure.ANDROID_ID);
        } catch (Exception ignored) {}
        if (androidId == null) androidId = "";

        JSObject ret = new JSObject();
        ret.put("androidId", androidId);
        ret.put("model", Build.MODEL != null ? Build.MODEL : "Android");
        ret.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "Generic");
        ret.put("board", Build.BOARD != null ? Build.BOARD : "Board");
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        ret.put("elapsedRealtimeMs", SystemClock.elapsedRealtime());
        call.resolve(ret);
    }

    @PluginMethod
    public void getMonotonicTime(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("elapsedRealtimeMs", SystemClock.elapsedRealtime());
        ret.put("wallClockMs", System.currentTimeMillis());
        call.resolve(ret);
    }

    @PluginMethod
    public void setImmersiveMode(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        Activity activity = getActivity();
        if (activity == null) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            call.resolve(ret);
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                Window window = activity.getWindow();
                if (enabled) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        WindowManager.LayoutParams lp = window.getAttributes();
                        lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                        window.setAttributes(lp);
                    }
                    WindowCompat.setDecorFitsSystemWindows(window, false);
                    WindowInsetsControllerCompat controller = new WindowInsetsControllerCompat(window, window.getDecorView());
                    controller.hide(WindowInsetsCompat.Type.statusBars() | WindowInsetsCompat.Type.navigationBars());
                    controller.setSystemBarsBehavior(
                        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    );
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            } catch (Exception ignored) {}
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void getPref(PluginCall call) {
        String key = call.getString("key", "");
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String val = prefs.getString(key, null);
        JSObject ret = new JSObject();
        ret.put("value", val);
        call.resolve(ret);
    }

    @PluginMethod
    public void setPref(PluginCall call) {
        String key = call.getString("key", "");
        String val = call.getString("value", "");
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(key, val).apply();
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void httpRequest(PluginCall call) {
        final String url = call.getString("url", "");
        final String method = call.getString("method", "GET");
        final String bodyStr = call.getString("body", null);
        final String responseType = call.getString("responseType", "text");
        final Integer timeoutMs = call.getInt("timeoutMs", 10000);
        final JSObject reqHeaders = call.getObject("headers", new JSObject());

        if (url == null || url.isEmpty()) {
            call.reject("Missing URL");
            return;
        }

        ioPool.execute(() -> {
            try {
                OkHttpClient client = httpClient;
                if (timeoutMs != null && timeoutMs > 0) {
                    client = httpClient.newBuilder()
                        .connectTimeout(timeoutMs, TimeUnit.MILLISECONDS)
                        .readTimeout(timeoutMs, TimeUnit.MILLISECONDS)
                        .build();
                }

                Request.Builder builder = new Request.Builder().url(url);
                if (reqHeaders != null) {
                    Iterator<String> keys = reqHeaders.keys();
                    while (keys.hasNext()) {
                        String k = keys.next();
                        if (k == null || k.equalsIgnoreCase("Accept-Encoding")) continue;
                        String v = reqHeaders.getString(k);
                        if (v != null) builder.header(k, v);
                    }
                }

                if ("POST".equalsIgnoreCase(method)) {
                    String contentType = reqHeaders != null && reqHeaders.has("Content-Type")
                        ? reqHeaders.getString("Content-Type")
                        : "application/json; charset=utf-8";
                    RequestBody reqBody = RequestBody.create(
                        bodyStr != null ? bodyStr : "",
                        MediaType.parse(contentType)
                    );
                    builder.post(reqBody);
                } else {
                    builder.get();
                }

                try (Response response = client.newCall(builder.build()).execute()) {
                    JSObject respHeaders = new JSObject();
                    Headers h = response.headers();
                    Set<String> names = h.names();
                    for (String name : names) {
                        List<String> values = h.values(name);
                        respHeaders.put(name.toLowerCase(Locale.ROOT), String.join("; ", values));
                    }

                    ResponseBody rb = response.body();
                    byte[] rawBytes = rb != null ? rb.bytes() : new byte[0];

                    JSObject ret = new JSObject();
                    ret.put("status", response.code());
                    ret.put("headers", respHeaders);
                    if ("base64".equalsIgnoreCase(responseType)) {
                        ret.put("data", Base64.encodeToString(rawBytes, Base64.NO_WRAP));
                    } else {
                        ret.put("data", new String(rawBytes, StandardCharsets.UTF_8));
                    }
                    call.resolve(ret);
                }
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Network error", e);
            }
        });
    }

    @PluginMethod
    public void wsConnect(PluginCall call) {
        final String url = call.getString("url", "");
        final JSObject reqHeaders = call.getObject("headers", new JSObject());

        if (url == null || url.isEmpty()) {
            call.reject("Missing WebSocket URL");
            return;
        }

        closeCurrentSocket();

        Request.Builder builder = new Request.Builder().url(url);
        if (reqHeaders != null) {
            Iterator<String> keys = reqHeaders.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                if (k == null) continue;
                String v = reqHeaders.getString(k);
                if (v != null) builder.header(k, v);
            }
        }

        final AtomicBoolean settled = new AtomicBoolean(false);

        activeWs = wsClient.newWebSocket(builder.build(), new WebSocketListener() {
            @Override
            public void onOpen(@NonNull WebSocket webSocket, @NonNull Response response) {
                if (settled.compareAndSet(false, true)) {
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    call.resolve(ret);
                }
                JSObject ev = new JSObject();
                ev.put("ok", true);
                notifyListeners("wsOpen", ev);
            }

            @Override
            public void onMessage(@NonNull WebSocket webSocket, @NonNull ByteString bytes) {
                JSObject ev = new JSObject();
                ev.put("base64", Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP));
                notifyListeners("wsBinary", ev);
            }

            @Override
            public void onMessage(@NonNull WebSocket webSocket, @NonNull String text) {
                JSObject ev = new JSObject();
                ev.put(
                    "base64",
                    Base64.encodeToString(text.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP)
                );
                notifyListeners("wsBinary", ev);
            }

            @Override
            public void onClosed(@NonNull WebSocket webSocket, int code, @NonNull String reason) {
                JSObject ev = new JSObject();
                ev.put("code", code);
                ev.put("reason", reason);
                notifyListeners("wsClose", ev);
            }

            @Override
            public void onFailure(@NonNull WebSocket webSocket, @NonNull Throwable t, @Nullable Response response) {
                String msg = t.getMessage() != null ? t.getMessage() : "WebSocket failure";
                if (settled.compareAndSet(false, true)) {
                    call.reject(msg);
                    return;
                }
                JSObject ev = new JSObject();
                ev.put("message", msg);
                notifyListeners("wsError", ev);
            }
        });
    }

    @PluginMethod
    public void wsSend(PluginCall call) {
        String b64 = call.getString("base64", "");
        WebSocket ws = activeWs;
        JSObject ret = new JSObject();
        if (ws == null || b64 == null || b64.isEmpty()) {
            ret.put("ok", false);
            call.resolve(ret);
            return;
        }
        try {
            byte[] raw = Base64.decode(b64, Base64.DEFAULT);
            boolean sent = ws.send(ByteString.of(raw));
            ret.put("ok", sent);
            call.resolve(ret);
        } catch (Exception e) {
            ret.put("ok", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void wsClose(PluginCall call) {
        closeCurrentSocket();
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void speakTts(PluginCall call) {
        String text = call.getString("text", "");
        String lang = call.getString("lang", "vi");
        Float rate = call.getFloat("rate", 1.0f);
        JSObject ret = new JSObject();
        if (ttsReady && ttsEngine != null && text != null && !text.isEmpty()) {
            Locale targetLocale = "en".equalsIgnoreCase(lang) ? Locale.US : new Locale("vi", "VN");
            int langRes = ttsEngine.setLanguage(targetLocale);
            if (langRes == TextToSpeech.LANG_MISSING_DATA || langRes == TextToSpeech.LANG_NOT_SUPPORTED) {
                ret.put("ok", false);
                call.resolve(ret);
                return;
            }
            ttsEngine.setSpeechRate(rate != null ? rate : 1.0f);
            ttsEngine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "duaghe_utt_" + System.currentTimeMillis());
            ret.put("ok", true);
        } else {
            ret.put("ok", false);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void stopTts(PluginCall call) {
        if (ttsEngine != null) {
            try {
                ttsEngine.stop();
            } catch (Exception ignored) {}
        }
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    private void closeCurrentSocket() {
        WebSocket prev = activeWs;
        activeWs = null;
        if (prev != null) {
            try {
                prev.close(1000, "closed");
            } catch (Exception ignored) {}
        }
    }

    @Override
    protected void handleOnDestroy() {
        closeCurrentSocket();
        if (ttsEngine != null) {
            try {
                ttsEngine.stop();
                ttsEngine.shutdown();
            } catch (Exception ignored) {}
            ttsEngine = null;
        }
        ioPool.shutdownNow();
        super.handleOnDestroy();
    }
}
