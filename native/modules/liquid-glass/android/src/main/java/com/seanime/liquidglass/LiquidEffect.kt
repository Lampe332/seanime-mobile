// Shader-Port (4.6.0 Paket 13c). Übernommen, nicht neu entworfen:
// - Kyant0/AndroidLiquidGlass, Bibliothek "backdrop", Commit e09a0cb02de6d566c9de0070fcd3329d759ea005, Apache-2.0 (NOTICE):
//   backdrop/src/commonMain/kotlin/com/kyant/backdrop/internal/Shaders.kt (RoundedRectSDF, Brechung mit Dispersion,
//   DefaultHighlight), effects/ColorFilter.kt (colorControlsColorFilter = vibrancy), Kette vibrancy -> blur -> lens wie
//   app/.../catalog/components/LiquidBottomTabs.kt
// - Rauchschwaden (seit iOS-27-Ziel nur noch als stille Spur auf dem Sheet): die zwei feTurbulence-Ebenen der Vorschau (vorlagen_generator/lg.css .lgfl, Frequenzen 1:1); das Rauschen
//   selbst ist Inigo Quilez' "Gradient Noise 2D" (MIT). iyinchao/liquid-glass-studio (MIT, 36e8ef2) hat kein Rauschmuster
//   (seine Bewegung kommt aus Hintergrundvideos), daraus ist nichts übernommen.
// - Farben, Tönung, Rand: Vorschau v3_glass_extra.css (.cls.g .cnav / .csheet) und lg.css (.lg-big Rand, Blur, Sättigung)
package com.seanime.liquidglass

import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.util.Log
import androidx.annotation.RequiresApi

/**
 * The liquid glass of the glass strip's layer as one render effect: the page stays sharp, and up to four glass surfaces (rounded
 * rects in px, first listed wins) show the frosted page (vibrancy + blur, as Kyant's backdrop), bent by Kyant's lens with
 * dispersion, tinted, with iOS 27's thin rim, dark outer edge and soft shadow and Kyant's highlight. API 33+ only.
 */
@RequiresApi(33)
internal class LiquidEffect private constructor(private val shader: RuntimeShader) {
  private var frostSigma = -1f
  private var frostScale = -1f
  private var frost: RenderEffect? = null

  /**
   * The effect for the glass layer (a strip of the page as Kyant's glass-sized backdrop layer, not the whole page: the
   * blur then only runs over the strip). [surfaces]: per surface l, t, r, b, corner radius (px, the strip's coordinates),
   * kind (0 bar, 1 sheet); [width]/[bottom] the screen's right and bottom edge in the strip; [blurDp] the CSS blur
   * (sigma), [brightness] the CSS brightness() of the backdrop
   */
  fun effect(surfaces: FloatArray, count: Int, width: Float, bottom: Float, dp: Float, light: Boolean, readable: Float, blurDp: Float, brightness: Float, dim: Float = 0f): RenderEffect {
    val n = minOf(count, 4)
    for (i in 0 until 4) {
      val o = i * 6
      if (i < n) shader.setFloatUniform("iR$i", surfaces[o], surfaces[o + 1], surfaces[o + 2], surfaces[o + 3])
      else shader.setFloatUniform("iR$i", 0f, 0f, 0f, 0f)
    }
    fun at(i: Int, k: Int, none: Float) = if (i < n) surfaces[i * 6 + k] else none
    shader.setFloatUniform("iRad", at(0, 4, 0f), at(1, 4, 0f), at(2, 4, 0f), at(3, 4, 0f))
    shader.setFloatUniform("iKind", at(0, 5, -1f), at(1, 5, -1f), at(2, 5, -1f), at(3, 5, -1f))
    shader.setFloatUniform("iRes", width, bottom)
    shader.setFloatUniform("iDp", dp)
    shader.setFloatUniform("iLight", if (light) 1f else 0f)
    shader.setFloatUniform("iReadable", readable)
    shader.setFloatUniform("iDim", dim)
    val sigma = blurDp * dp
    if (sigma != frostSigma || brightness != frostScale || frost == null) {
      frostSigma = sigma
      frostScale = brightness
      frost = frostEffect(sigma, brightness)
    }
    // drawn over the sharp page (the shader leaves every pixel off the surfaces transparent)
    return RenderEffect.createChainEffect(RenderEffect.createRuntimeShaderEffect(shader, "content"), frost!!)
  }

  companion object {
    fun create(): LiquidEffect? = try {
      LiquidEffect(RuntimeShader(SRC))
    } catch (e: Exception) {
      Log.w("SeanimeLiquidGlass", "shader rejected", e)
      null
    }

    /** Whether this device compiles the shader (asked once, by the module's constant) */
    val supported: Boolean by lazy { create() != null }

    // template lg.css .lg-on: blur(var(--lbl)) saturate(150%, iOS 27: less than the template's 175%) brightness(var(--lbr)); Android's blur radius r gives sigma 0.57735 r + 0.5
    private fun frostEffect(sigma: Float, scale: Float): RenderEffect {
      val r = ((sigma - 0.5f) / 0.57735f).coerceAtLeast(1f)
      val blur = RenderEffect.createBlurEffect(r, r, Shader.TileMode.CLAMP)
      return RenderEffect.createChainEffect(RenderEffect.createColorFilterEffect(colorControls(saturation = 1.5f, scale = scale)), blur)
    }

    // Kyant0/AndroidLiquidGlass backdrop/.../effects/ColorFilter.kt colorControlsColorFilter (e09a0cb, Apache-2.0); added:
    // [scale] for CSS brightness(), which multiplies
    private fun colorControls(brightness: Float = 0f, contrast: Float = 1f, saturation: Float = 1f, scale: Float = 1f): ColorMatrixColorFilter {
      val invSat = 1f - saturation
      val r = 0.213f * invSat
      val g = 0.715f * invSat
      val b = 0.072f * invSat

      val c = contrast
      val t = (0.5f - c * 0.5f + brightness) * 255f
      val s = saturation

      val cr = c * r
      val cg = c * g
      val cb = c * b
      val cs = c * s

      val m = ColorMatrix(
        floatArrayOf(
          cr + cs, cg, cb, 0f, t,
          cr, cg + cs, cb, 0f, t,
          cr, cg, cb + cs, 0f, t,
          0f, 0f, 0f, 1f, 0f
        )
      )
      m.postConcat(ColorMatrix().apply { setScale(scale, scale, scale, 1f) })
      return ColorMatrixColorFilter(m)
    }

    private const val SRC = """
uniform shader content;
uniform float4 iR0;
uniform float4 iR1;
uniform float4 iR2;
uniform float4 iR3;
uniform float4 iRad;
uniform float4 iKind;
uniform float2 iRes;
uniform float iDp;
uniform float iLight;
uniform float iReadable;
// the page under the open sheet dims by this much (Kritik 8), drawn under the glass so the sheet itself stays clear
uniform float iDim;

// ---- Kyant0/AndroidLiquidGlass backdrop/.../internal/Shaders.kt RoundedRectSDF (e09a0cb, Apache-2.0), verbatim ----
float radiusAt(float2 centeredCoord, float4 radii) {
    if (centeredCoord.x >= 0.0) {
        if (centeredCoord.y <= 0.0) return radii.y;
        else return radii.z;
    } else {
        if (centeredCoord.y <= 0.0) return radii.x;
        else return radii.w;
    }
}

float sdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    float outside = length(max(cornerCoord, 0.0)) - radius;
    float inside = min(max(cornerCoord.x, cornerCoord.y), 0.0);
    return outside + inside;
}

float2 gradSdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    if (cornerCoord.x >= 0.0 || cornerCoord.y >= 0.0) {
        return sign(coord) * normalize(max(cornerCoord, 0.0));
    } else {
        float gradX = step(cornerCoord.y, cornerCoord.x);
        return sign(coord) * float2(gradX, 1.0 - gradX);
    }
}

// ---- Kyant Shaders.kt RoundedRectRefractionWithDispersionShaderString (e09a0cb, Apache-2.0): main() as a function,
// uniforms as parameters; body verbatim ----
float circleMap(float x) {
    return 1.0 - sqrt(1.0 - x * x);
}

half4 lens(float2 coord, float2 centeredCoord, float2 halfSize, float radius, float refractionHeight, float refractionAmount, float depthEffect, float chromaticAberration) {
    float sd = sdRoundedRect(centeredCoord, halfSize, radius);
    if (-sd >= refractionHeight) {
        return content.eval(coord);
    }
    sd = min(sd, 0.0);

    float d = circleMap(1.0 - -sd / refractionHeight) * refractionAmount;
    float gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y));
    float2 grad = normalize(gradSdRoundedRect(centeredCoord, halfSize, gradRadius) + depthEffect * normalize(centeredCoord));

    float2 refractedCoord = coord + d * grad;
    float dispersionIntensity = chromaticAberration * ((centeredCoord.x * centeredCoord.y) / (halfSize.x * halfSize.y));
    float2 dispersedCoord = d * grad * dispersionIntensity;

    half4 color = half4(0.0);

    half4 red = content.eval(refractedCoord + dispersedCoord);
    color.r += red.r / 3.5;
    color.a += red.a / 7.0;

    half4 orange = content.eval(refractedCoord + dispersedCoord * (2.0 / 3.0));
    color.r += orange.r / 3.5;
    color.g += orange.g / 7.0;
    color.a += orange.a / 7.0;

    half4 yellow = content.eval(refractedCoord + dispersedCoord * (1.0 / 3.0));
    color.r += yellow.r / 3.5;
    color.g += yellow.g / 3.5;
    color.a += yellow.a / 7.0;

    half4 green = content.eval(refractedCoord);
    color.g += green.g / 3.5;
    color.a += green.a / 7.0;

    half4 cyan = content.eval(refractedCoord - dispersedCoord * (1.0 / 3.0));
    color.g += cyan.g / 3.5;
    color.b += cyan.b / 3.0;
    color.a += cyan.a / 7.0;

    half4 blue = content.eval(refractedCoord - dispersedCoord * (2.0 / 3.0));
    color.b += blue.b / 3.0;
    color.a += blue.a / 7.0;

    half4 purple = content.eval(refractedCoord - dispersedCoord);
    color.r += purple.r / 7.0;
    color.b += purple.b / 3.0;
    color.a += purple.a / 7.0;

    return color;
}

// ---- Kyant Shaders.kt DefaultHighlightShaderString (e09a0cb, Apache-2.0): main() as a function returning the intensity ----
float highlight(float2 centeredCoord, float2 halfSize, float radius, float angle, float falloff) {
    float gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y));
    float2 grad = gradSdRoundedRect(centeredCoord, halfSize, gradRadius);
    float2 normal = float2(cos(angle), sin(angle));
    float d = dot(grad, normal);
    return pow(abs(d), falloff);
}

// ---- Inigo Quilez, "Gradient Noise 2D" (MIT), stands in for the template's feTurbulence fractalNoise ----
float2 ghash(float2 p) {
    p = float2(dot(p, float2(127.1, 311.7)), dot(p, float2(269.5, 183.3)));
    return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float gnoise(float2 p) {
    float2 i = floor(p);
    float2 f = fract(p);
    float2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(dot(ghash(i), f), dot(ghash(i + float2(1.0, 0.0)), f - float2(1.0, 0.0)), u.x),
               mix(dot(ghash(i + float2(0.0, 1.0)), f - float2(0.0, 1.0)), dot(ghash(i + float2(1.0, 1.0)), f - float2(1.0, 1.0)), u.x), u.y);
}

// feTurbulence type=fractalNoise: sum of octaves at halving amplitude, mapped to 0..1
float fractal3(float2 p) {
    return (gnoise(p) + 0.5 * gnoise(p * 2.0) + 0.25 * gnoise(p * 4.0)) * 0.5 + 0.5;
}

float fractal2(float2 p) {
    return (gnoise(p) + 0.5 * gnoise(p * 2.0)) * 0.5 + 0.5;
}

bool within(float2 c, float4 r) {
    return c.x >= r.x && c.x <= r.z && c.y >= r.y && c.y <= r.w;
}

// iOS 27 Liquid Glass outside a surface: a 1 dp dark outer edge and a soft drop shadow (bar 6 dp down, 18 dp soft; sheet
// 12 dp down, 32 dp soft), black .28 / .38 dark and .14 / .18 light; 0 inside the surface
float outside(float2 c, float4 R, float rad, float kind) {
    if (kind < 0.0) return 0.0;
    float2 halfSize = (R.zw - R.xy) * 0.5;
    float2 cc = c - R.xy - halfSize;
    float sd = sdRoundedRect(cc, halfSize, rad);
    if (sd <= 0.0) return 0.0;
    float sheet = step(0.5, kind);
    float edge = clamp(1.5 - sd / iDp, 0.0, 1.0) * mix(0.12, 0.0, iLight); // light: no dark ring (Stresstest 10)
    float so = sdRoundedRect(cc - float2(0.0, 8.0 * iDp), halfSize, rad);
    float f = 1.0 - clamp(so / (24.0 * iDp), 0.0, 1.0);
    // a sheet fades as a whole (kind 1 + (1 - opacity), Kritik 15/29), its shadow with it
    return max(edge, mix(0.3, 0.06, iLight) * f * f) * (sheet > 0.5 ? clamp(2.0 - kind, 0.0, 1.0) : 1.0);
}

half4 main(float2 c) {
    float sh = max(max(outside(c, iR0, iRad.x, iKind.x), outside(c, iR1, iRad.y, iKind.y)),
                   max(outside(c, iR2, iRad.z, iKind.z), outside(c, iR3, iRad.w, iKind.w)));
    float4 R = float4(0.0);
    float rad = 0.0;
    float kind = -1.0;
    if (iKind.x >= 0.0 && within(c, iR0)) { R = iR0; rad = iRad.x; kind = iKind.x; }
    else if (iKind.y >= 0.0 && within(c, iR1)) { R = iR1; rad = iRad.y; kind = iKind.y; }
    else if (iKind.z >= 0.0 && within(c, iR2)) { R = iR2; rad = iRad.z; kind = iKind.z; }
    else if (iKind.w >= 0.0 && within(c, iR3)) { R = iR3; rad = iRad.w; kind = iKind.w; }
    float o = 1.0 - (1.0 - sh) * (1.0 - iDim);
    if (kind < 0.0) { return half4(0.0, 0.0, 0.0, o); }

    float2 size = R.zw - R.xy;
    float2 halfSize = size * 0.5;
    float2 centeredCoord = c - R.xy - halfSize;
    float radius = radiusAt(centeredCoord, float4(rad));
    float sd = sdRoundedRect(centeredCoord, halfSize, radius);
    float cover = clamp(0.5 - sd, 0.0, 1.0);
    if (cover <= 0.0) { return half4(0.0, 0.0, 0.0, o); }
    float sheet = step(0.5, kind);
    float fade = sheet > 0.5 ? clamp(2.0 - kind, 0.0, 1.0) : 1.0;
    // inward distance to the edge in dp
    float d = -sd / iDp;

    // Kyant's lens on the frosted page (the library passes the amount negated); iOS 27 bends only a thin edge strip without
    // rainbow fringes (Kritik 2): bar 10 dp high / 12 dp strong, sheet 12 / 14 (light 8 / 9: no grey band at its sides), dispersion .3 instead of 1
    float3 col = float3(lens(c, centeredCoord, halfSize, radius, mix(mix(10.0, 12.0, sheet), 8.0, iLight) * iDp,
        -mix(mix(12.0, 14.0, sheet), 9.0, iLight) * iDp, 0.0, 0.3).rgb);

    // tint (Kritik 2, 16, 27): dark a fixed neutral dark film of at least .45 under the bend, bar .50 / .55 / .60 and sheet
    // .55 / .60 / .66 top to bottom; light a clear white film, bar .62 and sheet .68
    float t = clamp((c.y - R.y) / mix(iRes.y - R.y, size.y, sheet), 0.0, 1.0);
    float4 barTint = (t < 0.45
        ? mix(float4(40.0, 40.0, 44.0, 0.50 * 255.0), float4(28.0, 28.0, 31.0, 0.55 * 255.0), t / 0.45)
        : mix(float4(28.0, 28.0, 31.0, 0.55 * 255.0), float4(18.0, 18.0, 20.0, 0.60 * 255.0), (t - 0.45) / 0.55)) / 255.0;
    float4 sheetTint = (t < 0.5
        ? mix(float4(40.0, 40.0, 44.0, 0.55 * 255.0), float4(28.0, 28.0, 31.0, 0.60 * 255.0), t * 2.0)
        : mix(float4(28.0, 28.0, 31.0, 0.60 * 255.0), float4(18.0, 18.0, 20.0, 0.66 * 255.0), t * 2.0 - 1.0)) / 255.0;
    float4 tint = mix(mix(barTint, sheetTint, sheet), float4(1.0, 1.0, 1.0, mix(0.62, 0.68, sheet)), iLight);
    // dark sheet: the frosted page loses most of its colour, so a bright button under it (the golden hero button) does not
    // glow through as a coloured spot (Kritik 8)
    col = mix(col, float3(dot(col, float3(0.299, 0.587, 0.114))), 0.65 * sheet * (1.0 - iLight));
    col = mix(col, tint.rgb, tint.a);

    // no smoke swaths (Kritik 2: no streaks on the glass)

    // readability (glass-rules LIQUID_READABLE): below the rim the body's luminance stays under (dark) or over (light) the
    // bound; the bound only stops a white or black poster (the labels carry their own shadow, app-navigation)
    col = clamp(col, 0.0, 1.0);
    float3 lin = pow(col, float3(2.2));
    float lum = dot(lin, float3(0.2126, 0.7152, 0.0722));
    float3 held = iLight > 0.5
        ? mix(lin, float3(1.0), clamp((iReadable - lum) / max(1.0 - lum, 0.001), 0.0, 1.0))
        : lin * min(1.0, iReadable / max(lum, 0.0001));
    col = mix(col, pow(held, float3(1.0 / 2.2)), smoothstep(mix(4.0, 0.5, iLight), mix(7.0, 2.5, iLight), d));

    // Kyant's highlight (Highlight.Default, angle 45 deg, falloff 1), only as a trace along the rim
    float hl = highlight(centeredCoord, halfSize, radius, 0.7853982, 1.0);

    // rim, iOS 27 (Kritik 7): 1 dp white, .25 at the top to .15 at the bottom, no painted streaks; the sheen a soft white
    // film of at most .08 over the upper 30 %
    float y = clamp((c.y - R.y) / size.y, 0.0, 1.0);
    float rim = clamp(1.5 - d, 0.0, 1.0);
    col = mix(col, float3(1.0), 0.08 * (1.0 - smoothstep(0.0, 0.3, y)));
    col = mix(col, float3(1.0), rim * (mix(0.25, 0.15, y) + 0.06 * hl));
    // another surface's shadow (the open panel's over the bar)
    col = clamp(col, 0.0, 1.0) * (1.0 - sh);

    float a = cover * fade;
    return half4(half3(col * a), a + (1.0 - a) * o);
}
"""
  }
}
