import { atomWithStorage } from "@/lib/storage"

export type NavigationPreloadMode = "disable" | "default" | "faster" | "viewport"

const NAVIGATION_PRELOAD_MODE_KEY = "sea-ui-settings-navigation-preload-mode"
const DEFAULT_NAVIGATION_PRELOAD_MODE: NavigationPreloadMode = "default"

export function getActualNavigationPreloadMode(mode: NavigationPreloadMode, isSimulatedUser = false): NavigationPreloadMode {
    return isSimulatedUser ? "disable" : mode
}

export function isNavigationPreloadingEnabled(mode: NavigationPreloadMode, isSimulatedUser = false) {
    return getActualNavigationPreloadMode(mode, isSimulatedUser) !== "disable"
}

export const __navigationPreloadModeAtom = atomWithStorage<NavigationPreloadMode>(
    NAVIGATION_PRELOAD_MODE_KEY,
    DEFAULT_NAVIGATION_PRELOAD_MODE)
