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
  /** On the sampling thread: the sample as `draw` wants it (same size); the frame itself stays untouched */
  fun prepare(frame: AmbientFrame): FloatArray
  /** On the UI thread: `colours` is the eased result of `prepare`, `gain` 0 to 1 fades the light in. Only draw into `stage.bars` */
  fun draw(canvas: Canvas, stage: AmbientStage, colours: FloatArray, gain: Float)
}

/** The one place that picks a look for the setting's value */
fun ambientStyle(mode: String): AmbientStyle = when (mode) {
  // "vivid" gets a look of its own here; until then it is the soft one
  else -> SoftStyle()
}

/**
 * Soft: a calm, dim glow. Each bar takes the wide-blurred colours of the picture's edge beside it and fades to black
 * towards the display's edge. It is computed for a coarse grid and scaled up by the GPU with dithering, so neither the
 * grid nor single steps of a dark colour show.
 */
private class SoftStyle : AmbientStyle {
  override val intervalMs = 250L
  override val sampleWidth = 48
  override val sampleHeight = 27
  override val easeMs = 350f
  override val frameMs = 33L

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

  override fun prepare(frame: AmbientFrame): FloatArray {
    var from = frame.rgb
    repeat(2) {
      from = blur(from, frame.width, frame.height, 1, frame.width, 5)
      from = blur(from, frame.height, frame.width, frame.width, 1, 4)
    }
    return from
  }

  /** Box blur along one axis: `count` pixels `step` apart, for each of `lines` lines `lineStep` apart; edges repeat */
  private fun blur(from: FloatArray, count: Int, lines: Int, step: Int, lineStep: Int, radius: Int): FloatArray {
    val to = FloatArray(from.size)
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
    return to
  }

  private fun layout(next: AmbientStage) {
    stage = next
    cell = max(next.width, next.height) / 160f
    columns = ceil(next.width / cell).toInt()
    val rows = ceil(next.height / cell).toInt()
    pixels = IntArray(columns * rows) { 0xFF shl 24 }
    bitmaps = Array(2) { Bitmap.createBitmap(columns, rows, Bitmap.Config.ARGB_8888) }
    val picture = next.picture
    val farthest = picture.height() * REACH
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
      val reachX = min((if (x < picture.left) picture.left else next.width - picture.right).toFloat(), farthest).coerceAtLeast(1f)
      val reachY = min((if (y < picture.top) picture.top else next.height - picture.bottom).toFloat(), farthest).coerceAtLeast(1f)
      val away = min(hypot(dx / reachX, dy / reachY), 1f)
      cells[lit] = row * columns + column
      u[lit] = ((x - picture.left) / picture.width() * sampleWidth - 0.5f).coerceIn(0f, sampleWidth - 1f)
      v[lit] = ((y - picture.top) / picture.height() * sampleHeight - 0.5f).coerceIn(0f, sampleHeight - 1f)
      light[lit] = STRENGTH * (1f - away * away * (3f - 2f * away))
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

  override fun draw(canvas: Canvas, stage: AmbientStage, colours: FloatArray, gain: Float) {
    if (!stage.same(this.stage)) layout(stage)
    for (i in cells.indices) {
      val left = u[i].toInt()
      val top = v[i].toInt()
      val right = min(left + 1, sampleWidth - 1)
      val bottom = min(top + 1, sampleHeight - 1)
      val fx = u[i] - left
      val fy = v[i] - top
      val scale = 255f * light[i] * gain
      var argb = 0xFF
      for (c in 0..2) {
        val above = colours[(top * sampleWidth + left) * 3 + c] * (1 - fx) + colours[(top * sampleWidth + right) * 3 + c] * fx
        val below = colours[(bottom * sampleWidth + left) * 3 + c] * (1 - fx) + colours[(bottom * sampleWidth + right) * 3 + c] * fx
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

  private companion object {
    /** Brightness beside the picture */
    const val STRENGTH = 0.5f
    /** The light ends at the display's edge, in tall bars after this share of the picture's height */
    const val REACH = 0.8f
  }
}
