// geschrieben nach: Expo Modules API (ExpoView), Android-Doku Choreographer.FrameCallback und
// ViewTreeObserver.OnScrollChangedListener; keine Vorlage
package com.seanime.liquidglass

import android.content.Context
import android.graphics.Canvas
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.os.Build
import androidx.annotation.RequiresApi
import android.os.SystemClock
import android.view.Choreographer
import android.view.ViewTreeObserver
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/**
 * Holds the pages and draws the liquid glass of the bottom bar and the open More panel into its own layer (LiquidEffect). Below API 33, or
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
  var readable = 0.15f
    set(v) { field = v; refresh() }
  /** The open More panel: x, y, width, height, corner radius in dp (the host's coordinates); empty while closed */
  var panel: List<Double> = emptyList()
    set(v) { field = v; refresh() }

  private val scrolled = ViewTreeObserver.OnScrollChangedListener {
    moved()
    rerecord()
  }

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
    val layer = layer ?: return
    if (!live()) {
      if (layer.fx != null) {
        layer.fx = null
        invalidate()
      }
      return
    }
    // the bar's strip runs past the screen's sides and bottom so only its top edge has a rim; the panel is listed first
    val over = 40f * density
    val w = width.toFloat()
    val h = height.toFloat()
    val s = FloatArray(12)
    var n = 0
    if (panel.size >= 5) {
      val x = panel[0].toFloat() * density
      val y = panel[1].toFloat() * density
      floatArrayOf(x, y, x + panel[2].toFloat() * density, y + panel[3].toFloat() * density, panel[4].toFloat() * density, 1f).copyInto(s, 0)
      n = 1
    }
    floatArrayOf(-over, h - barHeight * density, w + over, h + over, 0f, 0f).copyInto(s, n * 6)
    n++
    // template blur: bar 26px, classic sheet 34px (v3_glass_extra.css --bl)
    // template lg.css .lg-on: --lbl 2px / --lbr .72 on the bar, 12px / .78 on the sheet (one frost for the whole layer)
    val blurDp = if (n > 1) 12f else 2f
    // the glass layer is the strip from the highest surface down, plus the lens' 24 dp and the blur's 3 sigma above it,
    // so neither reaches the strip's clamped top edge
    var top = h
    for (i in 0 until n) top = minOf(top, s[i * 6 + 1])
    // with the panel the layer spans the whole page: its top would follow the panel's animation, and HWUI allocates a
    // new layer for every new size (measured: More open/close 53 % janky frames with a moving strip)
    val strip = if (n > 1) 0 else maxOf(0f, top - (24f + 3f * blurDp) * density).toInt()
    for (i in 0 until n) {
      s[i * 6 + 1] -= strip
      s[i * 6 + 3] -= strip
    }
    layer.top = strip
    layer.fx = effect.effect(s, n, w, h - strip, density, flowTime, light, readable, blurDp, if (n > 1) 0.78f else 0.72f)
    invalidate()
  }

  // the pages go into their own node and are drawn sharp; the glass layer redraws that node shifted into the strip and
  // runs the effect only there (as Kyant's backdrop: a glass-sized layer that records the backdrop layer)
  private val layer: GlassLayer? = if (Build.VERSION.SDK_INT >= 33 && effect != null) GlassLayer() else null

  override fun dispatchDraw(canvas: Canvas) {
    val layer = layer
    if (Build.VERSION.SDK_INT < 33 || layer == null || layer.fx == null || !canvas.isHardwareAccelerated || layer.top >= height) {
      super.dispatchDraw(canvas)
      return
    }
    layer.draw(canvas, width, height) { super.dispatchDraw(it) }
  }

  // HWUI renders a layer again only when its own recording or properties change; a scroll or a new image damages the
  // pages' node once, under this view, so the strip is recorded anew (one op, no layout, no extra frame) on every scroll
  // and otherwise at most every CATCH_UP_MS of drawn frames: recording on every frame re-rendered the whole frosted
  // page for each frame of the More panel's animation (measured 30 % janky frames)
  private var lastRecord = 0L

  private fun rerecord() {
    if (Build.VERSION.SDK_INT < 33) return
    lastRecord = SystemClock.uptimeMillis()
    layer?.record(width, height)
  }

  private val redraw = ViewTreeObserver.OnDrawListener {
    if (SystemClock.uptimeMillis() - lastRecord >= CATCH_UP_MS) rerecord()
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
    viewTreeObserver.addOnDrawListener(redraw)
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
    viewTreeObserver.removeOnDrawListener(redraw)
    shown = false
    refresh()
    super.onDetachedFromWindow()
  }

  private companion object {
    const val STEP_MS = 66L
    const val SETTLE_MS = 700L
    const val CATCH_UP_MS = 250L
  }
}

@RequiresApi(33)
private class GlassLayer {
  private val pages = RenderNode("SeanimeLiquidPages")
  private val glass = RenderNode("SeanimeLiquidGlass")
  /** The strip's top in px, the effect for it (null: no glass) */
  var top = 0
  var fx: RenderEffect? = null

  fun draw(canvas: Canvas, width: Int, height: Int, children: (Canvas) -> Unit) {
    pages.setPosition(0, 0, width, height)
    val c = pages.beginRecording(width, height)
    try { children(c) } finally { pages.endRecording() }
    canvas.drawRenderNode(pages)
    record(width, height)
    canvas.drawRenderNode(glass)
  }

  fun record(width: Int, height: Int) {
    val fx = fx ?: return
    if (!pages.hasDisplayList() || top >= height) return
    glass.setPosition(0, top, width, height)
    glass.setRenderEffect(fx)
    val c = glass.beginRecording(width, height - top)
    try {
      c.translate(0f, -top.toFloat())
      c.drawRenderNode(pages)
    } finally { glass.endRecording() }
  }
}
