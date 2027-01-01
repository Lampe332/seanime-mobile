import { useEntryScroll } from "@/features/entry/episode-list/windowed-rows"
import React from "react"
import { useWindowDimensions, View } from "react-native"

/** The pages' gap between rows (gap-6) */
const GAP = 24

/**
 * The rows of a page under its first screen: only those near the screen are built, one per frame, the next ones as the
 * page scrolls to them (EntryScrollProvider tells when). A row built once stays. The rest keeps its room, so the page is
 * as tall as before; `bones` stand there should a fast scroll get ahead of the rows.
 */
export function NearRows({ active, rowHeight, bones, children }: {
    /** nothing is built before (the page is still coming in) */
    active: boolean
    /** about one row with the gap under it (dp); also how far under the screen the next row is built */
    rowHeight: number
    bones?: React.ReactNode
    children: React.ReactNode
}) {
    const rows = React.Children.toArray(children)
    const total = rows.length
    const signal = useEntryScroll()
    const { height: screen } = useWindowDimensions()
    const [count, setCount] = React.useState(0)
    const rest = React.useRef<React.ComponentRef<typeof View>>(null)
    const check = React.useRef<(() => void) | null>(null)
    React.useEffect(() => {
        if (!active || count >= total) return
        const look = () => {
            const box = rest.current?.getBoundingClientRect()
            // a hidden page measures 0
            if (box?.height && box.top < screen + rowHeight) setCount(prev => Math.max(prev, count + 1))
        }
        check.current = look
        const frame = requestAnimationFrame(look)
        const stop = signal?.subscribe(look)
        return () => {
            check.current = null
            cancelAnimationFrame(frame)
            stop?.()
        }
    }, [active, count, total, signal, screen, rowHeight])

    return <>
        {rows.slice(0, count)}
        {/* a row above it that turns out empty or shorter moves the rest up: look again */}
        {count < total && <View ref={rest} collapsable={false} onLayout={() => check.current?.()} importantForAccessibility="no-hide-descendants"
            style={{ height: (total - count) * rowHeight - GAP, overflow: "hidden" }}>{active && bones}</View>}
    </>
}
