# FocusGate PoC keeps minification disabled. Room's generated code is referenced
# reflectively on some paths, so keep the database classes if minification is
# enabled later.
-keep class com.focusgate.app.data.** { *; }

# WebView JS bridge used by the motivation player (TikTok Embed Player host page).
-keepclassmembers class com.focusgate.app.ui.MotivJsBridge {
    public *;
}
-keep class com.focusgate.app.ui.MotivJsBridge { *; }
