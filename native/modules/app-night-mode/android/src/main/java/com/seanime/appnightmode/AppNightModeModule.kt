// geschrieben nach: Expo Modules API (Module, ModuleDefinition, Function) und der Android-Doku UiModeManager.setApplicationNightMode (API 31); Muster: modules/app-lock-recents
package com.seanime.appnightmode

import android.app.UiModeManager
import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/*
 * The app's night mode for Android itself (settings → UI → Color, src/lib/theme/appearance.ts). Android 12 and later keep
 * it for the app across restarts and draw the system splash of the next cold start with it, before any app code runs:
 * the splash's values-night colours (app.json expo-splash-screen "dark") for Dark, the light ones for Light, the device's
 * own scheme for System. No permission is needed for the app's own mode. Before Android 12 there is no such switch.
 */
class AppNightModeModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("SeanimeAppNightMode")

        // the phone's run since it was switched on (src/lib/airing/boot-time.ts): its number and its start in epoch ms
        Function("boot") {
            val context = appContext.reactContext ?: return@Function null
            val count = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
            if (count < 0) null else mapOf("count" to count, "startedAt" to (System.currentTimeMillis() - SystemClock.elapsedRealtime()).toDouble())
        }

        Function("setNightMode") { mode: String ->
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@Function
            val context = appContext.reactContext ?: return@Function
            val manager = context.getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager ?: return@Function
            val night = when (mode) {
                "light" -> UiModeManager.MODE_NIGHT_NO
                "system" -> UiModeManager.MODE_NIGHT_AUTO
                else -> UiModeManager.MODE_NIGHT_YES
            }
            manager.setApplicationNightMode(night)
        }
    }
}
