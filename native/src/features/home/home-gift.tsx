// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")
import { Image } from "expo-image"
import { useAtomValue } from "jotai"
import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { GestureDetector, usePanGesture } from "react-native-gesture-handler"
import Animated, {
    Easing, ReduceMotion, type SharedValue, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming,
} from "react-native-reanimated"
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Mask, Path, RadialGradient, Rect, Stop } from "react-native-svg"
import { scheduleOnRN } from "react-native-worklets"
import { PageFocusContext } from "@/components/ui/core/page-focus"
import { useAppLanguage, useTr } from "@/lib/language/app-language"
import { haptic } from "@/lib/device/feedback"
import { useRouter } from "@/lib/nav/navigation"
import { introOverAtom } from "@/lib/start-intro/start-intro-setting"
import { usePalette } from "@/lib/theme/appearance"
import { homeTapAtom } from "@/lib/theme/first-snow"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { HOME_GIFT, HOME_PICTURE } from "@/lib/winter/gift-shapes"
import { FALL_MS, FALL_TOTAL_MS, fallPose, fallWait, glide, homeGiftShows, type HomeGiftSpot, homeGiftSpot, isSentAway } from "@/lib/winter/home-gift-place"
import { BLANKET_INK, type BlanketInk, POWDER_HEIGHT, powderPose, snowPowder, STIR_MS } from "@/lib/winter/snow-shapes"
import { isFirstSnow, winterSeenAtom } from "@/lib/winter/winter-season"
import { GiftHomeCover, GiftHomeParcel } from "@/features/gift/gift-art"
import { type GiftNow, useGift } from "@/features/gift/logic/use-gift"
import { type SnowPlace, useSnowPlace } from "./home-winter"

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1)
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1)
const STILL = ReduceMotion.Never

const { width: WIDTH, height: HEIGHT } = HOME_PICTURE
const SNOW = require("../../../assets/images/gift/home-snow.webp")

/** While it falls the picture is in two pieces: the parcel over the snow, and the snow around its foot */
const FOOT = 34
/** The parcel without its hill, cut along its own slanted sides (dp from its middle): a frame turned like it, the picture in it turned back */
const PIECES = [[-45, 45, -66, 9], [-32, 32.5, 8, 35]].map(([left, right, top, bottom]) => {
    const angle = HOME_GIFT.tilt * Math.PI / 180, sin = Math.sin(angle), cos = Math.cos(angle)
    const width = right - left, height = bottom - top, cx = (left + right) / 2, cy = (top + bottom) / 2
    const x = HOME_PICTURE.giftX + cx * cos - cy * sin, y = HOME_PICTURE.giftY + cx * sin + cy * cos
    const dx = WIDTH / 2 - x, dy = HEIGHT / 2 - y
    return {
        frame: { left: x - width / 2, top: y - height / 2, width, height, transform: [{ rotate: `${HOME_GIFT.tilt}deg` }] },
        picture: { left: width / 2 + dx * cos + dy * sin - WIDTH / 2, top: height / 2 - dx * sin + dy * cos - HEIGHT / 2, transform: [{ rotate: `${-HOME_GIFT.tilt}deg` }] },
    }
})
const DUST_WIDTH = 176

/** The gift of the season in the snow on Home (December 24 to January 6): a parcel, once unwrapped its cover. Opens /gift. */
export function HomeGift({ scroll }: { scroll: SharedValue<number> }): React.ReactNode {
    const gift = useGift()
    const place = useSnowPlace()
    const { isTablet, window } = useTabletLayout()
    if (!gift || !place) return null
    // turned sideways it is gone at once, the page is another one
    if (!homeGiftShows({ lies: true, isTablet, window })) return null
    return <GiftInSnow key={gift.seasonId} gift={gift} place={place} scroll={scroll} />
}

function GiftInSnow({ gift, place, scroll }: { gift: GiftNow, place: SnowPlace, scroll: SharedValue<number> }) {
    const t = useTr()
    const router = useRouter()
    const atLeft = useAppLanguage() === "ar"
    const still = useMotionMode() === "reduced"
    const inFront = React.useContext(PageFocusContext)
    const introOver = useAtomValue(introOverAtom)
    const seen = useAtomValue(winterSeenAtom)
    const ink = BLANKET_INK[usePalette().mode]
    const { lies } = place
    const open = gift.phase === "open"

    const [pageWidth, setPageWidth] = React.useState(0)
    const spot = homeGiftSpot(place, pageWidth, atLeft)
    const [away, setAway] = React.useState(false)
    const [falling, setFalling] = React.useState(false)
    const stands = gift.landed || open || still

    const shown = useSharedValue(0)
    React.useEffect(() => {
        const to = lies ? 1 : 0
        // with the blanket: its times (home-winter.tsx)
        shown.set(still ? to : withDelay(lies ? 120 : 0, withTiming(to, { duration: lies ? 240 : 140, easing: EASE_OUT, reduceMotion: STILL }), STILL))
    }, [lies, still, shown])

    // the first time: it falls once Home stands still, after the first snow's greeting
    const first = isFirstSnow(String(place.seed), seen)
    const greeting = React.useRef<{ first: boolean, from: number | null }>({ first, from: null })
    React.useEffect(() => {
        const was = greeting.current
        greeting.current = { first, from: was.first && !first ? Date.now() : was.from }
    }, [first])

    const clock = useSharedValue(0)
    const land = React.useEffectEvent(() => gift.land())
    const touchDown = React.useEffectEvent(() => {
        if (lies && inFront) haptic("tick")
        gift.land()
    })
    const fall = React.useEffectEvent(() => {
        const down = () => touchDown(), over = () => setFalling(false)
        setFalling(true)
        clock.set(0)
        clock.set(withSequence(
            withTiming(FALL_MS, { duration: FALL_MS, easing: Easing.linear, reduceMotion: STILL }, finished => {
                "worklet"
                if (finished) scheduleOnRN(down)
            }),
            withTiming(FALL_TOTAL_MS, { duration: FALL_TOTAL_MS - FALL_MS, easing: Easing.linear, reduceMotion: STILL }, finished => {
                "worklet"
                if (finished) scheduleOnRN(over)
            }),
        ))
    })
    const ready = !stands && !falling && lies && inFront && introOver && !away && !!spot
    React.useEffect(() => {
        if (!ready) return
        const wait = fallWait({ first, greetingFrom: greeting.current.from, now: Date.now() })
        if (wait === null) return
        const timer = setTimeout(fall, wait)
        return () => clearTimeout(timer)
    }, [ready, first])

    // standing there without a fall counts as arrived too, and the cover is there before the page opens
    const arrived = still && !gift.landed && lies && inFront
    React.useEffect(() => {
        if (arrived) land()
    }, [arrived])
    const [broken, setBroken] = React.useState<string | null>(null)
    const { cover } = gift
    React.useEffect(() => {
        if (!stands || !cover) return
        let on = true
        void Image.prefetch(cover).then(loaded => {
            if (on && !loaded) setBroken(cover)
        }, () => {
            if (on) setBroken(cover)
        })
        return () => {
            on = false
        }
    }, [stands, cover])

    // a tap on Home's entry stirs the snow up: the gift goes down with it and is tossed a little
    const pressed = useSharedValue(0)
    const stretch = useSharedValue(1)
    const taps = useAtomValue(homeTapAtom)
    const answered = React.useRef(taps)
    const onHomeTap = React.useEffectEvent(() => {
        if (!lies || !inFront || still) return
        const to = (value: number, duration: number, easing = EASE_IN_OUT) => withTiming(value, { duration, easing, reduceMotion: STILL })
        pressed.set(withSequence(to(1, 150, EASE_OUT), to(0, STIR_MS - 150)))
        stretch.set(withSequence(to(0.93, 150, EASE_OUT), to(1.045, 230), to(0.99, 240), to(1, STIR_MS - 620)))
    })
    React.useEffect(() => {
        if (taps === answered.current) return
        answered.current = taps
        onHomeTap()
    }, [taps])

    const hide = (gone: boolean) => setAway(gone)
    useAnimatedReaction(() => glide(scroll.get()) > 0.5, (gone, was) => {
        if (gone !== !!was) scheduleOnRN(hide, gone)
    })

    const drag = useSharedValue(0)
    const touched = useSharedValue(0)
    const dismiss = () => gift.dismiss()
    const pan = usePanGesture({
        enabled: lies && !away && !falling,
        // sideways only, and later than a tap's little slip
        activeOffsetX: [-10, 10],
        failOffsetY: [-14, 14],
        onUpdate: event => {
            "worklet"
            drag.set(event.translationX)
        },
        onDeactivate: event => {
            "worklet"
            const x = drag.get()
            if (event.canceled || !isSentAway(x, event.velocityX)) {
                drag.set(withSpring(0, { duration: 420, dampingRatio: 0.78, velocity: event.canceled ? 0 : event.velocityX, reduceMotion: STILL }))
                return
            }
            const end = Math.sign(x) * (Math.abs(x) + 190)
            drag.set(withTiming(end, { duration: 220, easing: EASE_OUT, reduceMotion: STILL }, finished => {
                "worklet"
                if (finished) scheduleOnRN(dismiss)
            }))
        },
    })

    const snowUnder = spot?.snow ?? 0
    const layer = useAnimatedStyle(() => ({ opacity: shown.get() }))
    const moving = useAnimatedStyle(() => {
        const x = drag.get(), down = glide(scroll.get()) * (HEIGHT + 6) + 0.4 * pressed.get() * snowUnder
        return {
            opacity: 1 - Math.min(1, Math.max(0, Math.abs(x) - 40) / 150),
            transform: [{ translateX: x }, { translateY: down }, { scaleX: 1 + (1 - stretch.get()) * 0.4 }, { scaleY: stretch.get() * (1 - 0.03 * touched.get()) }],
        }
    })
    const press = (to: number) => touched.set(withTiming(to, { duration: 120, easing: EASE_OUT, reduceMotion: STILL }))
    const picture = open ? <GiftHomeCover uri={cover === broken ? null : cover} title={gift.title} /> : <GiftHomeParcel />
    const reachable = lies && !away

    return (
        <Animated.View pointerEvents="box-none" style={[styles.page, { bottom: place.bottom }, layer]} onLayout={event => setPageWidth(event.nativeEvent.layout.width)}
            accessibilityElementsHidden={!reachable} importantForAccessibility={reachable ? "auto" : "no-hide-descendants"}>
            {spot && (stands || falling) && <>
                <Animated.View pointerEvents={reachable ? "box-none" : "none"} style={[styles.gift, { left: spot.x - WIDTH / 2 }, moving]}>
                    {falling ? <FallingParcel clock={clock} /> : picture}
                    <GestureDetector gesture={pan}>
                        <Animated.View style={styles.touch}>
                            <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={open ? gift.title : t("Gift", "Geschenk")}
                                accessibilityActions={[{ name: "dismiss", label: t("Put away until next winter", "Bis nächsten Winter weglegen") }]}
                                onAccessibilityAction={event => {
                                    if (event.nativeEvent.actionName === "dismiss") dismiss()
                                }}
                                onPressIn={() => press(1)} onPressOut={() => press(0)} onPress={() => router.push("/gift")} />
                        </Animated.View>
                    </GestureDetector>
                </Animated.View>
                {falling && <LandingDust clock={clock} x={spot.x} seed={place.seed} color={ink.powder} />}
                <SnowInFront spot={spot} left={place.left} ink={ink} pressed={pressed} />
            </>}
        </Animated.View>
    )
}

/** The parcel on its way down, and the snow that closes around its foot as it goes in */
function FallingParcel({ clock }: { clock: SharedValue<number> }) {
    const parcel = useAnimatedStyle(() => {
        const { y, opacity, squash } = fallPose(clock.get())
        return { opacity, transform: [{ translateY: y }, { scaleY: squash }] }
    })
    const hill = useAnimatedStyle(() => {
        const up = fallPose(clock.get()).hill
        return { opacity: Math.min(1, up * 3), transform: [{ scaleY: up }] }
    })
    return <>
        <Animated.View style={[styles.over, parcel]}>
            {PIECES.map(({ frame, picture }, i) => <View key={i} style={[styles.piece, frame]}><GiftHomeParcel style={[styles.turned, picture]} /></View>)}
        </Animated.View>
        <Animated.View style={[styles.foot, hill]}><Image source={SNOW} style={styles.footPicture} /></Animated.View>
    </>
}

/** The snow it throws up as it lands */
function LandingDust({ clock, x, seed, color }: { clock: SharedValue<number>, x: number, seed: number, color: string }) {
    const [{ rise, drift, delay, dots, dust, puffs }] = React.useState(() => snowPowder(DUST_WIDTH, 1, seed)[0])
    const style = useAnimatedStyle(() => {
        const pose = powderPose({ rise, drift, delay }, fallPose(clock.get()).dust)
        return { opacity: pose.opacity, transform: [{ translateX: pose.x }, { translateY: pose.y }] }
    })
    return (
        <Animated.View pointerEvents="none" style={[styles.dust, { left: x - DUST_WIDTH / 2 }, style]}>
            <Svg width={DUST_WIDTH} height={POWDER_HEIGHT}>
                <Defs>
                    <RadialGradient id="giftDust" cx="50%" cy="50%" r="50%">
                        <Stop offset="0" stopColor={color} stopOpacity={0.75} />
                        <Stop offset="0.5" stopColor={color} stopOpacity={0.3} />
                        <Stop offset="1" stopColor={color} stopOpacity={0} />
                    </RadialGradient>
                </Defs>
                {puffs.map((puff, i) => <Ellipse key={i} cx={puff.x} cy={puff.y} rx={puff.r} ry={puff.r * 0.36} fill="url(#giftDust)" fillOpacity={puff.opacity} />)}
                <Path d={dust} stroke={color} strokeOpacity={0.8} strokeWidth={0.9} strokeLinecap="round" fill="none" />
                {dots.map((dot, i) => <Circle key={i} cx={dot.x} cy={dot.y} r={dot.r} fill={color} fillOpacity={dot.opacity} />)}
            </Svg>
        </Animated.View>
    )
}

/**
 * The blanket's own snow once more, in front of the hill: all of it at the hill's two feet, in between it thins out towards
 * its surface. So the hill comes out of the drift instead of standing on it with an edge. It lies exactly over the blanket
 * and moves with it.
 */
function SnowInFront({ spot: { x, snow, blanket }, left, ink, pressed }: { spot: HomeGiftSpot, left: number, ink: BlanketInk, pressed: SharedValue<number> }) {
    const { height, body, folds, grain } = blanket
    const from = x - left - WIDTH / 2, surface = height - snow
    const area = { x: from, y: 0, width: WIDTH, height }
    const style = useAnimatedStyle(() => ({ transform: [{ scaleY: 1 - 0.4 * pressed.get() }] }))
    return (
        <Animated.View pointerEvents="none" style={[styles.front, { left: x - WIDTH / 2 }, style]}>
            <Svg width={WIDTH} height={height} viewBox={`${from} 0 ${WIDTH} ${height}`}>
                <Defs>
                    <LinearGradient id="giftFeet" gradientUnits="userSpaceOnUse" x1={from} y1={0} x2={from + WIDTH} y2={0}>
                        <Stop offset="0" stopColor="#ffffff" stopOpacity={1} />
                        <Stop offset="0.06" stopColor="#ffffff" stopOpacity={1} />
                        <Stop offset="0.17" stopColor="#ffffff" stopOpacity={0.6} />
                        <Stop offset="0.32" stopColor="#ffffff" stopOpacity={0} />
                        <Stop offset="0.68" stopColor="#ffffff" stopOpacity={0} />
                        <Stop offset="0.83" stopColor="#ffffff" stopOpacity={0.6} />
                        <Stop offset="0.94" stopColor="#ffffff" stopOpacity={1} />
                        <Stop offset="1" stopColor="#ffffff" stopOpacity={1} />
                    </LinearGradient>
                    <LinearGradient id="giftDeep" gradientUnits="userSpaceOnUse" x1={0} y1={surface} x2={0} y2={height}>
                        <Stop offset="0" stopColor="#ffffff" stopOpacity={0} />
                        <Stop offset="0.3" stopColor="#ffffff" stopOpacity={0.3} />
                        <Stop offset="0.75" stopColor="#ffffff" stopOpacity={0.92} />
                        <Stop offset="1" stopColor="#ffffff" stopOpacity={1} />
                    </LinearGradient>
                    <LinearGradient id="giftFoot" gradientUnits="userSpaceOnUse" x1={0} y1={height - 4} x2={0} y2={height}>
                        <Stop offset="0" stopColor={ink.foot} stopOpacity={0} />
                        <Stop offset="1" stopColor={ink.foot} stopOpacity={0.55} />
                    </LinearGradient>
                    <Mask id="giftDrift" maskUnits="userSpaceOnUse" {...area}>
                        <Rect {...area} fill="url(#giftFeet)" />
                        <Rect {...area} fill="url(#giftDeep)" />
                    </Mask>
                </Defs>
                <G mask="url(#giftDrift)">
                    <Path d={body} fill={ink.light} />
                    {folds.map((fold, i) => <Path key={i} d={fold} fill={ink.shade} fillOpacity={ink.shadeOpacity} />)}
                    <Path d={body} fill="url(#giftFoot)" />
                    <Path d={grain} stroke="#ffffff" strokeOpacity={0.6} strokeWidth={0.55} strokeLinecap="round" fill="none" />
                </G>
            </Svg>
        </Animated.View>
    )
}

const styles = StyleSheet.create({
    // cut off at the bar's top edge: what goes down there goes into the snow
    page: { position: "absolute", left: 0, right: 0, top: 0, overflow: "hidden" },
    gift: { position: "absolute", bottom: 0, width: WIDTH, height: HEIGHT, transformOrigin: "bottom" },
    // the parcel itself, not its hill
    touch: { position: "absolute", left: 20, top: 20, width: 70, height: 100 },
    over: { position: "absolute", left: 0, top: 0, width: WIDTH, height: HEIGHT, transformOrigin: "bottom" },
    piece: { position: "absolute", overflow: "hidden" },
    turned: { position: "absolute" },
    foot: { position: "absolute", left: 0, bottom: 0, width: WIDTH, height: FOOT, overflow: "hidden", transformOrigin: "bottom" },
    footPicture: { position: "absolute", left: 0, bottom: 0, width: WIDTH, height: HEIGHT },
    dust: { position: "absolute", bottom: 4 },
    front: { position: "absolute", bottom: 0, transformOrigin: "bottom" },
})
