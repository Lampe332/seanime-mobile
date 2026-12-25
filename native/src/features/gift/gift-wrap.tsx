// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")
/*
 * The parcel in the snow: shake it or tap it for a hint, pull its bow open, tear off four strips of paper.
 *
 * Everything under the finger runs on the UI thread and only moves, turns or fades finished pictures. A strip is torn without layout:
 * a window moves with the fold and its content moves back by the same way, the paper folded over lies on top (peel()).
 * At most six things move under a finger: two windows with their contents, the flap and the sheet in it.
 * What a finger, the button or a shake starts can be taken over at any time: each one starts from where things are now.
 */
import { Accelerometer } from "expo-sensors"
import React from "react"
import { AccessibilityInfo, PixelRatio, StyleSheet, View } from "react-native"
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from "react-native-gesture-handler"
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming, type SharedValue } from "react-native-reanimated"
import Svg, { Defs, Ellipse, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg"
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets"
import { haptic, successFeedback } from "@/lib/device/feedback"
import { usePalette } from "@/lib/theme/appearance"
import { toHex } from "@/lib/theme/palette"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import { afterTear, bowFinger, bowOpens, bowPull, cut, fingerFor, flapFall, grabAt, hop, LAST_PAUSE, lean, loosePlace, OFF, parcelPoint, pulledFor, REVEAL, runOut, scrapPlace, scrapStart, slipPlace, stripAt, tearsOff, unwrapPlan, wobble, type Side } from "@/lib/winter/gift-motion"
import { GIFT, GIFT_PICTURES, giftHeight, peel, stripBounds } from "@/lib/winter/gift-shapes"
import { SHAKE_REST, shakeStep } from "@/lib/winter/shake"
import { GiftBow, GiftCap, GiftCover, GiftFlapSheet, GiftFold, GiftLooseRibbon, GiftRibbon, GiftScrap, GiftSlip, GiftSnowLip, GiftStrip, GiftTag, GiftTear } from "./gift-art"

/** The button "Auspacken": bow and paper open by themselves */
export type GiftWrapHandle = { unwrap: () => void }

const STRIPS = [0, 1, 2, 3]
/** The open cover stands a little straighter than the parcel */
const OPEN_TILT = .5
/** Fingers may start this far beside the parcel */
const PAD = 14
/** Starts at twice its average speed, just as runOut() counts on: the torn paper goes on as fast as the hand was */
const E_LET_GO = Easing.bezier(.25, .46, .45, .94)
const E_OUT = Easing.bezier(.23, 1, .32, 1), E_IN_OUT = Easing.bezier(.77, 0, .175, 1)
const SWING = { mass: 1, stiffness: 210, damping: 8 }, TAG_SWING = { mass: 1, stiffness: 95, damping: 5 }
/** Paper lies back without a bounce, silk has one */
const PAPER_BACK = { mass: 1, stiffness: 260, damping: 32 }, BOW_BACK = { mass: 1, stiffness: 340, damping: 15 }

/** One strip: how far its loose edge is pulled (dp), to which side, and how far it has sailed off (0 to 1) */
function useStrip() {
    const pulled = useSharedValue(0), side = useSharedValue<Side>(1), fall = useSharedValue(0)
    return { pulled, side, fall }
}
type StripMotion = ReturnType<typeof useStrip>

/** The parts of a strip that are cut at the fold. The window ends exactly there, its content does not move. */
function Window({ width, index, motion, over = 0, children }: { width: number, index: number, motion: StripMotion, over?: number, children: React.ReactNode }) {
    const { pulled, side } = motion, k = width / GIFT.width, strip = stripBounds(index, width, PixelRatio.get())
    const outer = useAnimatedStyle(() => ({ transform: [{ translateX: cut(peel(pulled.get(), width).fold, width, side.get()) }] }))
    const inner = useAnimatedStyle(() => ({ transform: [{ translateX: -cut(peel(pulled.get(), width).fold, width, side.get()) }] }))
    // one dp more than the strip: under a tilt two edges that only touch would let the cover shine through
    return (
        <Animated.View style={[styles.window, { top: strip.top - over, width: GIFT_PICTURES.paper.width * k, height: strip.height + (index < GIFT.strips - 1 ? 1 : 0) + over * 2 }, outer]}>
            <Animated.View style={[styles.origin, { top: over - strip.top }, inner]}>{children}</Animated.View>
        </Animated.View>
    )
}

/** The paper folded over. Pulled to the left it is the same picture in a mirror. */
function Flap({ width, index, motion }: { width: number, index: number, motion: StripMotion }) {
    const { pulled, side, fall } = motion, k = width / GIFT.width, p = GIFT_PICTURES.flap, size = { width: p.width * k, height: p.height * k }
    const mirror = useAnimatedStyle(() => ({ transform: [{ scaleX: side.get() }] }))
    const flap = useAnimatedStyle(() => {
        const f = flapFall(fall.get(), width, index), end = pulled.get()
        return { opacity: f.opacity * Math.min(1, Math.max(0, end / 8)), transform: [{ translateX: peel(end, width).fold + f.x }, { translateY: f.y }, { rotate: `${f.turn}deg` }, { scale: f.scale }] }
    })
    const sheet = useAnimatedStyle(() => {
        const at = peel(pulled.get(), width)
        return { transform: [{ translateX: at.sheet - at.fold }] }
    })
    return (
        <Animated.View style={[styles.origin, { top: stripBounds(index, width, PixelRatio.get()).top - p.y * k, width, height: size.height }, mirror]}>
            <Animated.View style={[styles.origin, size, flap]}>
                <View style={[styles.window, size]}><Animated.View style={[styles.origin, size, sheet]}><GiftFlapSheet width={width} left={0} /></Animated.View></View>
                <GiftFold width={width} left={peel(0, width).roll} />
            </Animated.View>
        </Animated.View>
    )
}

/** A hint on its way out of the parcel into the snow, where it stays */
function Slip({ width, index, text, flight, still }: { width: number, index: number, text: string, flight: SharedValue<number>, still: boolean }) {
    const k = width / GIFT.width, to = slipPlace(index, width), half = 17 * k
    const style = useAnimatedStyle(() => {
        const t = flight.get()
        if (still) return { opacity: t, transform: [{ translateX: to.x }, { translateY: to.y - half }, { rotate: `${to.turn}deg` }, { scale: 1 }] }
        const p = hop(t, { x: width / 2, y: 40 * k }, to, 32 * k), spin = Math.pow(1 - p.done, 1.6) * (index === 1 ? 400 : -400)
        return { opacity: Math.min(1, t * 14), transform: [{ translateX: p.x }, { translateY: p.y - half }, { rotate: `${to.turn + spin}deg` }, { scale: Math.min(1, .7 + t * 1.6) }] }
    })
    return <Animated.View style={[styles.origin, style]}><GiftSlip width={width} x={0} y={half} text={text} /></Animated.View>
}

/** A piece of the paper that stays in the snow beside the parcel */
function Scrap({ width, index, flight, side, from }: { width: number, index: number, flight: SharedValue<number>, side: SharedValue<Side>, from: SharedValue<number> }) {
    const k = width / GIFT.width, right = scrapPlace(index, 1, width), left = scrapPlace(index, -1, width)
    const style = useAnimatedStyle(() => {
        const t = flight.get(), s = side.get(), to = s === 1 ? right : left, p = hop(t, scrapStart(from.get(), s, width), to, 3 * k)
        return { opacity: Math.min(1, t * 5), transform: [{ translateX: p.x }, { translateY: p.y }, { rotate: `${to.turn + (s * 18 - to.turn) * (1 - p.done)}deg` }, { scale: index === 1 ? .66 : .78 }] }
    })
    return <Animated.View style={[styles.origin, style]}><GiftScrap width={width} back={index === 1} /></Animated.View>
}

/** Light behind the cover in the moment it comes free */
function Flare({ width }: { width: number }) {
    const palette = usePalette(), color = toHex(palette.ramp[palette.mode === "light" ? 400 : 300]), w = width * 2.3, h = giftHeight(width) * 1.8
    return (
        <Svg width={w} height={h} style={[styles.origin, { left: (width - w) / 2, top: (giftHeight(width) - h) / 2 }]}>
            <Defs>
                <RadialGradient id="gift-flare" cx="50%" cy="50%" rx="50%" ry="50%">
                    <Stop offset="0" stopColor={color} stopOpacity={1} />
                    <Stop offset="0.5" stopColor={color} stopOpacity={.55} />
                    <Stop offset="1" stopColor={color} stopOpacity={0} />
                </RadialGradient>
            </Defs>
            <Ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill="url(#gift-flare)" />
        </Svg>
    )
}

/** A strip of light that runs over the cover once */
function Sheen({ width }: { width: number }) {
    const w = width * .9, h = giftHeight(width) * 1.4
    return (
        <Svg width={w} height={h} style={{ marginTop: giftHeight(width) * -.2 }}>
            <Defs>
                <LinearGradient id="gift-sheen" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor="#ffffff" stopOpacity={0} />
                    <Stop offset="0.55" stopColor="#ffffff" stopOpacity={.5} />
                    <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
                </LinearGradient>
            </Defs>
            <Rect width={w} height={h} fill="url(#gift-sheen)" />
        </Svg>
    )
}

type Props = {
    ref?: React.Ref<GiftWrapHandle>
    /** Width of the parcel in dp, its height is giftHeight(width) */
    width: number
    /** Address of the cover, null: the title stands on the plain face */
    cover: string | null
    title: string
    /** Two lines on the tag, null: no tag */
    tag: { label: string, value: string } | null
    /** At most three finished texts, each shake lets one fall out */
    hints: string[]
    /** Already unwrapped: only the cover in the snow, nothing to pull */
    opened: boolean
    /** The page is in front (otherwise the motion sensor is off) */
    active: boolean
    /** The bow is open, now comes the paper */
    onBow: () => void
    /** The last paper is off */
    onOpened: () => void
}

export function GiftWrap(props: Props) {
    const { width, cover, title, opened } = props
    // unwrapped here: the end of the motion stays, whatever the page says meanwhile
    const [done, setDone] = React.useState(false)
    return (
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.root, { width, height: giftHeight(width) }]}>
            {opened && !done
                ? <><View style={[styles.parcel, { width, height: giftHeight(width), transform: [{ rotate: `${GIFT.tilt + OPEN_TILT}deg` }] }]}><GiftCover width={width} uri={cover} title={title} /></View><GiftSnowLip width={width} /></>
                : <Parcel {...props} done={done} setDone={setDone} />}
        </View>
    )
}

function Parcel({ ref, width, cover, title, tag, hints, active, onBow, onOpened, done, setDone }: Props & { done: boolean, setDone: (done: boolean) => void }) {
    const still = useMotionMode() === "reduced", height = giftHeight(width), k = width / GIFT.width, knot = GIFT.knot * k, loose = loosePlace(width)
    const [bowOpen, setBowOpen] = React.useState(false)
    const a = useStrip(), b = useStrip(), c = useStrip(), d = useStrip(), strips = [a, b, c, d]
    /** 1 for every strip that is off */
    const gone = useSharedValue([0, 0, 0, 0])
    const swing = useSharedValue(0), tagSwing = useSharedValue(0), lift = useSharedValue(0)
    const bowX = useSharedValue(0), bowY = useSharedValue(0), untied = useSharedValue(0), bowGone = useSharedValue(false)
    const reveal = useSharedValue(0)
    const slip0 = useSharedValue(0), slip1 = useSharedValue(0), slip2 = useSharedValue(0), slips = [slip0, slip1, slip2]
    const scrap0 = useSharedValue(0), scrap1 = useSharedValue(0), side0 = useSharedValue<Side>(1), side1 = useSharedValue<Side>(1), from0 = useSharedValue(0), from1 = useSharedValue(0)
    /** What the finger holds: a strip (0 to 3), -1 nothing. For the bow: 1 the bow, 2 the parcel, 0 nothing. */
    const held = useSharedValue(-1), grip = useSharedValue(0)
    const start = useSharedValue({ x: 0, y: 0 }), base = useSharedValue({ x: 0, y: 0 }), grab = useSharedValue(0), touch = useSharedValue(0)

    const shakes = React.useRef(0), running = React.useRef(false), ending = React.useRef<ReturnType<typeof setTimeout> | null>(null), timers = React.useRef<ReturnType<typeof setTimeout>[]>([])

    function finish() {
        if (ending.current) clearTimeout(ending.current)
        ending.current = null
        setDone(true)
        successFeedback()
        onOpened()
    }
    // the last strip is off but the page goes away before the cover has lit up: it is unwrapped all the same
    const leave = React.useEffectEvent(() => {
        timers.current.forEach(clearTimeout)
        if (!ending.current) return
        clearTimeout(ending.current)
        ending.current = null
        onOpened()
    })
    React.useEffect(() => () => leave(), [])

    function untie() {
        haptic("long")
        setBowOpen(true)
        onBow()
    }
    function torn(last: boolean) {
        haptic("tick")
        if (last) ending.current = setTimeout(finish, LAST_PAUSE)
    }

    const openBow = () => {
        "worklet"
        if (bowGone.get()) return
        bowGone.set(true)
        grip.set(0)
        cancelAnimation(bowX)
        cancelAnimation(bowY)
        untied.set(withTiming(1, { duration: 500, easing: Easing.linear }))
        swing.set(withSpring(0, SWING))
        scheduleOnRN(untie)
    }
    const pullBow = () => {
        "worklet"
        if (bowGone.get()) return
        bowX.set(withTiming(-24 * k, { duration: 230, easing: E_IN_OUT }))
        bowY.set(withTiming(26 * k, { duration: 230, easing: E_IN_OUT }, finished => {
            "worklet"
            if (finished) openBow()
        }))
    }
    /** Tears a strip off from where it is; `speed` in dp/s, 0 when nobody pulls */
    const tearOff = (index: number, side: Side, speed: number) => {
        "worklet"
        const before = gone.get()
        if (before[index]) return
        // the bow was held while the button pulled it
        if (!bowGone.get()) openBow()
        const after = afterTear(before, index), count = after.count, strip = strips[index], pulled = strip.pulled.get()
        gone.set(after.gone)
        if (held.get() === index) held.set(-1)
        if (pulled < 1) strip.side.set(side)
        strip.pulled.set(withTiming(width * 2, { duration: runOut(pulled, speed, width), easing: speed > 0 ? E_LET_GO : E_IN_OUT }))
        strip.fall.set(withDelay(speed > 0 ? 60 : 110, withTiming(1, { duration: 500, easing: Easing.linear })))
        const landing = count === 1 ? { flight: scrap0, side: side0, from: from0 } : count === 3 ? { flight: scrap1, side: side1, from: from1 } : null
        if (landing) {
            landing.side.set(strip.side.get())
            landing.from.set(index)
            landing.flight.set(withDelay(speed > 0 ? 340 : 390, withTiming(1, { duration: 520, easing: Easing.linear })))
        }
        const last = count === GIFT.strips
        if (last) {
            reveal.set(withDelay(LAST_PAUSE, withTiming(1, { duration: REVEAL, easing: Easing.linear })))
            lift.set(withDelay(LAST_PAUSE, withSequence(withTiming(-11 * k, { duration: 190, easing: E_OUT }), withSpring(0, { mass: 1, stiffness: 230, damping: 15 }))))
        }
        scheduleOnRN(torn, last)
    }
    const layBack = (index: number) => {
        "worklet"
        strips[index].pulled.set(withSpring(0, PAPER_BACK))
    }

    function bump() {
        if (done) return
        const n = shakes.current, lean = wobble(n)
        shakes.current = n + 1
        haptic("tick")
        if (n < Math.min(hints.length, slips.length)) {
            slips[n].set(withTiming(1, { duration: still ? 200 : 780, easing: Easing.linear }))
            AccessibilityInfo.announceForAccessibility(hints[n])
        }
        if (still) return
        swing.set(withSequence(withTiming(lean, { duration: 95, easing: E_OUT }), withSpring(0, SWING)))
        tagSwing.set(withDelay(55, withSequence(withTiming(-lean * 2.1, { duration: 150, easing: E_OUT }), withSpring(0, TAG_SWING))))
    }

    function unwrap() {
        if (done || running.current) return
        running.current = true
        if (still) {
            if (!bowOpen) onBow()
            reveal.set(withTiming(1, { duration: 200, easing: Easing.linear }))
            ending.current = setTimeout(finish, 200)
            return
        }
        const plan = unwrapPlan(bowOpen, gone.get())
        if (plan.bow !== null) scheduleOnUI(pullBow)
        timers.current = plan.strips.map(strip => setTimeout(() => scheduleOnUI(tearOff, strip.index, strip.side, 0), strip.at))
    }
    React.useImperativeHandle(ref, () => ({ unwrap }))

    const listen = active && !done && !bowOpen
    const shaken = React.useEffectEvent(bump)
    React.useEffect(() => {
        if (!listen) return
        let off = false, sub: { remove: () => void } | undefined, state = SHAKE_REST
        void Accelerometer.isAvailableAsync().catch(() => false).then(there => {
            if (off || !there) return
            Accelerometer.setUpdateInterval(50)
            sub = Accelerometer.addListener(({ x, y, z }) => {
                const step = shakeStep(state, x, y, z, Date.now())
                state = step.state
                if (step.shaken) shaken()
            })
        })
        return () => {
            off = true
            sub?.remove()
        }
    }, [listen])

    const bowPan = usePanGesture({
        enabled: !bowOpen && !done && !still, minDistance: 5,
        onActivate: e => {
            "worklet"
            const p = parcelPoint(e.x - PAD, e.y - PAD, width), onBow = Math.abs(p.x - width / 2) < 122 * k && Math.abs(p.y - knot) < 92 * k
            grip.set(onBow ? 1 : 2)
            start.set({ x: e.translationX, y: e.translationY })
            if (!onBow) return
            base.set(bowFinger(bowX.get(), bowY.get()))
            cancelAnimation(bowX)
            cancelAnimation(bowY)
        },
        onUpdate: e => {
            "worklet"
            const dx = e.translationX - start.get().x, dy = e.translationY - start.get().y
            if (grip.get() === 2) swing.set(lean(dx))
            if (grip.get() !== 1 || bowGone.get()) return
            const x = base.get().x + dx, y = base.get().y + dy, p = bowPull(x, y)
            bowX.set(p.x)
            bowY.set(p.y)
            swing.set(lean(x) * .5)
            if (bowOpens(x, y, 0, 0)) openBow()
        },
        onDeactivate: e => {
            "worklet"
            if (grip.get() === 1 && !e.canceled && bowOpens(base.get().x + e.translationX - start.get().x, base.get().y + e.translationY - start.get().y, e.velocityX, e.velocityY)) openBow()
        },
        onFinalize: () => {
            "worklet"
            if (grip.get() === 0) return
            if (grip.get() === 1) {
                bowX.set(withSpring(0, BOW_BACK))
                bowY.set(withSpring(0, BOW_BACK))
            }
            swing.set(withSpring(0, SWING))
            grip.set(0)
        },
    })

    const paperPan = usePanGesture({
        enabled: bowOpen && !done && !still, activeOffsetX: [-6, 6], failOffsetY: [-14, 14],
        onActivate: e => {
            "worklet"
            const p = parcelPoint(e.x - PAD, e.y - PAD, width), index = stripAt(p.y, width, gone.get())
            held.set(index)
            if (index < 0) return
            const strip = strips[index], pulled = Math.min(strip.pulled.get(), width * 2)
            cancelAnimation(strip.pulled)
            touch.set(p.x)
            // a strip on its way back is caught where it is; a flat one goes where the hand goes
            if (pulled < 2) strip.side.set(e.velocityX < 0 ? -1 : 1)
            grab.set(grabAt(p.x, width, strip.side.get()))
            base.set({ x: fingerFor(pulled, grab.get()), y: 0 })
            start.set({ x: e.translationX, y: 0 })
        },
        onUpdate: e => {
            "worklet"
            const index = held.get()
            if (index < 0 || gone.get()[index]) return
            const strip = strips[index], side = strip.side.get()
            let finger = base.get().x + (e.translationX - start.get().x) * side
            if (finger < 0) {
                // back over the start: now the other edge comes loose
                const other = side === 1 ? -1 : 1
                strip.side.set(other)
                grab.set(grabAt(touch.get(), width, other))
                base.set({ x: 0, y: 0 })
                start.set({ x: e.translationX + finger * side * -1, y: 0 })
                finger = -finger
            }
            const pulled = pulledFor(finger, grab.get())
            strip.pulled.set(pulled)
            if (pulled >= width * OFF) tearOff(index, strip.side.get(), Math.max(1, e.velocityX * strip.side.get()))
        },
        onDeactivate: e => {
            "worklet"
            const index = held.get()
            if (index < 0 || gone.get()[index]) return
            const strip = strips[index], speed = e.canceled ? 0 : e.velocityX * strip.side.get()
            if (!e.canceled && tearsOff(strip.pulled.get(), speed, width)) tearOff(index, strip.side.get(), Math.max(1, speed))
        },
        onFinalize: () => {
            "worklet"
            const index = held.get()
            held.set(-1)
            if (index >= 0 && !gone.get()[index]) layBack(index)
        },
    })
    const tap = useTapGesture({ enabled: !done, runOnJS: true, maxDuration: 400, onActivate: bump })
    const gesture = useExclusiveGestures(bowPan, paperPan, tap)

    const parcelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() }, { rotate: `${GIFT.tilt + OPEN_TILT * reveal.get() + swing.get()}deg` }] }))
    const bowStyle = useAnimatedStyle(() => {
        const t = untied.get()
        return { opacity: 1 - Math.min(1, t * 5), transform: [{ translateX: width / 2 + bowX.get() }, { translateY: knot + bowY.get() + t * 60 * k }, { rotate: `${bowX.get() * .16 - t * 40}deg` }] }
    })
    // the bands are drawn after the bow, then slip off the parcel to the left and down
    const acrossStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -270 * k * Math.min(1, untied.get() * 1.7) }, { translateY: bowY.get() * .32 }] }))
    const downStyle = useAnimatedStyle(() => ({ transform: [{ translateX: bowX.get() * .32 }, { translateY: 390 * k * Math.min(1, untied.get() * 1.7) }] }))
    const tagStyle = useAnimatedStyle(() => {
        const t = Math.min(1, untied.get() * 1.8)
        return { opacity: 1 - t, transform: [{ translateX: width / 2 + bowX.get() }, { translateY: knot + bowY.get() + 70 * k * t * t }, { rotate: `${tagSwing.get() - swing.get() * .6 + 24 * t}deg` }] }
    })
    const looseStyle = useAnimatedStyle(() => {
        const t = untied.get(), p = hop(t, { x: width / 2 + bowX.get(), y: knot + bowY.get() }, loose, 16 * k)
        return { opacity: Math.min(1, t * 7), transform: [{ translateX: p.x }, { translateY: p.y }, { rotate: `${loose.turn + 30 * (1 - p.done)}deg` }, { scale: .86 + .14 * p.done }] }
    })
    const flareStyle = useAnimatedStyle(() => ({ opacity: still ? 0 : interpolate(reveal.get(), [0, .3, 1], [0, 1, 0]), transform: [{ scale: .82 + .3 * reveal.get() }] }))
    const coverStyle = useAnimatedStyle(() => ({ opacity: still ? reveal.get() : Math.min(1, reveal.get() * 2.6) }))
    const sheenStyle = useAnimatedStyle(() => ({ opacity: still || reveal.get() === 0 || reveal.get() === 1 ? 0 : 1, transform: [{ translateX: width * (-1.05 + 2.2 * reveal.get()) }, { rotate: "14deg" }] }))
    // the snow falls onto the cover while it is on its way up, so both meet
    const capStyle = useAnimatedStyle(() => {
        const t = still ? 1 : Math.min(1, Math.max(0, (reveal.get() - .2) * 3))
        return { opacity: still ? reveal.get() : Math.min(1, t * 5), transform: [{ translateY: -15 * k * (1 - t * t) }] }
    })
    const wrapStyle = useAnimatedStyle(() => ({ opacity: still ? 1 - reveal.get() : 1 }))

    const box = { width, height }, paper = { width: GIFT_PICTURES.paper.width * k, height }
    return (
        <>
            <View pointerEvents="none" style={[styles.origin, box]}>
                <Animated.View style={[styles.parcel, box, parcelStyle]}>
                    <Animated.View style={[styles.origin, box, flareStyle]}><Flare width={width} /></Animated.View>
                    {/* under the paper the cover has no glow and no snow yet, they would show around the parcel */}
                    <View style={[styles.window, box, { borderRadius: 7 * k }]}><GiftCover width={width} uri={cover} title={title} snow={false} /></View>
                    <Animated.View style={[styles.origin, box, coverStyle]}><GiftCover width={width} uri={cover} title={title} snow={false} /></Animated.View>
                    <View style={[styles.window, box, { borderRadius: 7 * k }]}><Animated.View style={[styles.origin, sheenStyle]}><Sheen width={width} /></Animated.View></View>
                    <Animated.View style={[styles.origin, box, capStyle]}><GiftCap width={width} /></Animated.View>
                    <Animated.View needsOffscreenAlphaCompositing={still} style={[styles.origin, box, wrapStyle]}>
                        {/* torn edges lie under all paper: they only show where the neighbour is gone */}
                        {STRIPS.map(i => <Window key={i} width={width} index={i} motion={strips[i]} over={14 * k}>
                            {i > 0 ? <GiftTear width={width} index={i} edge="top" /> : null}
                            {i < GIFT.strips - 1 ? <GiftTear width={width} index={i} edge="bottom" /> : null}
                        </Window>)}
                        {STRIPS.map(i => <Window key={i} width={width} index={i} motion={strips[i]}><GiftStrip width={width} index={i} /></Window>)}
                        <View style={[styles.window, paper]}>
                            <Animated.View style={[styles.origin, paper, downStyle]}><GiftRibbon width={width} axis="down" /></Animated.View>
                            <Animated.View style={[styles.origin, paper, acrossStyle]}><GiftRibbon width={width} axis="across" /></Animated.View>
                        </View>
                        {STRIPS.map(i => <Flap key={i} width={width} index={i} motion={strips[i]} />)}
                        {tag ? <Animated.View style={[styles.origin, tagStyle]}><GiftTag width={width} x={0} y={0} label={tag.label} value={tag.value} /></Animated.View> : null}
                        <Animated.View style={[styles.origin, bowStyle]}><GiftBow width={width} x={0} y={0} /></Animated.View>
                    </Animated.View>
                </Animated.View>
                <GiftSnowLip width={width} />
                <Scrap width={width} index={1} flight={scrap1} side={side1} from={from1} />
                <Scrap width={width} index={0} flight={scrap0} side={side0} from={from0} />
                <Animated.View style={[styles.origin, looseStyle]}><GiftLooseRibbon width={width} /></Animated.View>
                {hints.slice(0, slips.length).map((text, i) => <Slip key={i} width={width} index={i} text={text} flight={slips[i]} still={still} />)}
            </View>
            {/* does not lean with the parcel, so the finger's way stays the way on the screen */}
            <GestureDetector gesture={gesture}>
                <View collapsable={false} style={[styles.origin, { left: -PAD, top: -PAD, width: width + PAD * 2, height: height + PAD * 2 }]} />
            </GestureDetector>
        </>
    )
}

const styles = StyleSheet.create({
    // left stays left in Arabic: pictures, places and the finger's way are all measured from there
    root: { direction: "ltr" },
    origin: { position: "absolute", left: 0, top: 0 },
    window: { position: "absolute", left: 0, top: 0, overflow: "hidden" },
    parcel: { position: "absolute", left: 0, top: 0, transformOrigin: "50% 100%" },
})
