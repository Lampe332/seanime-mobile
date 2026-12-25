import { cn } from "@/components/ui/core/styling"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { partClass } from "@/lib/theme/glass-parts"
import { Text } from "@/components/ui/text/text"
import { useThemeColors } from "@/lib/theme/appearance"
import Check from "lucide-react-native/icons/check"
import React from "react"
import { Pressable, ScrollView, type ScrollViewInstance, View } from "react-native"

/** One row of pills that scrolls sideways; the chosen chip scrolls into sight when it changes. */
export function ChipRow({ label, chips, selected, onSelect, multiple, fill, links, bleed = true, wrap }: {
    label: string
    /** `count` shows quietly after the label (My lists' status pills); `icon`/`trailing` sit around
     *  the label, `hint` is its spoken label, `inert` a fact chip that does nothing (with `links`) */
    chips: { value: string, label: string, count?: number, icon?: React.ReactNode, trailing?: React.ReactNode, hint?: string, inert?: boolean }[]
    selected: string[]
    onSelect: (value: string) => void
    /** several chosen (toggles with a check mark) instead of one (a radio group) */
    multiple?: boolean
    /** part "lists" New: the chosen chip is the chosen segment's neutral plate (one "chosen" look in New,
     *  the accent only on its check); with glass on the neutral glass capsule already does it */
    fill?: boolean
    /** The chips are links and facts (the New anime head), not a choice: buttons without a chosen state */
    links?: boolean
    /** the row runs 16dp past its column to the edge (the page's padding); off where the column itself clips (the wide
     *  tablet's left column), so the soft edge sits inside it */
    bleed?: boolean
    /** The chips wrap into lines instead of scrolling (the wide tablet's column, where a scrolling row cut a chip) */
    wrap?: boolean
}) {
    const colors = useThemeColors()
    const scroll = React.useRef<ScrollViewInstance>(null)
    // glass: idle chips tinted small parts, the chosen one the accent capsule
    const glass = useGlassParts()
    const places = React.useRef(new Map<string, { x: number, width: number }>())
    const [rowWidth, setRowWidth] = React.useState(0)
    const [contentWidth, setContentWidth] = React.useState(0)
    const offset = React.useRef(0)
    // a 24dp fade at an edge where more chips wait, so no chip ends in a hard cut (set only when it changes)
    const [edges, setEdges] = React.useState({ start: false, end: false })
    const updateEdges = React.useCallback((x: number, row: number, content: number) => {
        const next = { start: x > 2, end: content - row - x > 2 }
        setEdges(prev => prev.start === next.start && prev.end === next.end ? prev : next)
    }, [])
    React.useEffect(() => updateEdges(offset.current, rowWidth, contentWidth), [rowWidth, contentWidth, updateEdges])
    const first = selected[0]
    // The chosen chip rolls into the middle of the row, also when a type switch or a link changes it.
    const roll = () => {
        const place = first ? places.current.get(first) : undefined
        if (!place || !rowWidth || !contentWidth) return
        // the first chip rests at the row's very start; asked again there too, since the offset lags behind a running roll
        const x = first === chips[0]?.value ? 0 : Math.max(0, Math.min(contentWidth - rowWidth, place.x + place.width / 2 - rowWidth / 2))
        if (x === 0 || Math.abs(x - offset.current) > 1) scroll.current?.scrollTo({ x, animated: true })
    }
    React.useEffect(roll, [first, rowWidth, contentWidth])
    // the fade's clear end is the ground itself at alpha 0 (a "#rrggbb00" suffix breaks on rgb()/short hex grounds)
    const ground = colors.background
    const clear = clearOf(ground)
    const items = chips.map(chip => {
        const chosen = !links && selected.includes(chip.value)
        const plate = !!fill && chosen && !glass
        return (
            <Pressable
                key={chip.value}
                onLayout={event => {
                    const { x, width } = event.nativeEvent.layout
                    const before = places.current.get(chip.value)
                    places.current.set(chip.value, { x, width })
                    // its place can come after the row's own widths; the effect then ran without it
                    if (chip.value === first && (before?.x !== x || before.width !== width)) roll()
                }}
                accessibilityRole={links ? (chip.inert ? "text" : "button") : multiple ? "togglebutton" : "radio"}
                accessibilityState={links ? undefined : multiple ? { checked: chosen } : { selected: chosen, checked: chosen }}
                accessibilityLabel={chip.hint ?? (chip.count === undefined ? chip.label : `${chip.label}, ${chip.count}`)}
                disabled={links && chip.inert}
                onPress={() => onSelect(chip.value)}
                className={cn("min-h-12 flex-row items-center gap-1.5 rounded-full px-4",
                    plate ? "border border-sm-segment-line bg-sm-segment shadow-segment active:bg-sm-surface-control" : partClass(!!glass, chosen ? "chipChosen" : "chipIdle"))}
                style={glass ? chosen ? glass.capsule : links ? glass.fact : glass.small : undefined}
            >
                {multiple && chosen && <Check size={16} color={glass ? glass.capsuleLabel : colors.smAccent} strokeWidth={2.5} />}
                {chip.icon}
                <Text className={cn("text-sm", plate ? "font-semibold text-sm-text" : chosen ? "font-semibold text-sm-accent" : "font-medium text-sm-text-muted")}
                    style={glass ? { color: chosen ? glass.capsuleLabel : glass.labelMuted } : undefined}>{chip.label}</Text>
                {chip.count !== undefined && <Text className={cn("text-sm", plate ? "font-semibold text-sm-text" : chosen ? "font-semibold text-sm-accent" : "text-sm-text-subtle")}
                    style={[{ fontVariant: ["tabular-nums"] }, glass ? { color: chosen ? glass.capsuleLabel : glass.labelMuted } : null]}>{chip.count}</Text>}
                {chip.trailing}
            </Pressable>
        )
    })
    if (wrap) return <View accessibilityLabel={label} accessibilityRole={multiple || links ? undefined : "radiogroup"} className="flex-row flex-wrap gap-2">{items}</View>
    return (
        <View>
        <ScrollView
            ref={scroll}
            horizontal
            showsHorizontalScrollIndicator={false}
            onLayout={event => setRowWidth(event.nativeEvent.layout.width)}
            onContentSizeChange={width => setContentWidth(width)}
            onScroll={event => {
                offset.current = event.nativeEvent.contentOffset.x
                updateEdges(offset.current, event.nativeEvent.layoutMeasurement.width, event.nativeEvent.contentSize.width)
            }}
            scrollEventThrottle={64}
            accessibilityLabel={label}
            accessibilityRole={multiple || links ? undefined : "radiogroup"}
            // room above and below for the chosen capsule's glow, which the row would otherwise clip into a box
            className={cn("-my-2 grow-0", bleed && "-mx-4")}
            contentContainerClassName={cn("gap-2 py-2", bleed && "px-4")}
            // the link row lies on the hero image, where a ground-coloured fade would smear; there the chips themselves
            // fade out (Android's own fading edge: a small layer per edge, none per chip), only at an edge where more chips wait
            fadingEdgeLength={links ? { start: edges.start ? 32 : 0, end: edges.end ? 32 : 0 } : undefined}
        >
            {items}
        </ScrollView>
        {!links && edges.start && <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: -16, width: 32, experimental_backgroundImage: `linear-gradient(90deg, ${ground}, ${clear})` }} />}
        {!links && edges.end && <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, right: -16, width: 32, experimental_backgroundImage: `linear-gradient(270deg, ${ground}, ${clear})` }} />}
        </View>
    )
}

/** A colour at alpha 0 ("#rgb", "#rrggbb", "#rrggbbaa", "rgb()" or "rgba()"), for a fade into the ground */
function clearOf(color: string): string {
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color)?.[1]
    if (hex) {
        const full = hex.length === 3 ? hex.split("").map(c => c + c).join("") : hex.slice(0, 6)
        return `#${full}00`
    }
    const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(color)
    return rgb ? `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, 0)` : "transparent"
}
