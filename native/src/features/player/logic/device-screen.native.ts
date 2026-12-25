import type { Size } from "@/lib/device/tablet-ui"
import { Dimensions } from "react-native"

/** The device's screen in dp (device-screen.ts says why there are two files) */
export function deviceScreen(): Size | null {
    return Dimensions.get("screen")
}
