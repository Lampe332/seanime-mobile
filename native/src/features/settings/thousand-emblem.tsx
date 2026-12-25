import { enterEase, POP_EASE } from "@/lib/theme/motion"
import { useDrawSteps } from "@/features/settings/logic/sakura-steps"
import {
    breathAt,
    type CrownStar,
    GATHER_EASE,
    GLINTS,
    glintAt,
    LIGHT_TONES,
    NIGHT,
    type NumberPicture,
    type Scatter,
    SHIMMER,
    shimmerAt,
    SPARK_PATH,
    type StageLayout,
    starAt,
    type StarFlight,
    STARS_TIME,
    trailAt,
    VIEW,
    waveAt,
    WAVES,
} from "@/features/settings/logic/thousand-stars"
import React from "react"
import { StyleSheet, View } from "react-native"
import Animated, {
    cancelAnimation,
    Easing,
    interpolate,
    type SharedValue,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withSequence,
    withTiming,
} from "react-native-reanimated"
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg"

// geschrieben nach: eigener Entwurf (Easter Egg "Tausend Lichter")

/*
 * The number of lights with its glow and the crown of stars (thousand-stars.tsx). A wave of lights is one SVG that is drawn
 * once and then only moved, turned, scaled and faded; blown up it is out of focus, so the lights get sharp as they arrive.
 * The stars fly in small swarms, one SVG each. At rest only the glow, four waves and the three layers of sparkle change,
 * all on the one clock of the scene. Every animation starts once per opening: a new layout (turning the device) only
 * changes the places.
 * On Android an SVG is drawn anew in every frame its parents move in, and hundreds of round lights take far longer than a
 * frame. So every picture lies in a layer of its own (renderToHardwareTextureAndroid): drawn once, then only its texture
 * moves. They are drawn one per frame while the lights are still dark.
 */
const popEase = Easing.bezier(...POP_EASE)
const gatherEase = Easing.bezier(...GATHER_EASE)
/** Room around the number for its glow, in units of VIEW */
const PAD = 22

export const Emblem = React.memo(function Emblem({ label, layout, picture, scatter, stars, flights, glow, clock, still, isTablet }: {
    /** for the screen reader */
    label: string
    layout: StageLayout
    picture: NumberPicture
    scatter: Scatter[]
    stars: CrownStar[]
    flights: StarFlight[]
    /** 0 dark to 1 at the peak (thousand-stars.tsx) */
    glow: SharedValue<number>
    /** 0 to 1 again and again once everything stands (thousand-stars.ts) */
    clock: SharedValue<number>
    still: boolean
    isTablet: boolean
}) {
    // one picture per frame: the waves, the glow, the swarms, the sparkle
    const step = useDrawSteps(WAVES + 1 + flights.length + GLINTS, still)
    const pulse = useSharedValue(1)
    const flash = useSharedValue(0)
    React.useEffect(() => {
        if (still) return
        const half = STARS_TIME.pulse / 2
        pulse.set(withDelay(STARS_TIME.peak, withSequence(withTiming(1.07, { duration: half, easing: popEase }), withTiming(1, { duration: half, easing: popEase }))))
        flash.set(withDelay(STARS_TIME.peak, withTiming(1, { duration: STARS_TIME.flash, easing: Easing.out(Easing.cubic) })))
    }, [flash, pulse, still])
    const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.get() }] }))
    const flashStyle = useAnimatedStyle(() => ({
        opacity: interpolate(flash.get(), [0, 0.12, 1], [0, 0.85, 0]),
        transform: [{ scale: 0.35 + 0.95 * flash.get() }],
    }))
    const ringStyle = useAnimatedStyle(() => ({
        opacity: interpolate(flash.get(), [0, 0.1, 1], [0, 0.8, 0]),
        transform: [{ scale: 0.2 + 1.5 * flash.get() }],
    }))
    const { emblemWidth: width, emblemHeight, numberTop, numberHeight } = layout
    const middle = numberTop + numberHeight / 2
    const round = { position: "absolute", left: 0, top: middle - width / 2, width, height: width, borderRadius: width / 2 } as const
    return <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width, height: emblemHeight }}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Glow glow={glow} clock={clock} shape={picture.glow} width={width} middle={middle} numberTop={numberTop} still={still} drawn={step > WAVES} />
            {!still && <Animated.View style={[round, { experimental_backgroundImage: NIGHT.flash }, flashStyle]} />}
            {!still && <Animated.View style={[round, { borderWidth: 1.5, borderColor: "#ffe3a0" }, ringStyle]} />}
            <Animated.View style={[{ position: "absolute", left: 0, top: numberTop, width, height: numberHeight }, pulseStyle]}>
                {picture.waves.map((d, k) => <Wave key={k} index={k} d={d} size={picture.size} from={scatter[k]!} clock={clock} width={width} height={numberHeight} still={still} drawn={step > k} />)}
            </Animated.View>
            {flights.map((flight, i) => <Swarm key={i} flight={flight} still={still} isTablet={isTablet} drawn={step > WAVES + 1 + i} />)}
            {!still && Array.from({ length: GLINTS }, (_, group) => <Glint key={group} group={group} stars={stars} clock={clock} width={width} height={numberTop}
                drawn={step > WAVES + 1 + flights.length + group} />)}
        </View>
    </View>
})

/** The bloom along the digits, from wide and faint to narrow: together they fade out softly. */
const BLOOM = Array.from({ length: 18 }, (_, i) => ({ wide: 3.7 - i * 0.16, opacity: 0.01 + i * 0.0011 }))

/** The light of the number: a wide halo and a soft bloom in the shape of the digits, brighter with every wave, then breathing. */
const Glow = React.memo(function Glow({ glow, clock, shape, width, middle, numberTop, still, drawn }: {
    glow: SharedValue<number>, clock: SharedValue<number>, shape: NumberPicture["glow"], width: number, middle: number, numberTop: number, still: boolean, drawn: boolean
}) {
    const style = useAnimatedStyle(() => ({ opacity: still ? glow.get() : glow.get() * breathAt(clock.get()) }))
    const unit = width / VIEW.width
    const haloWidth = width * 1.9
    return <Animated.View style={[StyleSheet.absoluteFill, style]}>
        <View style={{ position: "absolute", left: (width - haloWidth) / 2, top: middle - width * 0.62, width: haloWidth, height: width * 1.24, experimental_backgroundImage: NIGHT.halo }} />
        {drawn && <View renderToHardwareTextureAndroid style={{ position: "absolute", left: -PAD * unit, top: numberTop - PAD * unit }}>
            <Svg width={(VIEW.width + 2 * PAD) * unit} height={(VIEW.height + 2 * PAD) * unit}
                viewBox={`${-PAD} ${-PAD} ${VIEW.width + 2 * PAD} ${VIEW.height + 2 * PAD}`}>
                {BLOOM.map(({ wide, opacity }) => <Path key={wide} d={shape.d} stroke="#ffb84c" strokeOpacity={opacity} strokeWidth={shape.thickness * wide}
                    strokeLinecap="round" strokeLinejoin="round" fill="none" />)}
            </Svg>
        </View>}
    </Animated.View>
})

/** A tenth of the lights: they come out of the dark spread over the sky and gather into the number; some waves shimmer there. */
const Wave = React.memo(function Wave({ index, d, size, from, clock, width, height, still, drawn }: {
    index: number, d: string, size: number, from: Scatter, clock: SharedValue<number>, width: number, height: number, still: boolean, drawn: boolean
}) {
    const p = useSharedValue(still ? 1 : -0.1)
    React.useEffect(() => {
        if (still) return
        p.set(withSequence(
            withTiming(0, { duration: STARS_TIME.gatherStart + index * STARS_TIME.gatherStep, easing: Easing.linear }),
            withTiming(1, { duration: STARS_TIME.gather, easing: gatherEase })))
        return () => cancelAnimation(p)
    }, [index, p, still])
    // the other waves do not listen to the clock at all, so they cost nothing once they have landed
    const turns = SHIMMER[index] ?? 0
    const shimmer = turns && !still ? clock : null
    const style = useAnimatedStyle(() => {
        const at = waveAt(from, p.get())
        return {
            opacity: shimmer ? at.opacity * shimmerAt(shimmer.get(), turns) : at.opacity,
            transform: [{ translateX: at.x }, { translateY: at.y }, { rotate: `${at.rotate}deg` }, { scale: at.scale }],
        }
    })
    return <Animated.View renderToHardwareTextureAndroid style={[StyleSheet.absoluteFill, style]}>
        {drawn && <Svg width={width} height={height} viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}>
            <Path d={d} stroke={LIGHT_TONES[index]} strokeWidth={size} strokeLinecap="round" fill="none" />
        </Svg>}
    </Animated.View>
})

/** A few neighbouring stars on their way in, each with a trail of light and its point ahead; they stay in the crown. */
const Swarm = React.memo(function Swarm({ flight, still, isTablet, drawn }: { flight: StarFlight, still: boolean, isTablet: boolean, drawn: boolean }) {
    const p = useSharedValue(still ? 1 : 0)
    const { delay, flight: duration } = flight
    React.useEffect(() => {
        if (still) return
        p.set(withDelay(delay, withTiming(1, { duration, easing: Easing.bezier(...enterEase(isTablet)) })))
        return () => cancelAnimation(p)
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening: a new layout must not restart the flight
    }, [])
    const { fromX, fromY, stars } = flight
    const style = useAnimatedStyle(() => {
        const at = starAt({ fromX, fromY }, p.get())
        return { opacity: at.opacity, transform: [{ translateX: at.x }, { translateY: at.y }, { rotate: `${at.rotate}deg` }, { scale: at.scale }] }
    })
    const trail = useAnimatedStyle(() => ({ opacity: trailAt(p.get()) }))
    const halfWidth = Math.max(...stars.map(star => Math.abs(star.x - flight.x) + star.size * HALO))
    const halfHeight = Math.max(...stars.map(star => Math.abs(star.y - flight.y) + star.size * HALO))
    const left = flight.x - halfWidth
    const top = flight.y - halfHeight
    return <Animated.View style={[{ position: "absolute", left, top, width: halfWidth * 2, height: halfHeight * 2 }, style]}>
        {!still && <Animated.View style={[StyleSheet.absoluteFill, trail]}>
            {stars.map((star, i) => {
                const wide = Math.max(1.5, star.size * 0.16)
                return <View key={i} style={{
                    position: "absolute", left: star.x - left - wide / 2, top: star.y - top, width: wide, height: star.size * 9, borderRadius: wide / 2,
                    experimental_backgroundImage: NIGHT.trail,
                }} />
            })}
        </Animated.View>}
        {/* the trails reach out of the box, so only the stars lie in the layer */}
        {drawn && <View renderToHardwareTextureAndroid style={StyleSheet.absoluteFill}><Svg width={halfWidth * 2} height={halfHeight * 2} viewBox={`${left} ${top} ${halfWidth * 2} ${halfHeight * 2}`}>
            <StarLight id="thousand-star" />
            {stars.map((star, i) => <React.Fragment key={i}>
                <Circle cx={star.x} cy={star.y} r={star.size * HALO} fill="url(#thousand-star)" />
                <Path d={SPARK_PATH} fill={star.color} transform={sparkAt(star, 1)} />
                <Path d={SPARK_PATH} fill="#fffdf5" transform={sparkAt(star, 0.5)} />
            </React.Fragment>)}
        </Svg></View>}
    </Animated.View>
})

/** The halo around a star reaches this many star sizes from its middle. */
const HALO = 1.3
const GLINT_HALO = 1.1
/** The spark (viewBox 0 0 24 24) in the middle of a star, `part` of its size. */
const sparkAt = ({ x, y, size }: CrownStar, part: number) => `translate(${x - size * part / 2} ${y - size * part / 2}) scale(${size * part / 24})`

function StarLight({ id }: { id: string }) {
    return <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#ffd98a" stopOpacity={0.55} />
            <Stop offset="0.4" stopColor="#ffc04a" stopOpacity={0.16} />
            <Stop offset="1" stopColor="#ffc04a" stopOpacity={0} />
        </RadialGradient>
    </Defs>
}

/** Sparkle over the finished crown: every sixth star flares up for a moment, then the next group. One layer per group. */
const Glint = React.memo(function Glint({ group, stars, clock, width, height, drawn }: {
    group: number, stars: CrownStar[], clock: SharedValue<number>, width: number, height: number, drawn: boolean
}) {
    const style = useAnimatedStyle(() => ({ opacity: glintAt(clock.get(), group) }))
    // the light of the outer stars reaches beyond the emblem
    const room = Math.max(...stars.map(star => star.size)) * GLINT_HALO
    const box = { width: width + 2 * room, height: height + 2 * room }
    return <Animated.View renderToHardwareTextureAndroid style={[{ position: "absolute", left: -room, top: -room, ...box }, style]}>
        {drawn && <Svg {...box} viewBox={`${-room} ${-room} ${box.width} ${box.height}`}>
            <StarLight id="thousand-glint" />
            {stars.filter((_, i) => i % (GLINTS * 2) === group * 2).map((star, i) => <React.Fragment key={i}>
                <Circle cx={star.x} cy={star.y} r={star.size * GLINT_HALO} fill="url(#thousand-glint)" />
                {/* gold at the edge: half faded over the night, white alone turns grey */}
                <Path d={SPARK_PATH} fill="#ffcf5c" transform={sparkAt(star, 1.35)} />
                <Path d={SPARK_PATH} fill="#fffdf5" transform={sparkAt(star, 1.05)} />
            </React.Fragment>)}
        </Svg>}
    </Animated.View>
})
