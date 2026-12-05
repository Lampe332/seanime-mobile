// geschrieben nach: Expo Modules API (ExpoView), Android-Doku Choreographer.FrameCallback und
// ViewTreeObserver.OnScrollChangedListener; keine Vorlage
package com.seanime.liquidglass

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.os.Build
import androidx.annotation.RequiresApi
import android.os.SystemClock
import android.view.ViewTreeObserver
import android.view.animation.PathInterpolator
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/**
 * Holds the pages and draws the liquid glass of the bottom bar and the open More panel into its own layer (LiquidEffect). Below API 33, or
 * while not active, it is a plain container; it always stays the pages' holder so switching the glass rebuilds nothing.
 */
class LiquidGlassView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val effect: LiquidEffect? = if (Build.VERSION.SDK_INT >= 33) LiquidEffect.create() else null
  private val density = resources.displayMetrics.density

  var barHeight = 0f
    set(v) { field = v; refresh() }
  var active = true
    set(v) { field = v; refresh() }
  /** Kept for the module's prop: the iOS 27 glass has no flowing swaths, so it draws nothing while idle */
  var flow = true
  var light = false
    set(v) { field = v; refresh() }
  var readable = 0.15f
    set(v) { field = v; refresh() }
  /** The open More panel: x, y, width, height, corner radius in dp (the host's coordinates); empty while closed */
  // [5] origin x (0 left, 1 right; the bottom edge), [6] in ms, [7] out ms, [8] scale in, [9] scale out, [10] page dim:
  // the New sheet's glass grows out of the More button and leaves as a whole with the sheet (Kritik 15, 29)
  var panel: List<Double> = emptyList()
    set(v) {
      val opening = field.size < 5 && v.size >= 5
      val closing = field.size >= 5 && v.size < 5
      if (v.size >= 5) shownPanel = v
      field = v
      when {
        opening -> animatePanel(1f, v.getOrElse(6) { 0.0 }.toLong(), true)
        closing -> animatePanel(0f, shownPanel.getOrElse(7) { 0.0 }.toLong(), false)
        else -> refresh()
      }
    }
  private var shownPanel: List<Double> = emptyList()
  private var panelT = 0f
  private var panelOpening = true
  private var panelAnim: ValueAnimator? = null
  private fun animatePanel(target: Float, ms: Long, opening: Boolean) {
    panelAnim?.cancel()
    panelOpening = opening
    if (ms <= 0L || !live()) {
      panelT = target
      refresh()
      return
    }
    val from = panelT
    panelAnim = ValueAnimator.ofFloat(0f, 1f).apply {
      duration = ms
      // the same curves as the sheet (motion.ts SHEET_EASE_IN / SHEET_EASE_OUT)
      interpolator = if (opening) PathInterpolator(0.25f, 1.1f, 0.4f, 1f) else PathInterpolator(0.4f, 0f, 0.2f, 1f)
      addUpdateListener {
        panelT = from + (target - from) * (it.animatedValue as Float)
        draw()
      }
      start()
    }
  }
  /** The New layout's pill (package 7) instead of the strip: side margin, gap above the bottom, height, radius in dp */
  var pill: List<Double> = emptyList()
    set(v) { field = v; refresh() }
  /** The pill shrunk (page scrolled down): eases to 48 / 62 around its bottom centre with the bar's own animation */
  var compact = false
    set(v) {
      if (field == v) return
      field = v
      shrinkTo(if (v) 1f else 0f)
    }

  // 0 open, 1 shrunk; only the shader's rectangle moves, the layer keeps the open pill's size (no new HWUI layer per frame)
  private var shrinkT = 0f
  private var shrinkAnim: ValueAnimator? = null

  private fun shrinkTo(target: Float) {
    shrinkAnim?.cancel()
    if (!live() || pill.size < 4) {
      shrinkT = target
      refresh()
      return
    }
    shrinkAnim = ValueAnimator.ofFloat(shrinkT, target).apply {
      duration = SHRINK_MS
      interpolator = PathInterpolator(0.2f, 0f, 0f, 1f)
      addUpdateListener { shrinkT = it.animatedValue as Float; draw() }
      start()
    }
  }

  private val scrolled = ViewTreeObserver.OnScrollChangedListener { rerecord() }

  private fun live() = effect != null && active && barHeight > 0f && width > 0 && height > 0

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
    var dim = 0f
    val p = if (panel.size >= 5) panel else shownPanel
    if (p.size >= 5 && (panel.size >= 5 || panelT > 0.001f)) {
      val t = panelT
      val alpha = t.coerceIn(0f, 1f)
      val from = (if (panelOpening) p.getOrElse(8) { 1.0 } else p.getOrElse(9) { 1.0 }).toFloat()
      val sc = from + (1f - from) * t
      val x = p[0].toFloat() * density
      val y = p[1].toFloat() * density
      val pw = p[2].toFloat() * density
      val ph = p[3].toFloat() * density
      val ox = x + p.getOrElse(5) { 1.0 }.toFloat() * pw
      val oy = y + ph
      floatArrayOf(ox + (x - ox) * sc, oy + (y - oy) * sc, ox + (x + pw - ox) * sc, oy, p[4].toFloat() * density * sc, 2f - alpha).copyInto(s, 0)
      dim = p.getOrElse(10) { 0.0 }.toFloat() * alpha
      n = 1
    }
    // the pill: the open one gives the layer's top, the shrunk one is the same capsule scaled around its bottom centre
    var pillTop = Float.NaN
    if (pill.size >= 4) {
      val scale = 1f - shrinkT * (1f - COMPACT_SCALE)
      val bottom = h - pill[1].toFloat() * density
      val pw = (w - 2f * pill[0].toFloat() * density) * scale
      val ph = pill[2].toFloat() * density
      pillTop = bottom - ph
      floatArrayOf(w / 2f - pw / 2f, bottom - ph * scale, w / 2f + pw / 2f, bottom, pill[3].toFloat() * density * scale, 0f).copyInto(s, n * 6)
    } else floatArrayOf(-over, h - barHeight * density, w + over, h + over, 0f, 0f).copyInto(s, n * 6)
    n++
    // Kritik 2, 27: the frost 10 dp (bar) / 12 dp (with the sheet), about 26 to 32 px on the S22, so only a calm hint of
    // colour stays; dark at brightness .85 / .78, light at full brightness (no grey glass)
    val blurDp = if (n > 1) 12f else 10f
    // the glass layer is the strip from the highest surface down, plus the bar lens' 14 dp (it also holds the bar's 6 dp /
    // 18 dp shadow) and the blur's 3 sigma above it, so neither reaches the strip's clamped top edge
    var top = h
    for (i in 0 until n) top = minOf(top, s[i * 6 + 1])
    if (!pillTop.isNaN()) top = minOf(top, pillTop)
    // with the panel the layer spans the whole page: its top would follow the panel's animation, and HWUI allocates a
    // new layer for every new size (measured: More open/close 53 % janky frames with a moving strip)
    val strip = if (n > 1) 0 else maxOf(0f, top - (14f + 3f * blurDp) * density).toInt()
    for (i in 0 until n) {
      s[i * 6 + 1] -= strip
      s[i * 6 + 3] -= strip
    }
    layer.top = strip
    layer.fx = effect.effect(s, n, w, h - strip, density, light, readable, blurDp, if (light) 1f else if (n > 1) 0.78f else 0.85f, dim)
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

  private fun refresh() = draw()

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
    refresh()
  }

  override fun onDetachedFromWindow() {
    shrinkAnim?.cancel()
    panelAnim?.cancel()
    viewTreeObserver.removeOnScrollChangedListener(scrolled)
    viewTreeObserver.removeOnDrawListener(redraw)
    refresh()
    super.onDetachedFromWindow()
  }

  private companion object {
    const val CATCH_UP_MS = 250L
    /** the pill's shrink, as the bar's own (app-navigation NavBar) */
    const val SHRINK_MS = 300L
    const val COMPACT_SCALE = 48f / 62f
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
