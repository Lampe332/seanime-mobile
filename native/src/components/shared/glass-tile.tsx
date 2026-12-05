import { TILE_PAD, TILE_RADIUS } from "@/components/shared/glass-tile-metrics"
import { cn } from "@/components/ui/core/styling"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import React from "react"
import { View } from "react-native"

/**
 * New parts: a card on its own glass tile, as on Lists, Home and Discover New: the quiet carrier with glass on, the raised
 * surface without; the corner concentric to the 12dp cover inside, no clipping frame (the pictures round themselves).
 */
export function GlassTile({ width, children }: { width?: number, children: React.ReactNode }) {
    const glass = useGlassParts()
    return <View className={cn(!glass && "bg-sm-surface-raised")}
        style={[{ width, padding: TILE_PAD, paddingBottom: TILE_PAD + 4, borderRadius: TILE_RADIUS }, glass?.carrier]}>
        {children}
    </View>
}
