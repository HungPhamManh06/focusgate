package com.focusgate.app.service

import android.app.AlertDialog
import android.app.KeyguardManager
import androidx.core.app.NotificationManagerCompat
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.view.Gravity
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.PermissionChecks
import com.focusgate.app.util.PlanSyncManager

/** MediaSession access only. No notification content is inspected, stored or uploaded. */
class MediaIslandService : NotificationListenerService() {
    companion object {
        private const val FILE = "media-island"
        fun configure(context: Context, vi: Boolean) {
            val prefs = context.getSharedPreferences(FILE, MODE_PRIVATE)
            val enabled = prefs.getBoolean("enabled", false)
            val component = ComponentName(context, MediaIslandService::class.java)
            val access = context.packageName in NotificationManagerCompat.getEnabledListenerPackages(context)
            AlertDialog.Builder(context).setTitle("Dynamic Island")
                .setMessage(if (vi) "Hiện nhạc và phiên tập trung trên ứng dụng khác. Android yêu cầu quyền truy cập thông báo để điều khiển nhạc. FocusGate chỉ dùng phiên phát, không đọc nội dung thông báo. Tắt tính năng không thu hồi quyền hệ thống."
                    else "Show music and focus over apps. Android requires notification access for system media controls. Only playback sessions are used. Turning this off does not revoke system permissions.")
                .setNegativeButton(android.R.string.cancel, null)
                .setNeutralButton(if (vi) "Quyền nhạc" else "Permissions") { _, _ ->
                    context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                }
                .setPositiveButton(when {
                    enabled -> if (vi) "Tắt" else "Disable"
                    !Settings.canDrawOverlays(context) -> if (vi) "Quyền nổi" else "Overlay"
                    !access -> if (vi) "Cấp quyền" else "Grant"
                    else -> if (vi) "Bật" else "Enable"
                }) { _, _ ->
                    when {
                        enabled -> prefs.edit().putBoolean("enabled", false).apply()
                        !Settings.canDrawOverlays(context) -> PermissionChecks.openOverlaySettings(context)
                        !access -> context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                        else -> {
                            prefs.edit().putBoolean("enabled", true).apply()
                            requestRebind(component)
                        }
                    }
                }.show()
        }
    }

    private val prefs by lazy { getSharedPreferences(FILE, MODE_PRIVATE) }
    private val wm by lazy { getSystemService(WindowManager::class.java) }
    private val manager by lazy { getSystemService(MediaSessionManager::class.java) }
    private val handler = Handler(Looper.getMainLooper())
    private var panel: LinearLayout? = null
    private lateinit var title: TextView
    private lateinit var timer: TextView
    private lateinit var controls: LinearLayout
    private var player: MediaController? = null
    private var sessions = emptyList<MediaController>()
    private var subscribed = false
    private val listener = MediaSessionManager.OnActiveSessionsChangedListener {
        if (subscribed) { sessions = it.orEmpty(); refresh() }
    }
    private fun subscribe() {
        if (subscribed) return
        val component = ComponentName(this,MediaIslandService::class.java)
        runCatching {
            sessions = manager.getActiveSessions(component)
            manager.addOnActiveSessionsChangedListener(listener,component,handler)
            subscribed = true
        }
    }
    private fun unsubscribe() {
        if (subscribed) runCatching { manager.removeOnActiveSessionsChangedListener(listener) }
        subscribed = false
        sessions = emptyList()
    }
    private val changed = SharedPreferences.OnSharedPreferenceChangeListener { _, _ -> refresh() }
    private val tick = object : Runnable {
        override fun run() {
            if (!prefs.getBoolean("enabled",false) || !Settings.canDrawOverlays(this@MediaIslandService)) {
                unsubscribe()
                hide()
                return
            }
            if (getSystemService(KeyguardManager::class.java).isKeyguardLocked ||
                !getSystemService(PowerManager::class.java).isInteractive) {
                hide()
                handler.postDelayed(this, 5000)
                return
            }
            subscribe()
            player = sessions.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PLAYING } ?: sessions.firstOrNull()
            val active = AgentPreferences.getActiveFocusSessionId(applicationContext) != null
            if (player == null && !active) hide() else {
                if (panel == null) show()
                if (panel != null) render(active)
            }
            handler.postDelayed(this, if (active) 1000L else 3000L)
        }
    }

    private fun render(active:Boolean) {
        val masked = prefs.getBoolean("private",false)
        val media = player?.metadata?.description
        title.text = if (masked) "♫  •••" else "♫  "+listOfNotNull(media?.title,media?.subtitle).joinToString(" · ").take(70)
        title.visibility = if (player == null) android.view.View.GONE else android.view.View.VISIBLE
        timer.visibility = if (active) android.view.View.VISIBLE else android.view.View.GONE
        if (!active) return
        val running = AgentPreferences.isActiveFocusRunning(this)
        val elapsed = if (running) System.currentTimeMillis()-AgentPreferences.getActiveFocusStartedAt(this) else PlanSyncManager.pausedElapsedMs(this)
        val ms = if (AgentPreferences.getActiveFocusMode(this)=="open_ended") elapsed else AgentPreferences.getActiveFocusPlannedMinutes(this)*60000L-elapsed
        val sec = ms.coerceAtLeast(0L)/1000
        val task = if (masked) "FocusGate" else AgentPreferences.getActiveFocusTitle(this) ?: "Focus"
        timer.text = (if (running) "●  " else "Ⅱ  ")+"%02d:%02d   ".format(sec/60,sec%60)+task
    }

    private fun show() {
        fun dp(n:Int)=(resources.displayMetrics.density*n).toInt()
        fun label()=TextView(this).apply { setTextColor(-1); textSize=14f; maxLines=1; ellipsize=android.text.TextUtils.TruncateAt.END; gravity=Gravity.CENTER }
        val view=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            gravity=Gravity.CENTER
            setPadding(dp(14),dp(10),dp(14),dp(10))
            background=GradientDrawable().apply { setColor(0xF50F1014.toInt());cornerRadius=dp(24).toFloat();setStroke(dp(1),0x44FFFFFF) }
        }
        view.minimumHeight = dp(48)
        title=label().apply {
            maxLines = 2
            setTypeface(typeface, android.graphics.Typeface.BOLD)
        }
        timer=label().apply { setTextColor(0xFFE4E4ED.toInt()) }
        controls=LinearLayout(this).apply { visibility=android.view.View.GONE }
        fun button(text:String,action:()->Unit) {
            controls.addView(label().apply { this.text=text; contentDescription=when(text){"⏮"->"Previous";"▶Ⅱ"->"Play or pause";"⏭"->"Next";"◉"->"Privacy";else->"Close"}; setOnClickListener { runCatching { action() }; refresh() } },dp(48),dp(48))
        }
        button("⏮"){player?.transportControls?.skipToPrevious()}
        button("▶Ⅱ"){player?.let { if(it.playbackState?.state==PlaybackState.STATE_PLAYING) it.transportControls.pause() else it.transportControls.play() }}
        button("⏭"){player?.transportControls?.skipToNext()}
        button("◉"){prefs.edit().putBoolean("private",!prefs.getBoolean("private",false)).apply()}
        button("×"){prefs.edit().putBoolean("enabled",false).apply()}
        view.addView(title)
        view.addView(timer)
        view.addView(controls)
        view.setOnClickListener {controls.visibility=if(controls.visibility==android.view.View.VISIBLE) android.view.View.GONE else android.view.View.VISIBLE}
        val layout=WindowManager.LayoutParams(minOf(dp(310),resources.displayMetrics.widthPixels-dp(16)),WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_SECURE,PixelFormat.TRANSLUCENT)
        layout.gravity=Gravity.TOP or Gravity.CENTER_HORIZONTAL
        layout.y=dp(8)
        runCatching { wm.addView(view,layout);panel=view }
    }

    private fun hide() {
        panel?.let {runCatching {wm.removeView(it)}}
        panel=null
        player=null
    }
    private fun refresh(){ handler.removeCallbacks(tick);handler.post(tick) }
    override fun onListenerConnected(){super.onListenerConnected(); prefs.registerOnSharedPreferenceChangeListener(changed);refresh()}
    private fun stop(){unsubscribe();prefs.unregisterOnSharedPreferenceChangeListener(changed);handler.removeCallbacks(tick);hide()}
    override fun onListenerDisconnected(){stop();super.onListenerDisconnected()}
    override fun onDestroy(){stop();super.onDestroy()}
}
