// geschrieben nach: Expo Modules API (View, Prop, Events); Muster von modules/liquid-glass
package com.seanime.ambientlight

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AmbientLightModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SeanimeAmbientLight")

    View(AmbientLightView::class) {
      Events("onSurface")
      Prop("mode") { view: AmbientLightView, v: String -> view.mode = v }
      Prop("playing") { view: AmbientLightView, v: Boolean -> view.playing = v }
      Prop("picture") { view: AmbientLightView, v: List<Double> -> view.picture = v }
    }
  }
}
