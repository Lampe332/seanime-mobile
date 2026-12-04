import { useGlass } from "@/components/ui/glass/glass-surface"
import { usePalette } from "@/lib/theme/appearance"
import { glowStops } from "@/lib/theme/glass-rules"
import { Image } from "expo-image"
import React from "react"
import { StyleSheet, View } from "react-native"

/*
 * 4.6.0 package 5: the one light of a screen behind its content while glass is on (template v3 .cgbg): the cover blurred
 * and darkened across the top, its colour and the accent as soft radial glows, fading into the page towards the bottom.
 * Without a cover only the glows of the accent. Off it draws nothing, so the screen stays exactly as before.
 */
export function ScreenGlow({ cover, color }: { cover?: string | null, color?: string | null }) {
    const { on } = useGlass()
    const palette = usePalette()
    if (!on) return null
    const light = palette.mode === "light"
    const g = glowStops(palette.js.smAccent, color, palette.js.background, light)
    return (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
            {!!cover && (
                <Image source={cover} blurRadius={46} contentFit="cover" cachePolicy="memory-disk" accessibilityIgnoresInvertColors
                    style={{ position: "absolute", left: "-25%", top: "-6%", width: "150%", height: "66%", opacity: g.coverOpacity }} />
            )}
            <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: g.image }]} />
        </View>
    )
}
