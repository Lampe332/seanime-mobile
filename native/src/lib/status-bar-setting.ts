import { atomWithStorage } from "@/lib/storage"

/**
 * Show the status bar (clock, battery) outside the player (settings → Appearance), only on this device. Off = the old
 * app's full screen. The fullscreen player always hides it (app/_layout.tsx).
 */
export const showStatusBarAtom = atomWithStorage<boolean>("sea-ui-settings-show-status-bar", false)

/**
 * Show Android's navigation bar (gesture line or the three buttons) outside the player (settings → Appearance), only on
 * this device. Off = the old app's full screen. The fullscreen player always hides it; the pages and the bottom bar make
 * room for it through the safe-area inset (app-navigation.tsx NavBar, usePageBottomPad callers).
 */
export const showNavigationBarAtom = atomWithStorage<boolean>("sea-ui-settings-show-navigation-bar", false)
