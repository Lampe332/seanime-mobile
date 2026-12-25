import { atomWithStorage } from "@/lib/storage"

export type NavigationPreloadMode = "disable" | "default" | "faster" | "viewport"

export const __navigationPreloadModeAtom = atomWithStorage<NavigationPreloadMode>("sea-ui-settings-navigation-preload-mode", "default")

export function isNavigationPreloadingEnabled(mode: NavigationPreloadMode, isSimulatedUser = false): boolean {
    return mode !== "disable" && !isSimulatedUser
}
