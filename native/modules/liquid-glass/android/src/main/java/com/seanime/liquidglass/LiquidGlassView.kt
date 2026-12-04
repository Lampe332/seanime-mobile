// geschrieben nach: Expo Modules API (ExpoView), Android-Doku Choreographer.FrameCallback; keine Vorlage
package com.seanime.liquidglass

import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.view.Choreographer
import android.view.View
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/**
 * Holds the pages and draws the liquid glass strip of the bottom bar into its own layer (LiquidEffect). Below API 33, or
 * while off, it is a plain container.
 */
class LiquidGlassView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val effect: LiquidEffect? = if (Build.VERSION.SDK_INT >= 33) LiquidEffect.create() else null
  private val density = resources.displayMetrics.density
  private val born = SystemClock.uptimeMillis()
  private var lastTick = 0L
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

  // the swaths move slowly: 30 steps a second are enough, a scroll frame in between reuses the last step
  private val tick = object : Choreographer.FrameCallback {
    override fun doFrame(frameTimeNanos: Long) {
      if (!ticking) return
      val now = SystemClock.uptimeMillis()
      if (now - lastTick >= 33) {
        lastTick = now
        draw()
      }
      Choreographer.getInstance().postFrameCallback(this)
    }
  }

  private fun live() = effect != null && active && barHeight > 0f && width > 0 && height > 0

  private fun draw() {
    if (Build.VERSION.SDK_INT < 33 || effect == null) return
    if (!live()) {
      LiquidEffect.clear(this)
      return
    }
    val time = if (flow) (SystemClock.uptimeMillis() - born) / 1000f else 0f
    effect.apply(this, height - barHeight * density, density, time, light)
  }

  private fun refresh() {
    draw()
    val run = live() && flow && shown
    if (run && !ticking) {
      ticking = true
      Choreographer.getInstance().postFrameCallback(tick)
    } else if (!run && ticking) {
      ticking = false
      Choreographer.getInstance().removeFrameCallback(tick)
    }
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
    shown = false
    refresh()
    super.onDetachedFromWindow()
  }
}
