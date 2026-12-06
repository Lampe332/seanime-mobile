// geschrieben nach: Expo Modules API (ExpoView), Android-Doku Choreographer.FrameCallback und
// ViewTreeObserver.OnScrollChangedListener; keine Vorlage
package com.seanime.liquidglass

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorSpace
import android.graphics.HardwareRenderer
import android.graphics.PixelFormat
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.hardware.HardwareBuffer
import android.media.Image
import android.media.ImageReader
import android.os.Build
import androidx.annotation.RequiresApi
import kotlin.math.ceil
import kotlin.math.floor
import android.os.SystemClock
import android.view.ViewTreeObserver
import android.view.animation.AnimationUtils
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
  // the panel's glass is baked once in its end geometry (GlassLayer); while it moves (hold) each frame only scales and
  // fades that layer and the dim: no new recording, no new frost, the pages are not recorded into the glass anew
  private var hold = false
  private var panelFrom = 1f
  private var panelPivotX = 0f
  private var panelPivotY = 0f
  private var panelDim = 0f
  private fun animatePanel(target: Float, ms: Long, opening: Boolean) {
    val old = panelAnim
    panelAnim = null
    old?.cancel()
    panelOpening = opening
    if (ms <= 0L || !live()) {
      hold = false
      panelT = target
      refresh()
      return
    }
    val from = panelT
    // the glass runs on the frame clock from here, as the rows' Reanimated clock: the animator would shift its start past
    // the long first frame (the panel's snapshot) and the rows would show before their glass
    val start = AnimationUtils.currentAnimationTimeMillis()
    // the same curves as the sheet (motion.ts SHEET_EASE_IN / SHEET_EASE_OUT)
    val ease = if (opening) PathInterpolator(0.25f, 1.1f, 0.4f, 1f) else PathInterpolator(0.4f, 0f, 0.2f, 1f)
    hold = true
    draw()
    panelAnim = ValueAnimator.ofFloat(0f, 1f).apply {
      duration = ms
      addUpdateListener {
        val f = ((AnimationUtils.currentAnimationTimeMillis() - start).toFloat() / ms).coerceIn(0f, 1f)
        panelT = from + (target - from) * ease.getInterpolation(f)
        movePanel()
        // a frame without recording this view anew (damage in the parent only)
        invalidateOutline()
      }
      addListener(object : AnimatorListenerAdapter() {
        override fun onAnimationEnd(animation: Animator) {
          if (panelAnim !== animation) return
          panelAnim = null
          panelT = target
          hold = false
          draw()
          rerecord(false)
        }
      })
      start()
    }
  }

  private fun movePanel() {
    val layer = layer ?: return
    val t = panelT
    // the glass leads the rows in (GLASS_LEAD) and stays full until they are gone (GLASS_OUT_HOLD, app-navigation)
    val alpha = (t / if (panelOpening) GLASS_LEAD else GLASS_OUT_HOLD).coerceIn(0f, 1f)
    layer.move(panelFrom + (1f - panelFrom) * t, alpha, panelPivotX, panelPivotY, panelDim * t.coerceIn(0f, 1f))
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
    layer.hold = hold
    if (!live()) {
      if (layer.fx != null) {
        layer.fx = null
        layer.setPanel(null, null, false)
        layer.releaseRenderer()
        panelKey = null
        invalidate()
      }
      return
    }
    // the bar's strip runs past the screen's sides and bottom so only its top edge has a rim
    val over = 40f * density
    val w = width.toFloat()
    val h = height.toFloat()
    val s = FloatArray(6)
    var n = 0
    val p = if (panel.size >= 5) panel else shownPanel
    val panelOn = p.size >= 5 && (panel.size >= 5 || panelT > 0.001f)
    if (panelOn) {
      // the panel's own layer: its end geometry plus 40 dp for the shadow, whole px, within the page (the frost clamps
      // at the page's edges as before)
      val x = p[0].toFloat() * density
      val y = p[1].toFloat() * density
      val pw = p[2].toFloat() * density
      val ph = p[3].toFloat() * density
      val l = floor(x - over).coerceAtLeast(0f)
      val t = floor(y - over).coerceAtLeast(0f)
      val r = ceil(x + pw + over).coerceAtMost(w)
      val b = ceil(y + ph + over).coerceAtMost(h)
      val rect = intArrayOf(l.toInt(), t.toInt(), r.toInt(), b.toInt())
      val ps = floatArrayOf(x - l, y - t, x + pw - l, y + ph - t, p[4].toFloat() * density, 1f)
      val key = ps + floatArrayOf(r - l, b - t, if (light) 1f else 0f, readable)
      if (!key.contentEquals(panelKey)) {
        panelKey = key
        // the snapshot's light as the window's own (ThreadedRenderer: light 0 dp above the window's top centre)
        getLocationInWindow(winLoc)
        layer.light(resources.displayMetrics.widthPixels / 2f - winLoc[0], -winLoc[1].toFloat(), density)
        layer.setPanel(rect, effect.effect(ps, 1, r - l, b - t, density, light, readable, 12f, if (light) 1f else 0.78f, 0f), true)
      } else layer.setPanel(rect, null, false)
      panelFrom = (if (panelOpening) p.getOrElse(8) { 1.0 } else p.getOrElse(9) { 1.0 }).toFloat()
      panelPivotX = x + p.getOrElse(5) { 1.0 }.toFloat() * pw - l
      panelPivotY = y + ph - t
      panelDim = p.getOrElse(10) { 0.0 }.toFloat()
      layer.dimOn = panelDim > 0f
      movePanel()
    } else {
      panelKey = null
      layer.setPanel(null, null, false, keep = true)
      layer.dimOn = false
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
    val blurDp = if (panelOn) 12f else 10f
    // the glass layer is the strip from the highest surface down, plus the bar lens' 14 dp (it also holds the bar's 6 dp /
    // 18 dp shadow) and the blur's 3 sigma above it, so neither reaches the strip's clamped top edge
    var top = h
    for (i in 0 until n) top = minOf(top, s[i * 6 + 1])
    if (!pillTop.isNaN()) top = minOf(top, pillTop)
    // the bar keeps its strip with the panel too (the panel has its own layer, drawn over it with its shadow and the dim
    // under both: page * (1 - dim) * (1 - shadow), as the shader's dim did)
    // R8: always the panel's 12 dp margin, so the strip keeps its size when the panel opens and closes (a new size made
    // HWUI allocate the glass layer anew in the open's first frame: S22 trace, flush layers 27 ms, allocateImageMemory 15 ms)
    val strip = maxOf(0f, top - (14f + 3f * 12f) * density).toInt()
    for (i in 0 until n) {
      s[i * 6 + 1] -= strip
      s[i * 6 + 3] -= strip
    }
    layer.top = strip
    layer.fx = effect.effect(s, n, w, h - strip, density, light, readable, blurDp, if (light) 1f else if (panelOn) 0.78f else 0.85f, 0f)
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

  // [withPanel] false only at the end of the panel's animation: its glass already shows the page as baked at the start
  private fun rerecord(withPanel: Boolean = true) {
    if (Build.VERSION.SDK_INT < 33 || hold) return
    lastRecord = SystemClock.uptimeMillis()
    layer?.record(width, height, withPanel)
  }

  private val redraw = ViewTreeObserver.OnDrawListener {
    if (SystemClock.uptimeMillis() - lastRecord >= CATCH_UP_MS) rerecord()
  }
  private var panelKey: FloatArray? = null
  private val winLoc = IntArray(2)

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
    val old = panelAnim
    panelAnim = null
    old?.cancel()
    hold = false
    // frees the panel's snapshot (a re-attached open panel takes a new one)
    layer?.setPanel(null, null, false)
    layer?.releaseRenderer()
    panelKey = null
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
    /** the panel's glass is opaque at this share of its unfold, and still opaque at this share of its fold */
    const val GLASS_LEAD = 0.5f
    const val GLASS_OUT_HOLD = 0.35f
  }
}

@RequiresApi(33)
private class GlassLayer {
  private val pages = RenderNode("SeanimeLiquidPages")
  private val glass = RenderNode("SeanimeLiquidGlass")
  // the open panel: its effect over the pages (end geometry), a layer holding it that is rendered once, and a node
  // without a layer above it that only scales and fades (a property of a layer's own node would render it anew)
  private val panelFx = RenderNode("SeanimeLiquidPanelFx")
  private val panelBaked = RenderNode("SeanimeLiquidPanelBaked").apply { setUseCompositingLayer(true, null) }
  private val panelMover = RenderNode("SeanimeLiquidPanelMover").apply { setHasOverlappingRendering(false) }
  private val dimNode = RenderNode("SeanimeLiquidDim").apply { setHasOverlappingRendering(false) }
  // R4a2: the panel's frost reads a GPU snapshot of the pages taken once per opening, not the live pages: any change on
  // the page (the hero carousel, a child's animated property) rendered the whole frosted panel layer anew every frame
  private val snapRoot = RenderNode("SeanimeLiquidPanelSnap")
  private var snapReader: ImageReader? = null
  private var snapRenderer: HardwareRenderer? = null
  private var snapImage: Image? = null
  private var snap: Bitmap? = null
  private var lightX = 0f
  private var lightY = 0f
  private var lightZ = 0f
  private var lightR = 0f
  /** The strip's top in px, the effect for it (null: no glass) */
  var top = 0
  var fx: RenderEffect? = null
    set(v) { field = v; glassDirty = true }
  /** While the panel moves: the strip is not recorded anew */
  var hold = false
  var dimOn = false
  private var glassDirty = true
  private var panelRect: IntArray? = null
  private var panelEffect: RenderEffect? = null
  private var panelDirty = false

  /** [rect] l, t, r, b in px (null: no panel); a new [effect] only when [changed]. A closed panel [keep]s its nodes, so
   *  HWUI keeps their layers for the next open instead of allocating them anew in its first frame */
  fun setPanel(rect: IntArray?, effect: RenderEffect?, changed: Boolean, keep: Boolean = false) {
    panelRect = rect
    if (rect == null) {
      if (!keep && (panelEffect != null || snap != null || panelMover.hasDisplayList())) {
        panelFx.discardDisplayList()
        panelBaked.discardDisplayList()
        panelMover.discardDisplayList()
        closeSnap()
      }
      panelEffect = null
      return
    }
    if (changed) { panelEffect = effect; panelDirty = true }
  }

  /** The window's light in this view's px (x, y) */
  fun light(x: Float, y: Float, density: Float) {
    lightX = x
    lightY = y
    lightZ = 600f * density
    lightR = 800f * density
  }

  fun move(scale: Float, alpha: Float, pivotX: Float, pivotY: Float, dim: Float) {
    panelMover.setPivotX(pivotX)
    panelMover.setPivotY(pivotY)
    panelMover.setScaleX(scale)
    panelMover.setScaleY(scale)
    panelMover.setAlpha(alpha)
    dimNode.setAlpha(dim)
  }

  fun draw(canvas: Canvas, width: Int, height: Int, children: (Canvas) -> Unit) {
    pages.setPosition(0, 0, width, height)
    val c = pages.beginRecording(width, height)
    try { children(c) } finally { pages.endRecording() }
    canvas.drawRenderNode(pages)
    val rect = panelRect
    if (rect != null && dimOn) {
      if (dimNode.setPosition(0, 0, width, height) || !dimNode.hasDisplayList()) {
        val d = dimNode.beginRecording(width, height)
        try { d.drawColor(Color.BLACK) } finally { dimNode.endRecording() }
      }
      canvas.drawRenderNode(dimNode)
    }
    if (!hold || glassDirty || !glass.hasDisplayList()) recordBar(width, height)
    canvas.drawRenderNode(glass)
    if (rect != null && panelEffect != null) {
      if (panelDirty || !panelFx.hasDisplayList()) recordPanel(rect)
      canvas.drawRenderNode(panelMover)
    } else if (panelMover.hasDisplayList()) {
      // closed: kept in the tree at alpha 0 (nothing drawn, its layers stay for the next open)
      panelMover.setAlpha(0f)
      canvas.drawRenderNode(panelMover)
    }
  }

  fun record(width: Int, height: Int, withPanel: Boolean) {
    recordBar(width, height)
    val rect = panelRect
    // a snapshot does not change while the panel is open: re-recording it would render the panel layer anew
    if (withPanel && rect != null && panelEffect != null && (snap == null || panelDirty)) recordPanel(rect)
  }

  private fun recordBar(width: Int, height: Int) {
    val fx = fx ?: return
    if (!pages.hasDisplayList() || top >= height) return
    glassDirty = false
    glass.setPosition(0, top, width, height)
    glass.setRenderEffect(fx)
    val c = glass.beginRecording(width, height - top)
    try {
      c.translate(0f, -top.toFloat())
      c.drawRenderNode(pages)
    } finally { glass.endRecording() }
  }

  private fun recordPanel(rect: IntArray) {
    if (!pages.hasDisplayList()) return
    val w = rect[2] - rect[0]
    val h = rect[3] - rect[1]
    if (panelDirty) {
      panelDirty = false
      takeSnap(rect, w, h)
    }
    val bitmap = snap
    panelFx.setPosition(0, 0, w, h)
    panelFx.setRenderEffect(panelEffect)
    val c = panelFx.beginRecording(w, h)
    try {
      if (bitmap != null) c.drawBitmap(bitmap, 0f, 0f, null)
      else {
        // no snapshot (renderer failed): the live pages, as before
        c.translate(-rect[0].toFloat(), -rect[1].toFloat())
        c.drawRenderNode(pages)
      }
    } finally { panelFx.endRecording() }
    if (panelBaked.setPosition(0, 0, w, h) || !panelBaked.hasDisplayList()) {
      val b = panelBaked.beginRecording(w, h)
      try { b.drawRenderNode(panelFx) } finally { panelBaked.endRecording() }
    }
    if (panelMover.setPosition(rect[0], rect[1], rect[2], rect[3]) || !panelMover.hasDisplayList()) {
      val m = panelMover.beginRecording(w, h)
      try { m.drawRenderNode(panelBaked) } finally { panelMover.endRecording() }
    }
  }

  // one frame of the pages' panel area into a GPU buffer, synchronous (ready before the first frame of the animation).
  // The renderer and its reader stay while the glass is on and the panel keeps its size: making them anew on every open
  // (a render context, a surface and its buffers) was most of the open's long first frame
  private fun takeSnap(rect: IntArray, w: Int, h: Int) {
    closeSnap()
    if (w <= 0 || h <= 0) return
    try {
      var reader = snapReader
      var r = snapRenderer
      if (reader == null || r == null || reader.width != w || reader.height != h) {
        releaseRenderer()
        reader = ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 2,
          HardwareBuffer.USAGE_GPU_SAMPLED_IMAGE or HardwareBuffer.USAGE_GPU_COLOR_OUTPUT)
        snapReader = reader
        r = HardwareRenderer()
        snapRenderer = r
        r.isOpaque = false
        r.setLightSourceAlpha(0.039f, 0.19f)
        r.setSurface(reader.surface)
        r.setContentRoot(snapRoot)
      }
      snapRoot.setPosition(0, 0, w, h)
      val c = snapRoot.beginRecording(w, h)
      try {
        c.translate(-rect[0].toFloat(), -rect[1].toFloat())
        c.drawRenderNode(pages)
      } finally { snapRoot.endRecording() }
      r.setLightSourceGeometry(lightX - rect[0], lightY - rect[1], lightZ, lightR)
      r.createRenderRequest().setWaitForPresent(true).syncAndDraw()
      val image = reader.acquireLatestImage()
      if (image == null) { releaseRenderer(); return }
      snapImage = image
      try { image.fence.awaitForever() } catch (_: Exception) {}
      val buffer = image.hardwareBuffer
      if (buffer == null) { releaseRenderer(); return }
      snap = Bitmap.wrapHardwareBuffer(buffer, ColorSpace.get(ColorSpace.Named.SRGB))
      buffer.close()
      if (snap == null) closeSnap()
    } catch (_: Exception) {
      releaseRenderer()
    }
  }

  /** The open's snapshot (its buffer goes back to the reader); the renderer stays for the next open */
  private fun closeSnap() {
    snap = null
    snapImage?.close()
    snapImage = null
  }

  /** The snapshot's renderer and reader too (glass off, detached, the panel's size changed) */
  fun releaseRenderer() {
    closeSnap()
    val r = snapRenderer
    snapRenderer = null
    if (r != null) {
      // unhook the pages first: destroy() frees the display lists of everything its root still draws, the pages too
      try {
        r.setContentRoot(null)
        r.createRenderRequest().syncAndDraw()
      } catch (_: Exception) {}
      r.destroy()
    }
    snapRoot.discardDisplayList()
    snapReader?.close()
    snapReader = null
  }
}
