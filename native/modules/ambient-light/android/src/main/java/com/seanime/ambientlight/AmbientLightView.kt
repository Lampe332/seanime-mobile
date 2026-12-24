// geschrieben nach: Expo Modules API (ExpoView, EventDispatcher), Android-Doku Choreographer, ViewTreeObserver und
// PowerManager.ACTION_POWER_SAVE_MODE_CHANGED; Muster von modules/liquid-glass
package com.seanime.ambientlight

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Canvas
import android.graphics.Rect
import android.os.PowerManager
import android.os.SystemClock
import android.view.Choreographer
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min

/**
 * The light around the player's picture. It lies over the video surface beside it in the same parent and draws only
 * outside the picture. It draws nothing until the picture it was told fits the surface as it stands now.
 */
class AmbientLightView(context: Context, appContext: AppContext) : ExpoView(context, appContext),
  AmbientSource.Listener, ViewTreeObserver.OnPreDrawListener, Choreographer.FrameCallback {
  private val onSurface by EventDispatcher()
  private val minBar = (MIN_BAR_DP * resources.displayMetrics.density).toInt()
  private val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager

  @Volatile private var style = ambientStyle("soft")
  var mode = "soft"
    set(v) {
      if (field == v) return
      field = v
      style = ambientStyle(v)
      forget()
      refresh()
    }
  var playing = false
    set(v) { field = v; refresh() }
  var picture: List<Double> = emptyList()
    set(v) {
      if (field == v) return
      field = v
      if (v.size != 6) forget()
      place()
    }

  private var surface: SurfaceView? = null
  private val surfaceAt = Rect()
  private val found = Rect()
  private var stage: AmbientStage? = null
  private var sampling = false
  private var saving = false

  // the eased colours and where they go; null = black
  private var colours: FloatArray? = null
  private var target: FloatArray? = null
  private var gain = 0f
  private var showAt = 0L
  private var scheduled = false
  private var lastStep = 0L

  private val powerChange = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = readPower()
  }

  init { setWillNotDraw(false) }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnPreDrawListener(this)
    context.registerReceiver(powerChange, IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED))
    AmbientSource.listen(this)
    readPower()
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnPreDrawListener(this)
    context.unregisterReceiver(powerChange)
    AmbientSource.unlisten(this)
    Choreographer.getInstance().removeFrameCallback(this)
    scheduled = false
    surface = null
    refresh()
    super.onDetachedFromWindow()
  }

  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    refresh()
    move()
  }

  private fun readPower() {
    saving = power.isPowerSaveMode
    // the bars go black, not just still
    if (saving) target = target?.let { FloatArray(it.size) }
    refresh()
    move()
  }

  /** The next picture starts from black, without the last one's colours */
  private fun forget() {
    colours = null
    target = null
    invalidate()
  }

  /** Before every drawn frame: a surface that moved or changed is noticed before anything is drawn for the old one */
  override fun onPreDraw(): Boolean {
    val holder = parent as? ViewGroup ?: return true
    val view = surface?.takeIf { it.isAttachedToWindow } ?: findSurface(holder)
    if (view == null) found.setEmpty() else {
      found.set(0, 0, view.width, view.height)
      holder.offsetDescendantRectToMyCoords(view, found)
      found.offset(-left, -top)
    }
    if (view !== surface || found != surfaceAt) {
      val resized = found.width() != surfaceAt.width() || found.height() != surfaceAt.height()
      surface = view
      surfaceAt.set(found)
      if (resized) onSurface(mapOf("width" to found.width(), "height" to found.height()))
      place()
    }
    return true
  }

  private fun findSurface(group: ViewGroup): SurfaceView? {
    for (i in 0 until group.childCount) {
      val child: View = group.getChildAt(i)
      if (child is SurfaceView) return child
      if (child is ViewGroup && child !== this) findSurface(child)?.let { return it }
    }
    return null
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    place()
  }

  private fun place() {
    val p = picture
    val fits = p.size == 6 && width > 0 && height > 0 && p[0].toInt() == surfaceAt.width() && p[1].toInt() == surfaceAt.height()
    val next = if (!fits) null else AmbientStage(width, height, Rect(p[2].toInt(), p[3].toInt(), p[4].toInt(), p[5].toInt()).apply {
      offset(surfaceAt.left, surfaceAt.top)
    }, minBar)
    if (next == null && stage == null || next != null && next.same(stage)) return refresh()
    stage = next
    // mpv draws its picture at the new place a few frames later: until then the light would lie on the old one
    gain = 0f
    showAt = SystemClock.uptimeMillis() + HOLD_MS
    invalidate()
    refresh()
    move()
  }

  private fun visible() = isAttachedToWindow && windowVisibility == VISIBLE

  private fun refresh() {
    val view = surface
    val at = stage
    sampling = visible() && playing && !saving && view != null && at != null && at.bars.isNotEmpty()
    if (sampling) AmbientSource.start(this, view!!, Rect(at!!.picture).apply { offset(-surfaceAt.left, -surfaceAt.top) }, style)
    else AmbientSource.stop(this)
  }

  override fun onFrame(frame: AmbientFrame) {
    val look = style
    val ready = look.prepare(frame)
    post {
      if (!sampling || look !== style) return@post
      if (colours?.size != ready.size) colours = FloatArray(ready.size)
      target = ready
      move()
    }
  }

  private fun move() {
    if (scheduled || !visible() || stage == null || target == null) return
    scheduled = true
    Choreographer.getInstance().postFrameCallbackDelayed(this, style.frameMs)
  }

  override fun doFrame(frameTimeNanos: Long) {
    scheduled = false
    val from = colours ?: return
    val to = target ?: return
    val now = SystemClock.uptimeMillis()
    // after a rest the first step is a normal one, not the whole time since
    val passed = min(now - lastStep, 2 * style.frameMs).toFloat()
    lastStep = now
    val step = if (style.easeMs <= 0f) 1f else 1f - exp(-passed / style.easeMs)
    var open = 0f
    for (i in from.indices) {
      val rest = to[i] - from[i]
      open = max(open, abs(rest))
      from[i] += rest * step
    }
    if (now >= showAt) gain = min(1f, gain + passed / FADE_MS)
    invalidate()
    if (open > STILL || gain < 1f) move()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val at = stage ?: return
    val from = colours ?: return
    if (gain > 0f) style.draw(canvas, at, from, gain)
  }

  private companion object {
    /** Narrower bars stay black: a glow in them would only look like a line */
    const val MIN_BAR_DP = 8
    const val HOLD_MS = 150L
    const val FADE_MS = 400f
    /** Half a step of an 8-bit colour */
    const val STILL = 0.002f
  }
}
