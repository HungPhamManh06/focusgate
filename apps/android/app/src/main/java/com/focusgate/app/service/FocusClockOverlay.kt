package com.focusgate.app.service

import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import com.focusgate.app.ui.MainActivity
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.FocusAlarm
import android.os.Handler
import android.os.Looper
import java.util.Locale

/** Small always-on-top clock backed by the active FocusGate session timestamps. */
internal class FocusClockOverlay(private val context: Context) {
    private val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private val handler = Handler(Looper.getMainLooper())
    private var root: LinearLayout? = null
    private var title: TextView? = null
    private var clock: TextView? = null
    private var params: WindowManager.LayoutParams? = null
    private val tick = object : Runnable {
        override fun run() {
            if (root == null) return
            val alarm = FocusAlarm.state.value
            if (alarm.target != null) {
                val vi = AgentPreferences.getLanguage(context) == "vi"
                clock?.text = if (!alarm.muted) (if (vi) "Tắt chuông" else "Silence") else "00:00"
                handler.postDelayed(this, 1000L)
                return
            }
            if (!AgentPreferences.isActiveFocusRunning(context)) {
                hide()
                return
            }
            val now = System.currentTimeMillis()
            val started = AgentPreferences.getActiveFocusStartedAt(context)
            val elapsed = ((now - started).coerceAtLeast(0L) / 1000L)
            val endsAt = AgentPreferences.getActiveFocusEndsAt(context)
            val remaining = if (AgentPreferences.getActiveFocusMode(context) == "open_ended" || endsAt <= 0L) {
                elapsed
            } else {
                ((endsAt - now).coerceAtLeast(0L) / 1000L)
            }
            clock?.text = if (remaining >= 3600L) {
                String.format(Locale.US, "%d:%02d:%02d", remaining / 3600, remaining / 60 % 60, remaining % 60)
            } else {
                String.format(Locale.US, "%02d:%02d", remaining / 60, remaining % 60)
            }
            title?.text = AgentPreferences.getActiveFocusTitle(context).orEmpty()
                .ifBlank { "FocusGate · Focus" }.take(40)
            handler.postDelayed(this, 1000L)
        }
    }

    fun show(): Boolean {
        if (!Settings.canDrawOverlays(context)) return false
        hide()
        val metrics = context.resources.displayMetrics
        fun dp(value: Int) = (metrics.density * value).toInt()
        val header = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val isVietnamese = AgentPreferences.getLanguage(context) == "vi"
        val label = TextView(context).apply {
            text = if (isVietnamese) "PHÒNG TẬP TRUNG" else "FOCUS STUDIO"
            textSize = 12f
            setTextColor(0xFFDFDFE7.toInt())
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        val close = TextView(context).apply {
            text = "×"
            textSize = 22f
            setTextColor(0xFFE2E8F0.toInt())
            gravity = Gravity.CENTER
            minHeight = dp(48)
            minWidth = dp(48)
            contentDescription = if (isVietnamese) "Ẩn đồng hồ nổi" else "Hide floating focus clock"
            setOnClickListener { hide() }
        }
        val timer = TextView(context).apply {
            text = "00:00"
            textSize = 20f
            typeface = Typeface.MONOSPACE
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(0xFFFFFFFF.toInt())
        }
        val task = TextView(context).apply {
            text = "FocusGate"
            textSize = 12f
            setTextColor(0xFFE2E8F0.toInt())
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
        }
        val panel = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), 0, dp(10), dp(12))
            background = GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(0xF535353B.toInt(), 0xF515151A.toInt()),
            ).apply {
                cornerRadius = dp(24).toFloat()
                setStroke(dp(1), 0x44FFFFFF)
            }
            elevation = dp(6).toFloat()
            addView(header)
            addView(timer)
            addView(task)
        }
        header.addView(label)
        header.addView(close)
        val lp = WindowManager.LayoutParams(
            minOf(dp(208), metrics.widthPixels - dp(24)),
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT,
        ).apply { gravity = Gravity.TOP or Gravity.END; x = dp(10); y = dp(72) }
        var downX = 0f
        var downY = 0f
        var startX = 0
        var startY = 0
        panel.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    downX = event.rawX; downY = event.rawY; startX = lp.x; startY = lp.y; true
                }
                MotionEvent.ACTION_MOVE -> {
                    lp.x = startX - (event.rawX - downX).toInt()
                    lp.y = startY + (event.rawY - downY).toInt()
                    runCatching { wm.updateViewLayout(panel, lp) }; true
                }
                MotionEvent.ACTION_UP -> {
                    if (kotlin.math.abs(event.rawX - downX) < 8 && kotlin.math.abs(event.rawY - downY) < 8) {
                        val alarm = FocusAlarm.state.value
                        if (alarm.target != null && !alarm.muted) FocusAlarm.silence(context, alarm.target.key)
                        else context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
                    }
                    true
                }
                else -> true
            }
        }
        return runCatching {
            wm.addView(panel, lp)
            root = panel; title = task; clock = timer; params = lp
            handler.post(tick)
            true
        }.getOrDefault(false)
    }

    fun hide() {
        handler.removeCallbacks(tick)
        root?.let { runCatching { wm.removeView(it) } }
        root = null; title = null; clock = null; params = null
    }
}
