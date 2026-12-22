import { atom, useAtomValue, useSetAtom } from "jotai"
import React from "react"
import { Dimensions, useWindowDimensions, View, type ViewStyle } from "react-native"
import Animated, {
    cancelAnimation,
    makeMutable,
    scrollTo,
    useAnimatedReaction,
    useAnimatedRef,
    useAnimatedScrollHandler,
    useSharedValue,
    withDecay,
} from "react-native-reanimated"
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets"
import {
    BOX_RECHECK_MS, type BoxGeometry, boxPageWidth, boxSlotMeasures, boxVisible, measuredScroll, sameRect, SCROLL_SETTLED_MS, scrollCheck, scrollTarget, VIEWPORT_REMEASURE_MS,
    viewportFits,
} from "./player-chrome"
import { player_fullscreenAtom } from "./player.atoms"

/*
 * r22 (Nick 11.11.): the player's box on the anime page (2.0.x: the online stream page's inline VideoCore). There is still
 * one player over all pages (NativePlayer): a remount of its mpv view would load the stream again (pause, black picture),
 * so the box is a 16:9 place in the page (PlayerBoxSlot) that the player lies over. The page tells where that place is
 * (player_boxSlotAtom: the scroll area in the window, the box in the scroll content) and its scroll offset on the UI
 * thread (boxScroll); the player follows it there per frame (player-chrome boxFrame) and is clipped to the scroll area.
 * As the box lies over the page, the page cannot see a finger on it: a vertical drag on the box scrolls the page through
 * the host (BoxScroller, with a fling).
 */

/** The anime page's scroll offset, written on the UI thread by its scroll handler (one anime page in the app). */
export const boxScroll = makeMutable(0)

/** Counts the scrolls that began on the page or its box: one after a turn ends what the turn still wants to move. */
export const boxTouches = makeMutable(0)

/** Frames a jump is held for: the turned page can still be short or laid out as before when it is asked for */
const JUMP_FRAMES = 30

/**
 * Scrolling the page from a drag on the box: begin, move by the dragged distance (dp, down = positive), end with the speed
 * (dp/s, down = positive). `jump` puts the page at an offset at once.
 */
export type BoxScroller = { begin: () => void, move: (dragged: number) => void, end: (velocity: number) => void, jump: (y: number) => void }

export type BoxSlot = {
    owner: string
    geometry: BoxGeometry
    scroller: BoxScroller
    /** the page width (boxPageWidth) the geometry was measured at: after a turn it does not count until measured again */
    pageWidth: number
    /** whether the box was on screen before the last turn */
    seenBeforeTurn: boolean
}

/** The box the page shows right now (only while the page is the one on screen), null when none. */
export const player_boxSlotAtom = atom<BoxSlot | null>(null)

/** What the player plays: its box owner (player-chrome boxOwner); the anime page shows a box for "media:<id>" (library, torrent, debrid, saved episode). */
export const player_nowAtom = atom<{ owner: string | null } | null>(null)

/** Whether the player sits in its box on the page on screen right now (a boolean, so readers do not redraw on box moves). */
export const player_boxLiveAtom = atom(get => {
    const slot = get(player_boxSlotAtom)
    const now = get(player_nowAtom)
    return !!slot && !!now && slot.owner === now.owner
})

type Rect = { x: number, y: number, width: number, height: number }
type ViewRef = React.ComponentRef<typeof View>

/** The page's side as the box sees it (functions only: the page keeps its refs to itself). */
type BoxHost = {
    focused: boolean
    topInset: number
    /** the scroll content's wrapper the box is measured in */
    content: () => ViewRef | null
    /** the wrapper's place in the scroll content (the content container's padding) */
    contentOffset: () => { x: number, y: number }
    /** null while it is not measured for the page's present width (a turn) */
    viewport: () => Rect | null
    pageWidth: () => number
    subscribe: (listener: () => void) => () => void
    scroller: BoxScroller
    /** measures the scroll area and the real scroll offset again */
    sync: () => void
}

const BoxHostContext = React.createContext<BoxHost | null>(null)
export const BoxHostProvider = BoxHostContext.Provider

/**
 * The anime page's side. `scrollRef` goes to its Animated.ScrollView; `onScroll` keeps the page's own JS signal (the long
 * online list, every `signalMs` as before) while the offset goes to the UI thread on every frame.
 */
export function useBoxHost({ focused, topInset, onScrollSignal, onScrollY, signalMs }: {
    focused: boolean
    topInset: number
    onScrollSignal: () => void
    /** R17: the page's offset at each signal and scroll end (the floating pill, nav-pill.ts) */
    onScrollY?: (y: number) => void
    signalMs: number
}) {
    // the page's Animated.ScrollView (made here: a ref passed into a hook would make its whole result a ref for the compiler)
    const scrollRef = useAnimatedRef<Animated.ScrollView>()
    const contentRef = React.useRef<ViewRef | null>(null)
    const contentOffset = React.useRef({ x: 0, y: 0 })
    const viewport = React.useRef<Rect | null>(null)
    const window = useWindowDimensions()
    const pageWidth = boxPageWidth(window.width, window.height)
    // the width of the page as committed, and the one the scroll area was measured at
    const laidOutWidth = React.useRef(pageWidth)
    const viewportWidth = React.useRef(0)
    const contentHeight = React.useRef(0)
    const listeners = React.useRef(new Set<() => void>())
    const notify = React.useCallback(() => {
        for (const listener of listeners.current) listener()
    }, [])
    const subscribe = React.useCallback((listener: () => void) => {
        listeners.current.add(listener)
        return () => {
            listeners.current.delete(listener)
        }
    }, [])

    // ── Scroll offset (UI thread) and the page's own throttled signal ──
    const maxScroll = useSharedValue(0)
    const driving = useSharedValue(false)
    const driveY = useSharedValue(0)
    const jumpTo = useSharedValue(-1)
    const lastSignal = useSharedValue(0)
    const lastScroll = useSharedValue(0)
    // only the page on screen says where the box is: one held under it scrolls too when a turn lays it out anew
    const onScreen = useSharedValue(focused)
    React.useLayoutEffect(() => onScreen.set(focused), [focused, onScreen])
    const onScroll = useAnimatedScrollHandler({
        onScroll: e => {
            if (onScreen.value) boxScroll.value = e.contentOffset.y
            lastScroll.value = Date.now()
            maxScroll.value = Math.max(0, e.contentSize.height - e.layoutMeasurement.height)
            const now = Date.now()
            if (now - lastSignal.value >= signalMs) {
                lastSignal.value = now
                scheduleOnRN(onScrollSignal)
                if (onScrollY) scheduleOnRN(onScrollY, e.contentOffset.y)
            }
        },
        onBeginDrag: () => {
            boxTouches.value += 1
            jumpTo.value = -1
            // a finger on the page stops a fling from the box
            if (driving.value) {
                cancelAnimation(driveY)
                driving.value = false
            }
        },
        onEndDrag: e => {
            scheduleOnRN(onScrollSignal)
            if (onScrollY) scheduleOnRN(onScrollY, e.contentOffset.y)
        },
        onMomentumEnd: e => {
            scheduleOnRN(onScrollSignal)
            if (onScrollY) scheduleOnRN(onScrollY, e.contentOffset.y)
        },
    })
    // a fling on the box moves the page from the UI thread
    useAnimatedReaction(() => (driving.value ? driveY.value : -1), y => {
        if (y >= 0) scrollTo(scrollRef, 0, y, false)
    })
    const start = React.useRef(0)
    const scroller = React.useMemo<BoxScroller>(() => ({
        begin: () => {
            boxTouches.set(boxTouches.get() + 1)
            jumpTo.set(-1)
            cancelAnimation(driveY)
            start.current = boxScroll.get()
            driveY.set(start.current)
            driving.set(true)
        },
        move: dragged => {
            const y = scrollTarget(start.current, dragged, maxScroll.get())
            // scrolled right here: when JS was busy, begin, move and end reach the UI thread between two frames, and a
            // scroll left to the reaction above was dropped with them
            scheduleOnUI(() => {
                driveY.value = y
                scrollTo(scrollRef, 0, y, false)
            })
        },
        end: velocity => {
            driveY.set(withDecay({ velocity: -velocity, clamp: [0, Math.max(0, maxScroll.get())] }, () => {
                driving.value = false
            }))
        },
        jump: y => scheduleOnUI(() => {
            cancelAnimation(driveY)
            driving.value = false
            jumpTo.value = y
            let frames = 0
            const step = () => {
                if (jumpTo.value !== y) return
                if (Math.abs(boxScroll.value - y) > 1) scrollTo(scrollRef, 0, y, false)
                frames += 1
                if (frames < JUMP_FRAMES) requestAnimationFrame(step)
                else jumpTo.value = -1
            }
            step()
        }),
    }), [driveY, driving, jumpTo, maxScroll, scrollRef])

    // ── Where the scroll area is in the window, how far it scrolls ──
    const updateMax = React.useCallback(() => {
        if (viewport.current) maxScroll.set(Math.max(0, contentHeight.current - viewport.current.height))
    }, [maxScroll])
    const recheck = React.useRef<ReturnType<typeof setTimeout>>(undefined)
    React.useEffect(() => () => clearTimeout(recheck.current), [])
    const measureViewport = React.useCallback(function measureAgain() {
        // measure's page offset is relative to the root view; measureInWindow subtracts the status bar while it shows for a
        // moment (a turn back from fullscreen), so the box sat a bar's height too high until the page laid out again (4.3.1)
        const view = scrollRef.current as unknown as { measure?: (cb: (x: number, y: number, w: number, h: number, pageX: number, pageY: number) => void) => void } | null
        view?.measure?.((_x, _y, width, height, pageX, pageY) => {
            // the real scroll offset: a ScrollView mounted again (the page's loading state) starts at the top without a
            // scroll event, boxScroll kept the old offset and the box lay over the page's head (4.3.2)
            contentRef.current?.measure((_cx, _cy, _cw, _ch, _cpx, contentPageY) => {
                const real = measuredScroll(pageY, contentOffset.current.y, contentPageY)
                if (real === null || !onScreen.get()) return
                const check = scrollCheck(boxScroll.get(), real, Date.now() - lastScroll.get())
                if (check.take) boxScroll.set(real)
                if (!check.again) return
                clearTimeout(recheck.current)
                recheck.current = setTimeout(measureAgain, SCROLL_SETTLED_MS)
            })
            const next = { x: pageX, y: pageY, width, height }
            if (!viewportFits(next, laidOutWidth.current)) return
            if (viewportWidth.current === laidOutWidth.current && sameRect(viewport.current, next)) return
            viewport.current = next
            viewportWidth.current = laidOutWidth.current
            updateMax()
            notify()
        })
    }, [scrollRef, notify, updateMax, onScreen, lastScroll])
    // a turn: the page is laid out anew with this commit, its box is measured before that is drawn
    React.useLayoutEffect(() => {
        if (laidOutWidth.current === pageWidth) return
        laidOutWidth.current = pageWidth
        measureViewport()
    }, [pageWidth, measureViewport])
    // the page rises in when it comes (page-transition.tsx): measured again once it settled
    React.useEffect(() => {
        if (!focused) return
        const timers = [0, 450].map(ms => setTimeout(measureViewport, ms))
        return () => timers.forEach(clearTimeout)
    }, [focused, measureViewport])
    // a turn (fullscreen ⇄ upright) can leave the scroll area's own layout unchanged: measured again after the window changed
    React.useEffect(() => {
        if (!focused) return
        let timers: ReturnType<typeof setTimeout>[] = []
        const sub = Dimensions.addEventListener("change", () => {
            timers.forEach(clearTimeout)
            timers = VIEWPORT_REMEASURE_MS.map(ms => setTimeout(() => {
                measureViewport()
                notify()
            }, ms))
        })
        return () => { sub.remove(); timers.forEach(clearTimeout) }
    }, [focused, measureViewport, notify])

    const host = React.useMemo<BoxHost>(() => ({
        focused,
        topInset,
        content: () => contentRef.current,
        contentOffset: () => contentOffset.current,
        viewport: () => viewportWidth.current === laidOutWidth.current ? viewport.current : null,
        pageWidth: () => laidOutWidth.current,
        subscribe,
        scroller,
        sync: measureViewport,
    }), [focused, topInset, subscribe, scroller, measureViewport])

    const setContent = React.useCallback((node: ViewRef | null) => {
        contentRef.current = node
    }, [])
    const onContentSizeChange = React.useCallback((_width: number, height: number) => {
        contentHeight.current = height
        updateMax()
        notify()
    }, [updateMax, notify])
    const onContentLayout = React.useCallback((x: number, y: number) => {
        if (contentOffset.current.x === x && contentOffset.current.y === y) return
        contentOffset.current = { x, y }
        notify()
        measureViewport()
    }, [notify, measureViewport])

    return { scrollRef, host, onScroll, onScrollViewLayout: measureViewport, onContentSizeChange, setContent, onContentLayout }
}

/**
 * The box's place on the page: 16:9 at the full width, `children` shown while the player is elsewhere (the episode card).
 * While `active` (its stream is in the player) and the page is on screen, it tells the player where it is.
 */
export function PlayerBoxSlot({ owner, active, style, className, children }: {
    owner: string
    active: boolean
    style?: ViewStyle
    className?: string
    children?: React.ReactNode
}) {
    const host = React.use(BoxHostContext)
    const ref = React.useRef<ViewRef>(null)
    const setSlot = useSetAtom(player_boxSlotAtom)
    const live = active && !!host?.focused
    const playerFullscreen = useAtomValue(player_fullscreenAtom)
    const measures = boxSlotMeasures(live, playerFullscreen)

    const measure = React.useCallback(() => {
        const content = host?.content()
        const slot = ref.current
        const viewport = host?.viewport()
        if (!host || !content || !slot || !viewport) return
        slot.measureLayout(content, (x, y, width, height) => {
            // a page held under the fullscreen player can report no size yet (pagesHiddenUnderPlayer)
            if (!height) return
            const offset = host.contentOffset()
            const geometry: BoxGeometry = { viewport, content: { x: offset.x + x, y: offset.y + y, width, height }, topInset: host.topInset }
            const pageWidth = host.pageWidth()
            setSlot(old => {
                const same = old && old.owner === owner && old.scroller === host.scroller ? old : null
                if (same && same.pageWidth === pageWidth && sameGeometry(same.geometry, geometry)) return same
                const seenBeforeTurn = !!same && (same.pageWidth === pageWidth ? same.seenBeforeTurn : boxVisible(same.geometry, boxScroll.get()))
                return { owner, geometry, scroller: host.scroller, pageWidth, seenBeforeTurn }
            })
        }, () => {})
    }, [host, owner, setSlot])

    // the slot is the player's while its page shows it; it goes when the page lets go, not while the player is fullscreen
    React.useEffect(() => {
        if (!live) return
        return () => setSlot(old => (old?.owner === owner ? null : old))
    }, [live, owner, setSlot])
    // measured while the box can show the player (Back from fullscreen measures it again at once)
    React.useEffect(() => {
        if (!measures || !host) return
        // the player comes to the box (Back from fullscreen): the offset it follows is checked against the page
        const place = () => {
            host.sync()
            measure()
        }
        place()
        const timers = BOX_RECHECK_MS.map(ms => setTimeout(place, ms))
        // things above the box change size (the header, the source options): measured again with the page
        const unsubscribe = host.subscribe(measure)
        return () => {
            timers.forEach(clearTimeout)
            unsubscribe()
        }
    }, [measures, host, measure])

    return (
        <View ref={ref} collapsable={false} onLayout={measures ? measure : undefined} style={style} className={className}>
            {children}
        </View>
    )
}

function sameGeometry(a: BoxGeometry, b: BoxGeometry) {
    return a.topInset === b.topInset
        && a.viewport.x === b.viewport.x && a.viewport.y === b.viewport.y && a.viewport.width === b.viewport.width && a.viewport.height === b.viewport.height
        && a.content.x === b.content.x && a.content.y === b.content.y && a.content.width === b.content.width && a.content.height === b.content.height
}

/**
 * The box for a stream that is not the online page's own (library file, torrent, debrid, saved episode) on its anime's
 * page, above the episodes; nothing while another anime or nothing plays.
 */
export function PlayerMediaBox({ mediaId }: { mediaId: number }) {
    const now = useAtomValue(player_nowAtom)
    const owner = `media:${mediaId}`
    if (now?.owner !== owner) return null
    return <PlayerBoxSlot owner={owner} active className="mb-4 aspect-video w-full overflow-hidden rounded-surface bg-black" />
}
