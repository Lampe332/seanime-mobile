import { type Glide, GlidePill, GlideStandIn, useGlide } from "@/components/ui/core/glide"
import { cn } from "@/components/ui/core/styling"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { type GlassParts, partClass } from "@/lib/theme/glass-parts"
import { Text } from "@/components/ui/text/text"
import { pressTourTarget, useTourTarget } from "@/main/_features/tour/tour-targets"
import * as TabsPrimitive from "@rn-primitives/tabs"
import React from "react"
import { type LayoutChangeEvent, ScrollView, View } from "react-native"

/*
 * Tabs in the two looks of the phone kit (phone-screen.css):
 *   segment  `.ps-segment`: two or three equal options on a sunken track (Anime / Schedule / Manga); the chosen one on the
 *            control surface in full text colour
 *   pills    `.ps-tabs`: pills with counts in a row that scrolls sideways on its own; the chosen one in the accent
 */
export type TabItem = { value: string, label: string, count?: number, /** a setup-tour target name (tour-targets.ts) */ tourTarget?: string }

export type TabsProps = {
    value: string
    onValueChange: (value: string) => void
    items: TabItem[]
    variant?: "segment" | "pills"
    className?: string
    children?: React.ReactNode
    /** a switch built anew for its own choice takes over its old bubble under this name, so it still glides (glide.tsx) */
    glideMemory?: string
    /** R7b (N1): a narrow row (the anime page's pinned switch in New): each segment as wide as its label plus an even share
     *  of the rest, one 13 px size and weight for the whole row, so no label is set smaller than its neighbour */
    fit?: boolean
    /** H2-6: a label too long for its segment takes a second line instead of being cut */
    wrap?: boolean
}

/** The chosen option's bubble; with glass the accent capsule (package 4c) */
const bubble = (variant: "segment" | "pills", on: boolean) => partClass(on, variant === "segment" ? "segmentBubble" : "pillBubble")

function TabTrigger({ item, selected, variant, onLayout, glide, glass, fit, wrap }: {
    item: TabItem, selected: boolean, variant: "segment" | "pills", onLayout: (event: LayoutChangeEvent) => void, glide: Glide, glass: GlassParts | null, fit?: boolean, wrap?: boolean
}) {
    const tone = glass ? { color: selected ? glass.capsuleLabel : glass.labelMuted } : undefined
    const tourRef = useTourTarget(item.tourTarget ?? null)
    return (
        <TabsPrimitive.Trigger
            ref={tourRef}
            value={item.value}
            onPress={item.tourTarget ? () => pressTourTarget(item.tourTarget!) : undefined}
            onLayout={onLayout}
            accessibilityState={{ selected }}
            // the chosen option's background is the gliding bubble (GlidePill in Tabs)
            className={variant === "segment"
                ? cn("min-h-12 min-w-0 flex-row items-center justify-center gap-1.5 rounded-[8px] px-1.5 py-1", fit ? "flex-auto" : "flex-1")
                : cn("min-h-12 flex-row items-center gap-1.5 rounded-full px-4",
                    !selected && partClass(!!glass, "pillIdle"))}
            style={glass && variant === "pills" && !selected ? glass.small : undefined}
        >
            <GlideStandIn glide={glide} optionKey={item.value} className={bubble(variant, !!glass)} style={glass?.capsule} />
            {/* N1: every label of a row in one size; a label too long for its room is cut, never set smaller */}
            <Text
                numberOfLines={wrap ? 2 : 1}
                style={tone}
                className={variant === "segment"
                    ? cn(fit ? "text-[13px] font-semibold" : "text-[15px]", wrap && "shrink text-center", selected ? cn(!fit && "font-semibold", "text-sm-text") : cn(!fit && "font-medium", "text-sm-text-muted"))
                    : cn("text-sm", selected ? "font-semibold text-sm-accent" : "font-medium text-sm-text-muted")}
            >
                {item.label}
            </Text>
            {item.count !== undefined && (
                <Text style={[{ fontVariant: ["tabular-nums"] }, tone]} className={variant === "segment"
                    ? "text-sm font-medium text-sm-text-subtle"
                    : cn("text-sm", selected ? "font-semibold text-sm-accent" : "text-sm-text-subtle")}>{item.count}</Text>
            )}
        </TabsPrimitive.Trigger>
    )
}

export function Tabs({ value, onValueChange, items, variant = "segment", className, children, glideMemory, fit, wrap }: TabsProps) {
    const glide = useGlide(items.some(item => item.value === value) ? value : null, glideMemory)
    const glass = useGlassParts()
    const triggers = items.map(item => <TabTrigger key={item.value} item={item} selected={item.value === value} variant={variant}
        onLayout={glide.onOptionLayout(item.value)} glide={glide} glass={glass} fit={fit} wrap={wrap} />)

    return (
        <TabsPrimitive.Root value={value} onValueChange={next => {
            // a switch rebuilt by this choice takes over the bubble from here (glide.tsx, leave)
            glide.leave()
            onValueChange(next)
        }} className={className}>
            {variant === "segment" ? (
                <TabsPrimitive.List className={partClass(!!glass, "segmentTrack")} style={glass?.track}>
                    <GlidePill glide={glide} className={bubble("segment", !!glass)} style={glass?.capsule} />
                    {triggers}
                </TabsPrimitive.List>
            ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-4" contentContainerClassName="gap-2 px-4">
                    <TabsPrimitive.List className="flex-row gap-2">
                        <GlidePill glide={glide} className={bubble("pills", !!glass)} style={glass?.capsule} />
                        {triggers}
                    </TabsPrimitive.List>
                </ScrollView>
            )}
            {children}
        </TabsPrimitive.Root>
    )
}

/** The panel of one tab; only the chosen tab's panel is mounted. */
export function TabPanel({ value, children, className }: { value: string, children: React.ReactNode, className?: string }) {
    return (
        <TabsPrimitive.Content value={value} className={className}>
            <View>{children}</View>
        </TabsPrimitive.Content>
    )
}
