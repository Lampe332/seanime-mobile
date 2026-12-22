// geschrieben nach: Muster von modules/app-lock-recents/index.ts (lokales Expo-Modul, nur Android)
import { NativeModule, requireOptionalNativeModule } from "expo"

/*
 * Hands settings → UI → Color to Android as the app's own night mode (Kotlin, android/), which Android keeps across
 * restarts and uses for the system splash of the next cold start: Light starts light, Dark dark, System as the device.
 * Android only; elsewhere (and before Android 12) the module or its effect is missing and the splash stays as built.
 * Used by src/lib/theme/appearance.ts.
 */

declare class SeanimeAppNightModeModule extends NativeModule {
    setNightMode(mode: "dark" | "light" | "system"): void
    /** the phone's run since it was switched on: its number and its start in epoch ms; null when Android does not say */
    boot(): { count: number, startedAt: number } | null
}

export default requireOptionalNativeModule<SeanimeAppNightModeModule>("SeanimeAppNightMode")
