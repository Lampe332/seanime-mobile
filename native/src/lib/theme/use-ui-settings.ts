import {
    deviceGlassLevel, effectiveGlassLevel, effectivePart, type GlassLevel, glassLevelAtom, type MotionMode, motionSettingAtom, type PartVariant,
    resolveMotionMode, type UiPart, uiPartsAtom,
} from "@/lib/theme/ui-settings"
import { useAtomValue } from "jotai"
import { Platform } from "react-native"
import { useReducedMotion } from "react-native-reanimated"

/** "classic" | "new" for one part: the one read of a part's switch point (4.6.0 plan, one switch point per part) */
export function usePart(part: UiPart): PartVariant {
    return effectivePart(part, useAtomValue(uiPartsAtom))
}

/** The best glass level of this device: A below Android 12, B from 12, C from 13 */
export function thisDeviceGlassLevel(): Exclude<GlassLevel, "off"> {
    return deviceGlassLevel(Platform.OS, Platform.Version)
}

/**
 * The one source of how the app moves. Package 1 builds it; the six places that read the system's reduce motion on
 * their own move over to it with the Liquid animations (later package).
 */
export function useMotionMode(): MotionMode {
    const setting = useAtomValue(motionSettingAtom)
    const glass = useAtomValue(glassLevelAtom)
    return resolveMotionMode(setting, effectiveGlassLevel(glass, thisDeviceGlassLevel()), useReducedMotion())
}
