import { Text } from "@/components/ui/text/text"
import { View } from "react-native"
import Animated from "react-native-reanimated"
import { HUD_PLACE } from "./logic/player-chrome"
import { POP_IN, POP_OUT } from "./player-bar-parts"
import type { Ripple, Hud } from "./logic/use-player-gestures"

/** What a touch did, over the picture: the seek of a double tap, the 2x of a long press, a short message */
export function PlayerNotes({ ripple, hud, message, inBox, messageTop, pop, unpop }: {
    ripple: Ripple | null
    hud: Hud | null
    message: string | null
    inBox: boolean
    messageTop: number
    pop: typeof POP_IN | undefined
    unpop: typeof POP_OUT | undefined
}) {
    return (
        <>
        {!!ripple && (
            <View pointerEvents="none" className="absolute top-0 bottom-0 justify-center" style={ripple.side === "left" ? { left: inBox ? "4%" : "12%" } : { right: inBox ? "4%" : "12%" }}>
                <Animated.View key={ripple.key} entering={pop} exiting={unpop} className="rounded-full bg-black/55 px-4 py-2.5">
                    <Text className="text-[15px] font-semibold text-white">{ripple.text} s</Text>
                </Animated.View>
            </View>
        )}

        {!!hud && (
            <View pointerEvents="none" className="absolute"
                style={HUD_PLACE}>
                <Animated.View entering={pop} exiting={unpop} className="rounded-full bg-black/65 px-4 py-2.5">
                    <Text className="text-[15px] font-semibold text-white">{hud.text}</Text>
                </Animated.View>
            </View>
        )}

        {!!message && (
            <Animated.View entering={pop} exiting={unpop} pointerEvents="none" className="absolute self-center rounded-full bg-black/65 px-4 py-2" style={{ top: messageTop }}>
                <Text className="text-sm font-semibold text-white">{message}</Text>
            </Animated.View>
        )}
        </>
    )
}
