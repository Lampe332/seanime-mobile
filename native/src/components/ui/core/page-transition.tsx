import { DISTANCE, PAGE_CROSSFADE, pageRiseFrom, swapTiming } from "@/lib/theme/motion"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import { useIsTabletScreen } from "@/lib/device/use-tablet-ui"
import { coverFlightRunning } from "@/components/shared/cover-flight-store"
import { PageAttachedContext, PageFocusContext } from "@/components/ui/core/page-focus"
import { createPageWarmup, WARM_DATA } from "@/components/ui/core/page-warmup"
import { type TabSlotProps } from "expo-router/ui"
import React from "react"
import { type GestureResponderEvent, StyleSheet, View } from "react-native"
import Animated, { Easing, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from "react-native-reanimated"
import { Screen, ScreenContainer } from "react-native-screens"
import { scheduleOnRN } from "react-native-worklets"

/*
 * A page coming in (page-wrapper.tsx + page-transition.ts): it rises 6dp and fades in, 260 ms on the phone curve, 220 ms on the
 * tablet's ease-out. Every main screen is a tab of one navigator (app/(main)/_layout.tsx), so this wraps each tab's screen
 * once: one animation per page, never one inside another.
 * The page is faded out the moment it leaves (it is hidden then), so it is never drawn at full strength for a frame before
 * it comes in; it rests where it stands and starts its rise only when it comes in (pageRiseFrom): the cover's way back
 * measures its card while the card's page is still hidden. While a cover flies into the page (or back to its cover) the
 * page only fades: the flight measures the header cover where the page will stand. Reduced motion: the page is simply there.
 */
function PageEnter({ focused, children }: { focused: boolean, children: React.ReactNode }) {
    const isTablet = useIsTabletScreen()
    // the left page fades out while the new one fades in, both at once on the UI thread
    // (PAGE_CROSSFADE, 180 ms; Reduced, as the Animations setting: 120 ms without the rise). The swap below hid the left
    // page in the switch's frame and faded the new one from 0, so a frame showed only the background (S22: a black frame
    // 230 to 280 ms after the tap). Whichever page lies on top, the two never cover less than 75 %. Classic keeps the swap.
    const crossfade = React.useContext(PageCrossfadeContext)
    const motionReduced = useMotionMode() === "reduced"
    const systemReduced = useReducedMotion()
    const reduceMotion = crossfade ? motionReduced : systemReduced
    const opacity = useSharedValue(reduceMotion && (focused || !crossfade) ? 1 : 0)
    const shift = useSharedValue(reduceMotion ? 0 : DISTANCE.swap)
    // The fade draws the whole page as one GPU layer, only while it runs: without it Android draws the page into a fresh
    // offscreen buffer every frame of the fade; a layer kept afterwards would be re-rendered on every content change.
    // (set when the page comes in, during render: the layer is there in the fade's first frame; the cross-fade's left
    // page gets none: it is drawn already, a layer would draw it once more in the switch's busiest frame)
    const [fading, setFading] = React.useState(() => focused && !reduceMotion)
    const [wasFocused, setWasFocused] = React.useState(focused)
    if (focused !== wasFocused) {
        setWasFocused(focused)
        setFading(focused)
    }
    const layered = fading && focused && !reduceMotion
    // whether this page has been in front yet: one mounted behind (loaded ahead) only rests at 0, it has nothing to leave
    const shown = React.useRef(false)

    React.useEffect(() => {
        if (crossfade) {
            const timing = { duration: reduceMotion ? PAGE_CROSSFADE.reduced : PAGE_CROSSFADE.duration, easing: Easing.bezier(...PAGE_CROSSFADE.ease) }
            // the layer goes with the fade's end, also when the fade is cut short (a tap's beginPageLeave): a layer kept
            // on the page in front was re-rendered on every scroll frame (R4b3 atrace: flush layers up to 235 ms)
            const done = () => {
                "worklet"
                scheduleOnRN(setFading, false)
            }
            if (!focused) {
                shift.set(pageRiseFrom(false, false))
                if (!shown.current) {
                    opacity.set(0)
                    return
                }
                opacity.set(withTiming(0, timing))
                return
            }
            shown.current = true
            const from = reduceMotion ? 0 : pageRiseFrom(true, coverFlightRunning())
            shift.set(from ? withSequence(withTiming(from, { duration: 0 }), withTiming(0, timing)) : 0)
            opacity.set(withTiming(1, timing, done))
            const front = { opacity, reduced: reduceMotion }
            frontPage = front
            return () => {
                if (frontPage === front) frontPage = null
            }
        }
        if (reduceMotion) {
            opacity.set(1)
            shift.set(0)
            return
        }
        if (!focused) {
            opacity.set(0)
            shift.set(pageRiseFrom(false, false))
            return
        }
        const { duration, ease } = swapTiming(isTablet)
        const timing = { duration, easing: Easing.bezier(...ease) }
        const from = pageRiseFrom(true, coverFlightRunning())
        shift.set(from ? withSequence(withTiming(from, { duration: 0 }), withTiming(0, timing)) : 0)
        opacity.set(withTiming(1, timing, finished => {
            if (finished) scheduleOnRN(setFading, false)
        }))
    }, [focused, isTablet, reduceMotion, crossfade, opacity, shift])

    const style = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateY: shift.get() }] }))
    return <Animated.View renderToHardwareTextureAndroid={layered} style={[{ flex: 1 }, style]}>{children}</Animated.View>
}

/*
 * The page in front under the New layout. A tab tap starts its fade on the UI thread at once (beginPageLeave),
 * before the JS thread builds the next page (S22: 230 to 330 ms for My Lists -> Discover); it stops at LEAVE_FLOOR, so the
 * background never shows through, and the cross-fade above takes it from there to 0 when the new page is in. A tap that
 * leads nowhere gives the page back its full strength.
 */
let frontPage: { opacity: SharedValue<number>, reduced: boolean } | null = null
let leaveRestore: ReturnType<typeof setTimeout> | null = null
const LEAVE_RESTORE_MS = 1500

export function beginPageLeave() {
    const page = frontPage
    if (!page) return
    const timing = { duration: page.reduced ? PAGE_CROSSFADE.reduced : PAGE_CROSSFADE.leave, easing: Easing.bezier(...PAGE_CROSSFADE.ease) }
    page.opacity.set(withTiming(PAGE_CROSSFADE.leaveFloor, timing))
    if (leaveRestore) clearTimeout(leaveRestore)
    leaveRestore = setTimeout(() => {
        leaveRestore = null
        if (frontPage === page) page.opacity.set(withTiming(1, timing))
    }, LEAVE_RESTORE_MS)
}

/** True under the New layout's tab bar (set by the main layout, the part's one switch point): pages cross-fade */
export const PageCrossfadeContext = React.createContext(false)

/** How long a left page keeps its native views after the switch: past the incoming page's rise (PageEnter) */
const DETACH_AFTER_SWAP_MS = 120

/*
 * A page's native views, attached to the window only while it is in front or just left. Kept attached, every visited
 * page was in Android's draw tree at opacity 0: RenderThread walked all of them each frame (S22 atrace: ~3050
 * views, prepareTree 21–35 ms a frame while typing in a search field). A left page lets go of its views once the
 * incoming page has risen in (react-native-screens activityState 0: its fragment is removed, React keeps the tree, the
 * state and the shadow tree's layout, so measureInWindow still answers for the cover's way back); the switch itself
 * stays as cheap as before, the detach lands after the animation. A page coming back attaches in the render that
 * focuses it, under its fade from 0 (a long page's parts outside the window a little later: page-parts.tsx). Each page has its own container, so the pages' order and their pointerEvents stay
 * those of the slot's plain views (two screens in one container could stack a left one over the page in front).
 */
function PageViews({ focused, children }: { focused: boolean, children: React.ReactNode }) {
    const isTablet = useIsTabletScreen()
    const [attached, setAttached] = React.useState(focused)
    if (focused && !attached) setAttached(true)
    React.useEffect(() => {
        if (focused || !attached) return
        const timer = setTimeout(() => setAttached(false), swapTiming(isTablet).duration + DETACH_AFTER_SWAP_MS)
        return () => clearTimeout(timer)
    }, [focused, attached, isTablet])
    return (
        <ScreenContainer enabled style={StyleSheet.absoluteFill}>
            <Screen enabled activityState={attached || focused ? 2 : 0} freezeOnBlur={false} style={StyleSheet.absoluteFill}>
                <PageAttachedContext.Provider value={attached || focused}>{children}</PageAttachedContext.Provider>
            </Screen>
        </ScreenContainer>
    )
}

/** The main pages' data loaded ahead while the app is idle (page-warmup.ts) */
const warmup = createPageWarmup({
    now: () => Date.now(),
    after: (ms, run) => { setTimeout(run, ms) },
    idle: run => { requestIdleCallback(run, { timeout: 2000 }) },
})

/** Runs `run` once no page is coming in and no finger is on a page, nor was for a while (page-warmup.ts whenQuiet) */
export const whenPagesQuiet = warmup.whenQuiet

/** Whether the main pages' data is loaded ahead (WARM_DATA, PageWarmData in the main layout) */
export function usePageDataWarm() {
    return React.useSyncExternalStore(warmup.subscribe, () => warmup.isWarm(WARM_DATA))
}

const noteTouchDown = () => warmup.noteTouch("down")
const noteTouchEnd = (event: GestureResponderEvent) => warmup.noteTouch(event.nativeEvent.touches.length > 0 ? "down" : "up")
// a touch cancelled by the page's own views: a scroll took it over and goes on without JS touches
const noteTouchCancel = () => warmup.noteTouch("scroll")

type PageDescriptor = Parameters<NonNullable<TabSlotProps["renderFn"]>>[0]

/**
 * TabSlot's renderFn (with `detachInactiveScreens={false}`: the slot's own container stays a plain view): a visited page
 * stays mounted under the current one, invisible (opacity 0), untouchable and hidden from accessibility, and its native
 * views are taken off the window shortly after it is left (PageViews). The slot's default detached a left page in the
 * frame of the switch and drew the returning one there too (S22 gfxinfo: slow UI-thread frames on every tab change), so
 * the switch only flips the opacity and runs PageEnter; the detach waits for the animation. Pages are mounted on their
 * first visit (lazy, like the default). A touch on a page holds loading ahead back (page-warmup.ts).
 */
export const renderPage: NonNullable<TabSlotProps["renderFn"]> = (descriptor, { isFocused, loaded }) => (
    <PageSlot key={descriptor.route.key} descriptor={descriptor} isFocused={isFocused} loaded={!!loaded} />
)

type PageSlotProps = { descriptor: PageDescriptor, isFocused: boolean, loaded: boolean }

/*
 * A tab switch renders the slot anew, and each slot gave its page a fresh element: every mounted page re-rendered its
 * whole tree, the ones not involved too (emulator, 2 cores: JS thread 220 ms per switch with 2 pages mounted, 333 ms with 3).
 * A slot now renders only when its own focus, load or route changes, and its page element is kept while its route is the
 * same; focus reaches the page through PageFocusContext and the navigator's own subscriptions.
 */
/** How long past PAGE_CROSSFADE a left page's slot stays at full strength: its fade to 0 has ended by then */
const LEFT_PAGE_MARGIN_MS = 60

const samePageSlot =(a: PageSlotProps, b: PageSlotProps) =>
    a.isFocused === b.isFocused && a.loaded === b.loaded && a.descriptor.route === b.descriptor.route
    && a.descriptor.options.lazy === b.descriptor.options.lazy && a.descriptor.options.unmountOnBlur === b.descriptor.options.unmountOnBlur

const PageSlot = React.memo(function PageSlot({ descriptor, isFocused, loaded }: PageSlotProps) {
    const { lazy = true, unmountOnBlur } = descriptor.options
    const crossfade = React.useContext(PageCrossfadeContext)
    // the page just left stays drawn at full strength only while its PageEnter fades it out;
    // afterwards it goes back to 0 like any page behind. Kept at 1, every visited page stayed in the draw tree, in the
    // bar's glass and in the More sheet's backdrop (R4b3 S22: More sheet 19.7 % janky, Home scroll 13 %).
    const [leaving, setLeaving] = React.useState(false)
    const [wasFocused, setWasFocused] = React.useState(isFocused)
    if (isFocused !== wasFocused) {
        setWasFocused(isFocused)
        setLeaving(crossfade && !isFocused)
    }
    React.useEffect(() => {
        if (!leaving) return
        const timer = setTimeout(() => setLeaving(false), PAGE_CROSSFADE.duration + LEFT_PAGE_MARGIN_MS)
        return () => clearTimeout(timer)
    }, [leaving])
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the element is the route's; a new descriptor of the same route renders the same page
    const page = React.useMemo(() => descriptor.render(), [descriptor.route])
    React.useEffect(() => {
        if (!isFocused) return
        warmup.noteSwitch()
        warmup.start()
    }, [isFocused])
    if (unmountOnBlur && !isFocused) return null
    if (lazy && !loaded && !isFocused) return null
    return (
        <View
            // no zIndex: Fabric flattens this view, a zIndex then lifted the page over the nav bar (S22: bar untouchable)
            collapsable={false}
            style={[StyleSheet.absoluteFill, { opacity: isFocused || leaving ? 1 : 0 }]}
            pointerEvents={isFocused ? "auto" : "none"}
            importantForAccessibility={isFocused ? "auto" : "no-hide-descendants"}
            accessibilityElementsHidden={!isFocused}
            onTouchStart={noteTouchDown}
            onTouchEnd={noteTouchEnd}
            onTouchCancel={noteTouchCancel}
        >
            {/* a text field on a page left behind lets go of the keyboard (page-focus.ts) */}
            <PageViews focused={isFocused}>
                <PageFocusContext.Provider value={isFocused}>
                    <PageEnter focused={isFocused}>{page}</PageEnter>
                </PageFocusContext.Provider>
            </PageViews>
        </View>
    )
}, samePageSlot)

/**
 * An Animated.View that comes in with an `entering` animation (a sheet, a menu, a popover) and is drawn as one GPU layer
 * for those `layerMs` only: without it Android draws all its rows into a fresh offscreen buffer every frame of the fade;
 * kept afterwards the layer would be redrawn on every change inside (scrolling, typing).
 */
export function EnterLayerView({ layerMs, ...props }: React.ComponentProps<typeof Animated.View> & { layerMs: number }) {
    const [layered, setLayered] = React.useState(true)
    React.useEffect(() => {
        const timer = setTimeout(() => setLayered(false), layerMs + 32)
        return () => clearTimeout(timer)
    }, [layerMs])
    return <Animated.View {...props} renderToHardwareTextureAndroid={layered} />
}
