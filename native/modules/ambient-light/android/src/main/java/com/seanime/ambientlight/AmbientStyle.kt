// geschrieben nach: Android-Doku BitmapShader und Paint.setDither; keine Vorlage
package com.seanime.ambientlight

import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Shader
import kotlin.math.ceil
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.random.Random

/** Where the light falls, in px of the view: `bars` is everything of the view outside the picture, without overlaps */
class AmbientStage(val width: Int, val height: Int, val picture: Rect, minBar: Int) {
  val bars: List<Rect> = listOf(
    Rect(0, 0, width, picture.top),
    Rect(0, picture.bottom, width, height),
    Rect(0, picture.top, picture.left, picture.bottom),
    Rect(picture.right, picture.top, width, picture.bottom),
  ).filter { min(it.width(), it.height()) >= minBar }

  fun same(other: AmbientStage?) = other != null && width == other.width && height == other.height && picture == other.picture
}

/** Everything a look decides: how often and how finely the video is sampled, how fast its colours move, how they are drawn */
interface AmbientStyle {
  val intervalMs: Long
  val sampleWidth: Int
  val sampleHeight: Int
  /** Time constant of the easing towards the newest sample: after three of them it is there. 0 = at once */
  val easeMs: Float
  /** Time between two drawn frames while the colours move */
  val frameMs: Long
  /** On the sampling thread: the sample as `draw` wants it, always the same size. The frame itself stays untouched; the
   *  result only holds until the next call */
  fun prepare(frame: AmbientFrame): FloatArray
  /** On the UI thread: `colours` is the eased result of `prepare`, `gain` 0 to 1 fades the light in. Only draw into `stage.bars` */
  fun draw(canvas: Canvas, stage: AmbientStage, colours: FloatArray, gain: Float)
}

/** The one place that picks a look for the setting's value; `calm` = Android's "Remove animations" is on */
fun ambientStyle(mode: String, calm: Boolean): AmbientStyle = when (mode) {
  "vivid" -> VividStyle(calm)
  else -> SoftStyle()
}

/** Box blur along one axis: `count` pixels `step` apart, for each of `lines` lines `lineStep` apart; edges repeat */
internal fun boxBlur(from: FloatArray, to: FloatArray, count: Int, lines: Int, step: Int, lineStep: Int, radius: Int) {
  val share = 1f / (2 * radius + 1)
  for (line in 0 until lines) for (c in 0..2) {
    fun at(i: Int) = from[(line * lineStep + i.coerceIn(0, count - 1) * step) * 3 + c]
    var sum = 0f
    for (i in -radius..radius) sum += at(i)
    for (i in 0 until count) {
      to[(line * lineStep + i * step) * 3 + c] = sum * share
      sum += at(i + radius + 1) - at(i - radius)
    }
  }
}

/**
 * A look whose `prepare` returns gridWidth x gridHeight colours of the whole picture, blurred. The light is computed for
 * a coarse grid of the view and scaled up by the GPU with dithering, so neither the grid nor single steps of a dark
 * colour show.
 */
internal abstract class GridStyle(private val gridWidth: Int, private val gridHeight: Int) : AmbientStyle {
  /** Brightness beside the picture */
  protected abstract val strength: Float
  /** The light ends after this share of the picture's height ... */
  protected abstract val reach: Float
  /** ... or, if true, at the display's edge when that is nearer */
  protected abstract val endsAtEdge: Boolean
  /** Share of the way out that keeps the full brightness */
  protected abstract val hold: Float
  /** Share of the picture beside the bar that is mirrored into it; 0 = only the outermost colours */
  protected abstract val strip: Float

  private var stage: AmbientStage? = null
  private var cell = 1f
  private var columns = 0
  // two bitmaps in turn: the render thread may still read the last one
  private var bitmaps = emptyArray<Bitmap>()
  private var turn = 0
  private var pixels = IntArray(0)
  // the grid's lit cells: index, place in the sample, brightness and a fixed rounding offset that breaks up colour steps
  private var cells = IntArray(0)
  private var u = FloatArray(0)
  private var v = FloatArray(0)
  private var light = FloatArray(0)
  private var offset = FloatArray(0)
  private val matrix = Matrix()
  private val paint = Paint().apply { isDither = true; isFilterBitmap = true; isAntiAlias = false }

  private fun layout(next: AmbientStage) {
    stage = next
    cell = max(next.width, next.height) / 160f
    columns = ceil(next.width / cell).toInt()
    val rows = ceil(next.height / cell).toInt()
    pixels = IntArray(columns * rows) { 0xFF shl 24 }
    bitmaps = Array(2) { Bitmap.createBitmap(columns, rows, Bitmap.Config.ARGB_8888) }
    val picture = next.picture
    val farthest = picture.height() * reach
    val count = columns * rows
    val cells = IntArray(count)
    val u = FloatArray(count)
    val v = FloatArray(count)
    val light = FloatArray(count)
    var lit = 0
    for (row in 0 until rows) for (column in 0 until columns) {
      val x = (column + 0.5f) * cell
      val y = (row + 0.5f) * cell
      // cells just inside the picture count too: the bars' first pixels are mixed with them
      val inside = min(min(x - picture.left, picture.right - x), min(y - picture.top, picture.bottom - y))
      if (inside > 2 * cell) continue
      val dx = max(max(picture.left - x, x - picture.right), 0f)
      val dy = max(max(picture.top - y, y - picture.bottom), 0f)
      val reachX = reachOf(if (x < picture.left) picture.left else next.width - picture.right, farthest)
      val reachY = reachOf(if (y < picture.top) picture.top else next.height - picture.bottom, farthest)
      val away = max((min(hypot(dx / reachX, dy / reachY), 1f) - hold) / (1f - hold), 0f)
      val inX = min(dx / farthest, 1f) * strip * picture.width()
      val inY = min(dy / farthest, 1f) * strip * picture.height()
      val fromX = if (x < picture.left) picture.left + inX else if (x > picture.right) picture.right - inX else x
      val fromY = if (y < picture.top) picture.top + inY else if (y > picture.bottom) picture.bottom - inY else y
      cells[lit] = row * columns + column
      u[lit] = ((fromX - picture.left) / picture.width() * gridWidth - 0.5f).coerceIn(0f, gridWidth - 1f)
      v[lit] = ((fromY - picture.top) / picture.height() * gridHeight - 0.5f).coerceIn(0f, gridHeight - 1f)
      light[lit] = strength * (1f - away * away * (3f - 2f * away))
      lit++
    }
    this.cells = cells.copyOf(lit)
    this.u = u.copyOf(lit)
    this.v = v.copyOf(lit)
    this.light = light.copyOf(lit)
    val random = Random(1)
    offset = FloatArray(lit) { random.nextFloat() }
    matrix.setScale(cell, cell)
  }

  private fun reachOf(bar: Int, farthest: Float) = max(if (endsAtEdge) min(bar.toFloat(), farthest) else farthest, 1f)

  override fun draw(canvas: Canvas, stage: AmbientStage, colours: FloatArray, gain: Float) {
    if (!stage.same(this.stage)) layout(stage)
    for (i in cells.indices) {
      val left = u[i].toInt()
      val top = v[i].toInt()
      val right = min(left + 1, gridWidth - 1)
      val bottom = min(top + 1, gridHeight - 1)
      val fx = u[i] - left
      val fy = v[i] - top
      val scale = 255f * light[i] * gain
      var argb = 0xFF
      for (c in 0..2) {
        val above = colours[(top * gridWidth + left) * 3 + c] * (1 - fx) + colours[(top * gridWidth + right) * 3 + c] * fx
        val below = colours[(bottom * gridWidth + left) * 3 + c] * (1 - fx) + colours[(bottom * gridWidth + right) * 3 + c] * fx
        val value = (above * (1 - fy) + below * fy) * scale
        argb = argb shl 8 or min((value + offset[i]).toInt(), 255)
      }
      pixels[cells[i]] = argb
    }
    turn = 1 - turn
    val bitmap = bitmaps[turn]
    bitmap.setPixels(pixels, 0, columns, 0, 0, columns, bitmap.height)
    // a new shader each time: an old one keeps the picture it was made with
    paint.shader = BitmapShader(bitmap, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply { setLocalMatrix(matrix) }
    for (bar in stage.bars) canvas.drawRect(bar, paint)
  }
}

/**
 * Soft: a calm, dim glow. Each bar takes the wide-blurred colours of the picture's edge beside it and fades to black
 * towards the display's edge.
 */
private class SoftStyle : GridStyle(48, 27) {
  override val intervalMs = 250L
  override val sampleWidth = 48
  override val sampleHeight = 27
  override val easeMs = 350f
  override val frameMs = 33L
  override val strength = 0.5f
  override val reach = 0.8f
  override val endsAtEdge = true
  override val hold = 0f
  override val strip = 0f

  override fun prepare(frame: AmbientFrame): FloatArray {
    var from = frame.rgb
    repeat(2) {
      from = blur(from, frame.width, frame.height, 1, frame.width, 5)
      from = blur(from, frame.height, frame.width, frame.width, 1, 4)
    }
    return from
  }

  private fun blur(from: FloatArray, count: Int, lines: Int, step: Int, lineStep: Int, radius: Int) =
    FloatArray(from.size).also { boxBlur(from, it, count, lines, step, lineStep, radius) }
}
