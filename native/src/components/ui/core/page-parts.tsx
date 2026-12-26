import { PageAttachedContext, PageFocusContext } from "@/components/ui/core/page-focus"
import { nextPartStage, partStaysOn } from "@/components/ui/core/page-parts-stage"
import React from "react"
import { useWindowDimensions, View } from "react-native"
import { Screen, ScreenContainer } from "react-native-screens"

/*
 * A long page put all its native views back on the window in the frame that brought it to the front (PageViews in
 * page-transition.tsx): Discover's 1500 views took 100 to 140 ms on the S22, on every visit. Its parts outside the window
 * now come back after it, one at a time once the page has faded in. Same means as PageViews: a part is a screen of its
 * own, activityState 0 takes its views off the window while React keeps the tree and the layout. Parts are let go only
 * while the page itself is off the window, and all are on while it is in use, so a scroll never waits for one.
 */

/** after the page came to the front: past its fade */
const PARTS_AFTER_MS = 280

type Part = { order: number, hidden: boolean, ref: React.RefObject<React.ComponentRef<typeof View> | null> }
type Stage = { stage: number, keep: ReadonlySet<string> }

const ALL_ON: Stage = { stage: Infinity, keep: new Set() }
const PartsContext = React.createContext<Stage & { register: (id: string, part: Part) => () => void }>({ ...ALL_ON, register: () => () => undefined })

/** Added to the order of the parts inside, e.g. those of a tab that is not shown */
export const PartsBaseContext = React.createContext(0)

/** Around the parts of one page; `offset` holds how far the page is scrolled */
export function PageParts({ offset, children }: { offset: React.RefObject<number>, children: React.ReactNode }) {
    const inFront = React.useContext(PageFocusContext)
    const attached = React.useContext(PageAttachedContext)
    const { height } = useWindowDimensions()
    const [parts] = React.useState(() => new Map<string, Part>())
    const [on, setOn] = React.useState(ALL_ON)
    const register = React.useCallback((id: string, part: Part) => {
        parts.set(id, part)
        return () => { parts.delete(id) }
    }, [parts])

    React.useEffect(() => {
        if (attached) return
        const frame = requestAnimationFrame(() => {
            const keep = new Set<string>()
            for (const [id, part] of parts) {
                const box = part.hidden ? undefined : part.ref.current?.getBoundingClientRect()
                if (box && partStaysOn({ top: box.top, height: box.height }, offset.current, height)) keep.add(id)
            }
            setOn({ stage: 0, keep })
        })
        return () => cancelAnimationFrame(frame)
    }, [attached, parts, offset, height])

    const waiting = on.stage !== Infinity
    React.useEffect(() => {
        if (!inFront || !waiting) return
        let frame = 0
        // every second frame: one part's views fit into it, two frames' work never meet
        const next = () => {
            frame = requestAnimationFrame(() => {
                setOn(prev => ({ ...prev, stage: nextPartStage(prev.stage, [...parts.values()].map(part => part.order)) }))
                frame = requestAnimationFrame(next)
            })
        }
        const timer = setTimeout(next, PARTS_AFTER_MS)
        return () => {
            clearTimeout(timer)
            cancelAnimationFrame(frame)
        }
    }, [inFront, waiting, parts])

    const value = React.useMemo(() => ({ ...on, register }), [on, register])
    return <PartsContext.Provider value={value}>{children}</PartsContext.Provider>
}

// a screen clips its views: the rows run out to the screen's edge (ROW_GUTTER) and a chip row reaches a little above itself
const BLEED = { marginHorizontal: -16, marginVertical: -8 } as const
const BLEED_BACK = { paddingHorizontal: 16, paddingVertical: 8 } as const

/**
 * One part of a page, lower `order` first. `shown` for a part that lies over or under another (a tab's pane): shown it is
 * always on, not shown it always waits for its turn.
 */
export function PagePart({ order, shown, children }: { order: number, shown?: boolean, children: React.ReactNode }) {
    const { stage, keep, register } = React.useContext(PartsContext)
    const at = React.useContext(PartsBaseContext) + order
    const id = React.useId()
    const ref = React.useRef<React.ComponentRef<typeof View>>(null)
    const hidden = shown === false
    React.useEffect(() => register(id, { order: at, hidden, ref }), [register, id, at, hidden])
    return (
        <View ref={ref} collapsable={false} style={BLEED}>
            <ScreenContainer enabled>
                <Screen enabled activityState={shown || at < stage || keep.has(id) ? 2 : 0} freezeOnBlur={false}>
                    {/* a view of its own: the screen would clip each view right inside it to that view's own size */}
                    <View collapsable={false} style={BLEED_BACK}>{children}</View>
                </Screen>
            </ScreenContainer>
        </View>
    )
}
