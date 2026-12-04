// geschrieben nach: Android-Doku RuntimeShader / RenderEffect.createRuntimeShaderEffect (API 33); Optik nach der eigenen
// WebGL-Vorlage lg_tpl.html (Fase, Rand, Glanz, Schwaden), neu in AGSL
package com.seanime.liquidglass

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.util.Log
import android.view.View
import androidx.annotation.RequiresApi

/**
 * The liquid glass of one view as an AGSL render effect on the view's own layer: the page is drawn once, the shader bends
 * the strip under the bar and passes every other pixel through. Kept apart from the view so the class only loads on API 33+.
 */
@RequiresApi(33)
internal class LiquidEffect private constructor(private val shader: RuntimeShader) {
  fun apply(view: View, top: Float, dp: Float, time: Float, light: Boolean) {
    shader.setFloatUniform("iRes", view.width.toFloat(), view.height.toFloat())
    shader.setFloatUniform("iTop", top)
    shader.setFloatUniform("iDp", dp)
    shader.setFloatUniform("iTime", time)
    shader.setFloatUniform("iLight", if (light) 1f else 0f)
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
uniform float iTop;
uniform float iDp;
uniform float iTime;
uniform float iLight;

half4 smp(float2 p) {
  return content.eval(clamp(p, float2(0.5), iRes - float2(0.5)));
}

// large slow swaths: two domain warps of sines, no fine detail
float swath(float2 p, float t) {
  float2 q = p;
  q += 0.60 * float2(sin(q.y * 1.3 + t * 0.21), cos(q.x * 1.1 - t * 0.17));
  q += 0.35 * float2(sin(q.y * 2.1 - t * 0.13 + 1.7), cos(q.x * 1.9 + t * 0.19 + 0.6));
  return 0.5 + 0.25 * (sin(q.x * 1.6 + t * 0.11) + sin(q.y * 1.9 - t * 0.09 + q.x * 0.7));
}

half4 main(float2 c) {
  if (c.y < iTop) { return content.eval(c); }
  float d = (c.y - iTop) / iDp;
  float h = max((iRes.y - iTop) / iDp, 1.0);
  float e = clamp(1.0 - d / 14.0, 0.0, 1.0);
  float lens = e * e;

  float2 uv = float2(c.x / iDp, d) / h * 1.1;
  float f = swath(uv, iTime);
  float2 g = float2(swath(uv + float2(0.06, 0.0), iTime) - f, swath(uv + float2(0.0, 0.06), iTime) - f) / 0.06;

  // the bevel mirrors what lies below the edge, the body drifts with the swaths
  float2 o = (float2(0.0, lens * 20.0) + g * 7.0 * (1.0 - lens)) * iDp;
  float r = 3.0 * iDp;
  half4 s = smp(c + o) * 0.36
    + (smp(c + o + float2(r, r)) + smp(c + o + float2(-r, r)) + smp(c + o + float2(r, -r)) + smp(c + o + float2(-r, -r))) * 0.16;
  float3 col = float3(s.rgb);
  col.r = mix(col.r, float(smp(c + o * 1.14).r), 0.8);
  col.b = mix(col.b, float(smp(c + o * 0.86).b), 0.8);

  float3 tint = mix(float3(0.035, 0.040, 0.055), float3(0.95, 0.96, 0.98), iLight);
  col = mix(col, tint, mix(0.56, 0.50, iLight));
  col *= mix(1.0, 0.88, clamp(d / h, 0.0, 1.0));
  col += float3(0.70, 0.82, 1.0) * smoothstep(0.35, 0.78, f) * 0.085 * (1.0 - 0.6 * iLight);

  float rim = smoothstep(1.5, 0.0, d);
  col += float3(0.60, 0.70, 0.90) * 0.10 * e * (1.0 - rim);
  col = mix(col, float3(0.80, 0.84, 0.90), rim * 0.75);

  float gx = (c.x / iRes.x - 0.7 - 0.04 * sin(iTime * 0.25)) / 0.2;
  float gd = (d - 3.0) / 1.1;
  col += float3(0.85, 0.92, 1.0) * exp(-gx * gx) * (0.30 * lens + 0.55 * exp(-gd * gd));

  return half4(half3(clamp(col, 0.0, 1.0)), 1.0);
}
"""
  }
}
