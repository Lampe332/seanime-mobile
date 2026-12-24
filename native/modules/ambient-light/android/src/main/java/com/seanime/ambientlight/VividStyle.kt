// geschrieben nach: Verfahren der Browser-Erweiterung youtube-ambilight (Randstreifen nach außen, Weichzeichner,
// Ausblenden nach der Ausbreitung), eigenständig umgesetzt; Android-Doku PixelCopy
package com.seanime.ambientlight

/**
 * Vivid: the picture shines on past its edge. Each bar mirrors the strip of the picture beside it, softly blurred, as
 * bright as the picture where they meet, and follows the video sample by sample. The light has a fixed reach: a narrow
 * bar is lit up to the display's edge, a wide one ends in black.
 *
 * `calm` keeps the look but lets it change as slowly as Soft.
 */
internal class VividStyle(calm: Boolean) : GridStyle(WIDTH, HEIGHT) {
  override val intervalMs = if (calm) 250L else 33L
  // twice as fine as needed: Android scales the copy without averaging, single bright dots would flicker in the bars
  override val sampleWidth = 2 * WIDTH
  override val sampleHeight = 2 * HEIGHT
  // just enough that a flash in the video rises and falls softer in the bars
  override val easeMs = if (calm) 350f else 40f
  override val frameMs = if (calm) 33L else 16L
  override val strength = 1f
  override val reach = 0.27f
  override val endsAtEdge = false
  override val hold = 0.1f
  override val strip = 0.12f

  private val colours = FloatArray(WIDTH * HEIGHT * 3)
  private val between = FloatArray(colours.size)

  override fun prepare(frame: AmbientFrame): FloatArray {
    val rgb = frame.rgb
    val line = sampleWidth * 3
    for (y in 0 until HEIGHT) for (x in 0 until WIDTH) for (c in 0..2) {
      val at = 2 * y * line + 2 * x * 3 + c
      colours[(y * WIDTH + x) * 3 + c] = (rgb[at] + rgb[at + 3] + rgb[at + line] + rgb[at + line + 3]) / 4f
    }
    // three passes come close to a round blur of 5 % of the picture's height
    for (pass in 0..2) {
      val radius = if (pass == 0) 2 else 1
      boxBlur(colours, between, WIDTH, HEIGHT, 1, WIDTH, radius)
      boxBlur(between, colours, HEIGHT, WIDTH, WIDTH, 1, radius)
    }
    return colours
  }

  private companion object {
    const val WIDTH = 64
    const val HEIGHT = 36
  }
}
