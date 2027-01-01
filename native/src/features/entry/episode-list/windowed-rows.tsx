import { type ChunkSize, chunkRange, growRange, holdRange, rowEstimate } from "@/features/entry/logic/chunk-window"
import React from "react"
import { useWindowDimensions, View } from "react-native"

/*
 * windowed-rows.tsx: a long list inside the anime page's ScrollView draws only the chunks of rows near the screen; the
 * others are spacers as tall as the chunk was when drawn (or as the average row until then). The page tells the list
 * when it scrolls (EntryScrollProvider); without a page around it every row is drawn, as before.
 */

/** `scrolled` false: the page did not scroll, something above moved what is below */
type ScrollListener = (scrolled: boolean) => void
type ScrollSignal = { subscribe: (listener: ScrollListener) => () => void }

const EntryScrollContext = React.createContext<ScrollSignal | null>(null)

export const EntryScrollProvider = EntryScrollContext.Provider
export const useEntryScroll = () => React.useContext(EntryScrollContext)

/** The page's side: `emit` goes to the ScrollView's onScroll, the signal into EntryScrollProvider; `moved` when content above changed its height */
export function useEntryScrollSignal() {
    return React.useMemo(() => {
        const listeners = new Set<ScrollListener>()
        return {
            subscribe(listener: ScrollListener) {
                listeners.add(listener)
                return () => {
                    listeners.delete(listener)
                }
            },
            emit: () => listeners.forEach(listener => listener(true)),
            moved: () => listeners.forEach(listener => listener(false)),
        }
    }, [])
}

/** Rows per chunk: small enough that drawing one more while scrolling stays within a frame or two */
const CHUNK = 6
/** Screens above/below the visible part whose chunks get drawn */
const DRAW_ABOVE = 2
const DRAW_BELOW = 3
/** ...below until the page is scrolled for the first time: the open builds little more than what it shows */
const DRAW_BELOW_STILL = 0.25
/** Drawn chunks stay until they are this many screens away, so scrolling back does not build them again */
const KEEP = 6

type ChunkProps<T> = {
    chunkKey: string
    rows: T[]
    keyOf: (item: T) => string
    renderItem: (item: T) => React.ReactElement
    onMeasure: (key: string, rows: number, height: number) => void
}

/** One drawn chunk; memo: a new window or a measured height leaves the chunks already drawn alone */
const Chunk = React.memo(function Chunk<T>({ chunkKey, rows, keyOf, renderItem, onMeasure }: ChunkProps<T>) {
    return <View onLayout={event => onMeasure(chunkKey, rows.length, event.nativeEvent.layout.height)}>
        {rows.map(item => <React.Fragment key={keyOf(item)}>{renderItem(item)}</React.Fragment>)}
    </View>
}) as <T>(props: ChunkProps<T>) => React.ReactElement

export function WindowedRows<T>({ items, keyOf, renderItem, estimate }: {
    items: readonly T[]
    keyOf: (item: T) => string
    renderItem: (item: T) => React.ReactElement
    /** dp of one row before any was drawn */
    estimate: number
}) {
    const signal = React.useContext(EntryScrollContext)
    const { height: screen } = useWindowDimensions()
    const ref = React.useRef<React.ComponentRef<typeof View>>(null)
    const chunks = React.useMemo(() => {
        const out: { key: string, rows: T[] }[] = []
        for (let i = 0; i < items.length; i += CHUNK) {
            const rows = items.slice(i, i + CHUNK)
            out.push({ key: `${keyOf(rows[0])}…${keyOf(rows[rows.length - 1])}:${rows.length}`, rows })
        }
        return out
    }, [items, keyOf])
    const [measured, setMeasured] = React.useState<Record<string, ChunkSize>>({})
    // before the first measurement: the first chunk (three chunks made the tab switch's frame long); the window then fills
    // a chunk per frame (growRange)
    const [range, setRange] = React.useState<[number, number]>([0, 0])
    const average = rowEstimate(Object.values(measured), estimate)
    const heights = chunks.map(chunk => measured[chunk.key]?.height ?? chunk.rows.length * average)

    const latest = React.useRef({ heights, screen, range })
    React.useEffect(() => {
        latest.current = { heights, screen, range }
    })
    const scrolled = React.useRef(false)
    const frame = React.useRef<number | null>(null)
    React.useEffect(() => () => {
        if (frame.current !== null) cancelAnimationFrame(frame.current)
    }, [])

    const update = React.useCallback(function update() {
        ref.current?.measureInWindow((_x, y, _width, height) => {
            // a hidden page (another tab in front) measures 0: keep what is drawn
            if (!height) return
            const { heights: now, screen: tall, range: drawn } = latest.current
            const want = chunkRange(now, -y - DRAW_ABOVE * tall, -y + (1 + (scrolled.current ? DRAW_BELOW : DRAW_BELOW_STILL)) * tall)
            const keep = chunkRange(now, -y - KEEP * tall, -y + (1 + KEEP) * tall)
            const held = holdRange(drawn, want, keep)
            const next = growRange(drawn, held, chunkRange(now, -y, -y + tall))
            setRange(prev => prev[0] === next[0] && prev[1] === next[1] ? prev : next)
            // not there yet: the next chunk in the next frame
            if ((next[0] !== held[0] || next[1] !== held[1]) && frame.current === null) {
                frame.current = requestAnimationFrame(() => {
                    frame.current = null
                    update()
                })
            }
        })
    }, [])

    const onMeasure = React.useCallback((key: string, rows: number, height: number) => {
        setMeasured(prev => prev[key]?.height === height ? prev : { ...prev, [key]: { height, rows } })
    }, [])

    React.useEffect(() => signal?.subscribe(byScroll => {
        if (byScroll) scrolled.current = true
        update()
    }), [signal, update])
    // other rows (provider, sort, dub) or new heights: the window again
    React.useEffect(() => update(), [chunks, measured, update])

    const first = signal ? Math.min(range[0], chunks.length - 1) : 0
    const last = signal ? Math.min(range[1], chunks.length - 1) : chunks.length - 1

    return <View ref={ref} onLayout={update}>
        {chunks.map((chunk, i) => i >= first && i <= last
            ? <Chunk key={i} chunkKey={chunk.key} rows={chunk.rows} keyOf={keyOf} renderItem={renderItem} onMeasure={onMeasure} />
            : <View key={i} style={{ height: heights[i] }} />)}
    </View>
}
