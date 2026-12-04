// geschrieben nach: Expo Modules API (View, Prop, Constant); Muster von modules/app-lock-recents
package com.seanime.liquidglass

import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LiquidGlassModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SeanimeLiquidGlass")

    // Android 13+ and the device compiled the shader; else the app shows the tinted glass (glass-rules.ts)
    Constant("supported") { Build.VERSION.SDK_INT >= 33 && LiquidEffect.supported }

    View(LiquidGlassView::class) {
      Prop("barHeight") { view: LiquidGlassView, v: Float -> view.barHeight = v }
      Prop("active") { view: LiquidGlassView, v: Boolean -> view.active = v }
      Prop("flow") { view: LiquidGlassView, v: Boolean -> view.flow = v }
      Prop("light") { view: LiquidGlassView, v: Boolean -> view.light = v }
      Prop("readable") { view: LiquidGlassView, v: Float -> view.readable = v }
      Prop("panel") { view: LiquidGlassView, v: List<Double> -> view.panel = v }
      Prop("pill") { view: LiquidGlassView, v: List<Double> -> if (view.pill != v) view.pill = v }
      Prop("compact") { view: LiquidGlassView, v: Boolean -> view.compact = v }
    }
  }
}
