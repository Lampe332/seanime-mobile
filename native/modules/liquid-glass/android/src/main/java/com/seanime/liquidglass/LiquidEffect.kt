// geschrieben nach: Android-Doku RuntimeShader / RenderEffect.createRuntimeShaderEffect (API 33); Optik nach der eigenen
// WebGL-Vorlage lg_tpl.html (Fase, Rand, Glanz, Schwaden), neu in AGSL; Abstand zum abgerundeten Rechteck nach der
// bekannten SDF-Formel (Inigo Quilez, "2D distance functions")
package com.seanime.liquidglass

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.util.Log
import android.view.View
import androidx.annotation.RequiresApi

/**
 * The liquid glass of one view as an AGSL render effect on the view's own layer: the page is drawn once, the shader bends
 * the glass rectangle (a rounded rect in px, so a later pill can use it too) and passes every other pixel through. Kept
 * apart from the view so the class only loads on API 33+.
 */
@RequiresApi(33)
internal class LiquidEffect private constructor(private val shader: RuntimeShader) {
  /** [readable]: the glass body's luminance bound below the rim, a maximum on dark glass and a minimum on light glass */
  fun apply(view: View, l: Float, t: Float, r: Float, b: Float, radius: Float, dp: Float, time: Float, light: Boolean, readable: Float) {
    shader.setFloatUniform("iRes", view.width.toFloat(), view.height.toFloat())
    shader.setFloatUniform("iRect", l, t, r, b)
    shader.setFloatUniform("iRadius", radius)
    shader.setFloatUniform("iDp", dp)
    shader.setFloatUniform("iTime", time)
    shader.setFloatUniform("iLight", if (light) 1f else 0f)
    shader.setFloatUniform("iReadable", readable)
    view.setRenderEffect(RenderEffect.createRuntimeShaderEffect(shader, "content"))
  }

  companion object {
    fun create(): LiquidEffect? = try {
      LiquidEffect(RuntimeShader(SRC))
    } catch (e: Exception) {
      Log.w("SeanimeLiquidGlass", "shader rejected", e)
      null
    }

    fun clear(view: View) = view.setRenderEffect(null)

    /** Whether this device compiles the shader (asked once, by the module's constant) */
    val supported: Boolean by lazy { create() != null }

    private const val SRC = """
uniform shader content;
uniform float2 iRes;
uniform float4 iRect;
uniform float iRadius;
uniform float iDp;
uniform float iTime;
uniform float iLight;
uniform float iReadable;

half4 smp(float2 p) {
  return content.eval(clamp(p, float2(0.5), iRes - float2(0.5)));
}

half4 main(float2 c) {
  if (c.y < iRect.y || c.y > iRect.w || c.x < iRect.x || c.x > iRect.z) { return content.eval(c); }

  // inward distance to the rounded rect's edge (dp) and the edge's outward normal
  float2 p = c - (iRect.xy + iRect.zw) * 0.5;
  float2 q = abs(p) - (iRect.zw - iRect.xy) * 0.5 + iRadius;
  float2 qq = max(q, 0.0);
  float d = (iRadius - length(qq) - min(max(q.x, q.y), 0.0)) / iDp;
  float2 sg = float2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
  float2 n = qq.x + qq.y > 0.0 ? normalize(qq) * sg : (q.x > q.y ? float2(sg.x, 0.0) : float2(0.0, sg.y));
  float e = clamp(1.0 - d / 14.0, 0.0, 1.0);
  float lens = e * e;

  // large slow swaths: one domain warp, about one and a half waves across a phone, no fine detail
  float2 uv = c / iDp / 110.0;
  float2 w = 0.55 * float2(sin(uv.y * 2.3 + uv.x * 0.9 + iTime * 0.35), cos(uv.x * 1.7 - iTime * 0.28));
  float f = 0.5 + 0.5 * sin((uv.x + w.x) * 2.6 + (uv.y + w.y) * 1.4 - iTime * 0.2);

  // the bevel mirrors what lies inside the edge, the body drifts with the swaths; four taps frost it
  float2 o = (-n * lens * 20.0 + w * 6.0 * (1.0 - lens)) * iDp;
  float r = 4.0 * iDp;
  half4 s = (smp(c + o + float2(r, 0.5 * r)) + smp(c + o + float2(-r, 0.5 * r))
    + smp(c + o + float2(0.5 * r, -r)) + smp(c + o + float2(-0.5 * r, -r))) * 0.25;
  float3 col = float3(s.rgb);
  if (lens > 0.0) {
    col.r = mix(col.r, float(smp(c + o * 1.14).r), 0.8);
    col.b = mix(col.b, float(smp(c + o * 0.86).b), 0.8);
  }

  float3 tint = mix(float3(0.035, 0.040, 0.055), float3(0.95, 0.96, 0.98), iLight);
  col = mix(col, tint, mix(0.58, 0.55, iLight));
  col += mix(float3(0.55, 0.68, 0.95), float3(1.0), iLight) * (f - 0.45) * mix(0.18, 0.12, iLight) * (1.0 - 0.5 * lens);
  col += float3(0.60, 0.70, 0.90) * 0.10 * lens;
  float gx = (c.x / iRes.x - 0.7 - 0.04 * sin(iTime * 0.25)) / 0.2;
  col += float3(0.85, 0.92, 1.0) * exp(-gx * gx) * 0.22 * lens;

  // readability: below the rim the body's luminance stays under (dark) or over (light) the bound, so every label keeps 4.5:1
  col = clamp(col, 0.0, 1.0);
  float3 lin = pow(col, float3(2.2));
  float lum = dot(lin, float3(0.2126, 0.7152, 0.0722));
  float3 held = iLight > 0.5
    ? mix(lin, float3(1.0), clamp((iReadable - lum) / max(1.0 - lum, 0.001), 0.0, 1.0))
    : lin * min(1.0, iReadable / max(lum, 0.0001));
  col = mix(col, pow(held, float3(1.0 / 2.2)), smoothstep(4.0, 7.0, d));

  float rim = smoothstep(1.5, 0.0, d);
  col = mix(col, float3(0.80, 0.84, 0.90), rim * 0.75);
  float gd = (d - 3.0) / 1.1;
  col += float3(0.85, 0.92, 1.0) * exp(-gx * gx) * 0.55 * exp(-gd * gd);

  return half4(half3(clamp(col, 0.0, 1.0)), 1.0);
}
"""
  }
}
