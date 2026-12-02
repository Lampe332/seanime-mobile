import { setVisibilityAsync } from "expo-navigation-bar"
import { type TurboModule, TurboModuleRegistry } from "react-native"

type StatusBarManager = TurboModule & { setHidden: (hidden: boolean) => void }

export type SystemBarsHidden = { statusBar: boolean, navigationBar: boolean }

/**
 * Which system bars are hidden: each one unless its switch is on (settings → Appearance); the fullscreen player hides
 * both whatever the switches say.
 */
export function systemBarsHidden(showStatusBar: boolean, showNavigationBar: boolean, playerFullscreen: boolean): SystemBarsHidden {
    return { statusBar: !showStatusBar || playerFullscreen, navigationBar: !showNavigationBar || playerFullscreen }
}

/**
 * Hides the status and navigation bar again (old app: MainActivity.hideSystemBars on resume, window focus and fullscreen
 * changes). The status bar goes straight to RN's native StatusBarManager: `StatusBar.setHidden(true)` (RN and
 * expo-status-bar) only calls it when its own record says the bar is shown, and that record stays "hidden" from the
 * start, so a bar Android had brought back (a swipe from the edge that ended on another window, a system dialog) was never
 * hidden again and stayed over the page (S22: clock and battery over the anime page).
 * A status bar that should show is left to <StatusBar>; the navigation bar is set either way, so a shown one comes back
 * after another app or the player hid it, past expo-navigation-bar's own record of the same kind.
 */
export function applySystemBars(
    hidden: SystemBarsHidden,
    manager = TurboModuleRegistry.get<StatusBarManager>("StatusBarManager"),
    setNavigation = setVisibilityAsync,
) {
    if (hidden.statusBar) manager?.setHidden(true)
    setNavigation(hidden.navigationBar ? "hidden" : "visible").catch(() => {})
}
