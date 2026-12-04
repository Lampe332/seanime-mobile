// geschrieben nach: Expo Modules API (ExpoView), Android-Doku Choreographer.FrameCallback und
// ViewTreeObserver.OnScrollChangedListener; keine Vorlage
package com.seanime.liquidglass

import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.view.Choreographer
import android.view.ViewTreeObserver
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/**
 * Holds the pages and draws the liquid glass strip of the bottom bar into its own layer (LiquidEffect). Below API 33, or
 * while not active, it is a plain container; it always stays the pages' holder so switching the glass rebuilds nothing.
 */
class LiquidGlassView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val effect: LiquidEffect? = if (Build.VERSION.SDK_INT >= 33) LiquidEffect.create() else null
  private val density = resources.displayMetrics.density
  private var flowTime = 0f
  private var lastMove = 0L
  private var lastStep = 0L
  private var ticking = false
  private var shown = false

  var barHeight = 0f
    set(v) { field = v; refresh() }
  var active = true
    set(v) { field = v; refresh() }
  var flow = true
    set(v) { field = v; refresh() }
  var light = false
    set(v) { field = v; refresh() }
  var readable = 0.04f
    set(v) { field = v; refresh() }

  private val scrolled = ViewTreeObserver.OnScrollChangedListener { moved() }

  // the swaths flow only while something scrolls and settle shortly after (idle: no frames); 15 steps a second
  private val tick = object : Choreographer.FrameCallback {
    override fun doFrame(frameTimeNanos: Long) {
      if (!ticking) return
      val now = SystemClock.uptimeMillis()
      if (now - lastStep >= STEP_MS) {
        flowTime += minOf(now - lastStep, 2 * STEP_MS) / 1000f
        lastStep = now
        draw()
      }
      if (now - lastMove < SETTLE_MS) Choreographer.getInstance().postFrameCallback(this) else ticking = false
    }
  }

  private fun live() = effect != null && active && barHeight > 0f && width > 0 && height > 0

  private fun moved() {
    if (!flow || !shown || !live()) return
    lastMove = SystemClock.uptimeMillis()
    if (!ticking) {
      ticking = true
      lastStep = lastMove
      Choreographer.getInstance().postFrameCallback(tick)
    }
  }

  private fun draw() {
    if (Build.VERSION.SDK_INT < 33 || effect == null) return
    if (!live()) {
      LiquidEffect.clear(this)
      return
    }
    // the strip runs past the screen's sides and bottom so only its top edge has a bevel
    val over = 40f * density
    val w = width.toFloat()
    val h = height.toFloat()
    effect.apply(this, -over, h - barHeight * density, w + over, h + over, 0f, density, flowTime, light, readable)
  }

  private fun refresh() {
    draw()
    if (ticking && !(live() && flow && shown)) {
      ticking = false
      Choreographer.getInstance().removeFrameCallback(tick)
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnScrollChangedListener(scrolled)
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    refresh()
  }

  override fun onVisibilityAggregated(isVisible: Boolean) {
    super.onVisibilityAggregated(isVisible)
    shown = isVisible
    refresh()
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnScrollChangedListener(scrolled)
    shown = false
    refresh()
    super.onDetachedFromWindow()
  }

  private companion object {
    const val STEP_MS = 66L
    const val SETTLE_MS = 700L
  }
}
