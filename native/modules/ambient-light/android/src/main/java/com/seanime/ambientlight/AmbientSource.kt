// geschrieben nach: Android-Doku PixelCopy.request(Surface, Rect, Bitmap, …) und HandlerThread; keine Vorlage
package com.seanime.ambientlight

import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.view.PixelCopy
import android.view.SurfaceView
import java.util.concurrent.CopyOnWriteArraySet
import kotlin.math.max

/** One small sample of the video: rows from the top, three floats (red, green, blue; 0 to 1) per pixel. Read only,
 *  and only during the call that hands it over: the next sample is written into the same one */
class AmbientFrame(val width: Int, val height: Int, val rgb: FloatArray)

/**
 * The colours of the running video, taken from its SurfaceView. One view at a time drives it (start/stop, UI thread);
 * any number of views may listen. A copy blocks the thread that asks for it, so all of it runs on a thread of its own,
 * which only lives while samples are taken.
 */
object AmbientSource {
  /** Called on the sampling thread, so the heavy part of a look stays off the UI thread */
  fun interface Listener { fun onFrame(frame: AmbientFrame) }

  private const val PAUSED_MS = 500L

  private val listeners = CopyOnWriteArraySet<Listener>()
  private var owner: Any? = null
  private var session: Session? = null

  fun listen(listener: Listener) { listeners.add(listener) }
  fun unlisten(listener: Listener) { listeners.remove(listener) }

  /** Samples `crop` (px of the surface) from now on; the same call again changes nothing. A paused picture still changes
   *  when the user jumps, whenever the stream gets there, so it is looked at too, just rarely */
  fun start(owner: Any, surface: SurfaceView, crop: Rect, style: AmbientStyle, playing: Boolean) {
    this.owner = owner
    if (session?.matches(surface, crop, style) != true) {
      session?.close()
      session = Session(surface, Rect(crop), style)
    }
    session?.playing = playing
  }

  fun stop(owner: Any) {
    if (this.owner !== owner) return
    this.owner = null
    session?.close()
    session = null
  }

  private class Session(private val view: SurfaceView, private val crop: Rect, private val style: AmbientStyle) : Runnable {
    private val thread = HandlerThread("AmbientLight").apply { start() }
    private val handler = Handler(thread.looper)
    private val bitmap = Bitmap.createBitmap(style.sampleWidth, style.sampleHeight, Bitmap.Config.ARGB_8888)
    private val pixels = IntArray(bitmap.width * bitmap.height)
    private val frame = AmbientFrame(bitmap.width, bitmap.height, FloatArray(pixels.size * 3))
    private var askedAt = 0L
    @Volatile private var closed = false
    @Volatile var playing = true

    init { handler.post(this) }

    fun matches(view: SurfaceView, crop: Rect, style: AmbientStyle) = this.view === view && this.crop == crop && this.style === style

    fun close() {
      closed = true
      thread.quitSafely()
    }

    // the next copy is only asked for when this one is done, so there are never two
    override fun run() {
      if (closed) return
      askedAt = SystemClock.uptimeMillis()
      val surface = view.holder.surface
      if (surface == null || !surface.isValid) return again()
      try {
        PixelCopy.request(surface, crop, bitmap, { result ->
          if (result == PixelCopy.SUCCESS && !closed) deliver()
          again()
        }, handler)
      } catch (_: IllegalArgumentException) {
        // the surface went away between the check and the copy
        again()
      }
    }

    /** The app's own drawing shares its thread with the copies: at least half of the time stays free of them */
    private fun again() {
      val now = SystemClock.uptimeMillis()
      val interval = if (playing) style.intervalMs else max(style.intervalMs, PAUSED_MS)
      if (!closed) handler.postAtTime(this, max(askedAt + interval, now + (now - askedAt)))
    }

    private fun deliver() {
      bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
      val rgb = frame.rgb
      for (i in pixels.indices) {
        val p = pixels[i]
        rgb[i * 3] = (p shr 16 and 0xFF) / 255f
        rgb[i * 3 + 1] = (p shr 8 and 0xFF) / 255f
        rgb[i * 3 + 2] = (p and 0xFF) / 255f
      }
      for (listener in listeners) listener.onFrame(frame)
    }
  }
}
