import { useGlass } from "@/components/ui/glass/glass-surface"
import { usePalette } from "@/lib/theme/appearance"
import { glowStops } from "@/lib/theme/glass-rules"
import React from "react"
import { StyleSheet, View } from "react-native"

/*
 * 4.6.0 package 5, Kritik 10/13: the one light of a screen behind its content while glass is on: a single calm fade from the top
 * in one colour (the cover's, else the accent's; near grey in light mode), clear before the middle of the screen. No blurred
 * picture and no separate colour clouds, so it has no edge and no islands. Off it draws nothing, so the screen stays as before.
 */
export function ScreenGlow({ color }: { color?: string | null }) {
    const { on } = useGlass()
    const palette = usePalette()
    if (!on) return null
    const { image } = glowStops(palette.js.smAccent, color, palette.mode === "light")
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { experimental_backgroundImage: image }]} />
}
