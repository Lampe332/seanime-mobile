import type { Size } from "@/lib/device/tablet-ui"

/**
 * The device's screen in dp, for defaults that depend on phone or tablet (player-menu-logic captionDefaultFontSize).
 * Metro takes device-screen.native.ts on the device; this file is what Node (the logic tests) and the type check
 * see, where no screen exists.
 */
export function deviceScreen(): Size | null {
    return null
}
