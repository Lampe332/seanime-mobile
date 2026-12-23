// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")
/*
 * The look of the special, no gestures, no state, no motion. Pictures: assets/images/gift, made by render-gift.py there.
 *
 * `width` is always the width of the PARCEL (250 on phones, see giftWidth), never that of the part. Every part is placed absolutely:
 * `x` and `y` say where its point lies, in dp, measured from the upper left corner of the parcel. Unless noted both default to the
 * right place on the parcel, so <View style={{ width, height: giftHeight(width) }}> with the parts inside is a finished parcel.
 *
 * part                  dp at width 250   point (x, y)                              layers
 * GiftBackdrop          whole screen      foot: height of the parcel's lower edge   2 (sky, ground). Behind everything, does not move
 * GiftSnowLip           330 x 85          middle of the parcel's lower edge         1. In front of parcel or cover, never tilts with it
 * GiftStrip             257 x 93.75       index 0 to 3 from above                   1. A window on the paper, neighbours meet gapless
 * GiftTear              257 x 18          the line where paper is left; edge="top"  1. Over the paper that stays, when the strip above
 *                                         or "bottom" of the paper that stays          (top) or below (bottom) is gone
 * GiftFlap              270 x 120         pulled: finger to edge in dp, 0 to 500    2. Paper folded back. Cut the strip off at pulled / 2
 *   GiftFlapSheet       270 x 120         left: see peel().sheet                    for motion: move these two with peel() instead of
 *   GiftFold            44 x 120          left: see peel().roll                     drawing GiftFlap again. The window cuts at peel().fold
 * GiftRibbon            the two bands     axis="across" at the knot or "down"       2 each (colour, light)
 * GiftBow               236 x 188         the knot                                  2
 * GiftLooseRibbon       220 x 116         middle, lying in the snow                 2
 * GiftTag               184 x 186         where the thread leaves the knot          1 and two lines of text. Turn it around this point
 * GiftSlip              text + 28, 34     middle of its lower edge                  1 and the text
 * GiftScrap             150 x 94          middle, lying in the snow; back = the     1
 *                                         white side up
 * GiftCover             250 x 375         upper left corner                         3 (glow, cover, light). snow adds GiftCap
 * GiftCap               290 x 66          upper left corner of what it lies on      1
 * GiftHomeParcel        112 x 132         `width` 58 is the parcel in it. Takes     3 (picture, ribbon colour, ribbon light)
 * GiftHomeCover         112 x 132         its own size, stands on its lower edge    2 (cover, snow in front)
 *
 * Order on the screen: backdrop, scraps and loose ribbon, parcel (strips, tears, flap, bands, tag, bow), lip.
 * Tilt the parcel by GIFT.tilt degrees; the lip hides its lower 12 dp.
 */
import { Image } from "expo-image"
import React from "react"
import { PixelRatio, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Svg, { Circle, Defs, Ellipse, RadialGradient, Stop } from "react-native-svg"
import { Text } from "@/components/ui/text/text"
import { usePalette } from "@/lib/theme/appearance"
import { accentRgba, toHex, type Palette } from "@/lib/theme/palette"
import { GIFT, GIFT_PICTURES, giftHeight, HOME_GIFT, HOME_PICTURE, peel, placePicture, silk, stripBounds, TAG_TEXT, type GiftPicture } from "@/lib/winter/gift-shapes"

const PAPER = require("../../../../assets/images/gift/paper.webp")
const TEAR = require("../../../../assets/images/gift/tear.webp")
const FLAP = require("../../../../assets/images/gift/flap.webp")
const FOLD = require("../../../../assets/images/gift/fold.webp")
const BAND_ACROSS = [require("../../../../assets/images/gift/band-h-tint.webp"), require("../../../../assets/images/gift/band-h-shade.webp")]
const BAND_DOWN = [require("../../../../assets/images/gift/band-v-tint.webp"), require("../../../../assets/images/gift/band-v-shade.webp")]
const BOW = [require("../../../../assets/images/gift/bow-tint.webp"), require("../../../../assets/images/gift/bow-shade.webp")]
const LOOSE = [require("../../../../assets/images/gift/loose-tint.webp"), require("../../../../assets/images/gift/loose-shade.webp")]
const TAG = require("../../../../assets/images/gift/tag.webp")
const SLIP = require("../../../../assets/images/gift/slip.webp")
const SCRAP_FRONT = require("../../../../assets/images/gift/scrap-1.webp")
const SCRAP_BACK = require("../../../../assets/images/gift/scrap-2.webp")
const CAP = require("../../../../assets/images/gift/cap.webp")
const GROUND = { dark: require("../../../../assets/images/gift/ground-dark.webp"), light: require("../../../../assets/images/gift/ground-light.webp") }
const LIP = { dark: require("../../../../assets/images/gift/lip-dark.webp"), light: require("../../../../assets/images/gift/lip-light.webp") }
const HOME_PARCEL = require("../../../../assets/images/gift/home-parcel.webp")
const HOME_RIBBON = [require("../../../../assets/images/gift/home-ribbon-tint.webp"), require("../../../../assets/images/gift/home-ribbon-shade.webp")]
const HOME_SNOW = require("../../../../assets/images/gift/home-snow.webp")

type Part = { width: number, x?: number, y?: number, style?: StyleProp<ViewStyle> }
type Frame = { left: number, top: number, width: number, height: number }

/** The ribbon in the accent colour. The ramp runs backwards in light mode, the silk stays the same. */
function ribbonColor(palette: Palette) {
    return silk(palette.ramp[palette.mode === "light" ? 600 : 400], palette.ramp[500])
}

function Picture({ source, frame, tint }: { source: number, frame?: Frame, tint?: string }) {
    return <Image source={source} contentFit="fill" tintColor={tint} style={frame ? [styles.part, frame] : StyleSheet.absoluteFill} />
}

/** A part of silk: its shape in the accent colour, light, folds and shadow over it */
function Silk({ sources, frame, style }: { sources: number[], frame: Frame, style?: StyleProp<ViewStyle> }) {
    const palette = usePalette()
    return (
        <View pointerEvents="none" style={[styles.part, frame, style]}>
            <Picture source={sources[0]} tint={ribbonColor(palette)} />
            <Picture source={sources[1]} />
        </View>
    )
}

function Single({ name, source, width, x = 0, y = 0, style }: Part & { name: GiftPicture, source: number }) {
    return <View pointerEvents="none" style={[styles.part, placePicture(name, width, x, y), style]}><Picture source={source} /></View>
}

// x, y as shares of the sky, radius in dp, brightness. Few, and none behind the parcel's edge.
const STARS = [[.09, .19, .9, .55], [.17, .43, .6, .35], [.24, .08, .7, .4], [.38, .15, .5, .3], [.47, .05, .9, .5], [.58, .22, .6, .35], [.66, .10, .7, .45], [.79, .27, .9, .5], [.86, .06, .6, .35], [.93, .39, .8, .45], [.05, .66, .6, .3], [.95, .71, .6, .3], [.12, .84, .5, .25]]

/** Night sky with the moon out of the picture at the upper left, and the snow the parcel lies in. `width`, `height`: the screen. */
export function GiftBackdrop({ width, height, foot, giftWidth }: { width: number, height: number, foot: number, giftWidth: number }) {
    const palette = usePalette(), light = palette.mode === "light"
    const ground = placePicture("ground", giftWidth, width / 2, foot)
    const sky = foot - 40
    const top = accentRgba(light ? .20 : palette.amoled ? .10 : .20, palette), low = accentRgba(light ? .07 : palette.amoled ? .05 : .13, palette)
    return (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden", backgroundColor: palette.js.background }]}>
            <View style={[styles.part, { left: 0, top: 0, width, height: foot + 120, experimental_backgroundImage: `linear-gradient(180deg, ${top} 0%, ${low} 62%, ${low} 80%, ${accentRgba(0, palette)} 100%)` }]} />
            <Svg width={width} height={foot + 60} style={styles.part}>
                <Defs>
                    <RadialGradient id="gift-moon" cx="50%" cy="50%" rx="50%" ry="50%">
                        <Stop offset="0" stopColor={light ? "#ffffff" : "#b9d2ff"} stopOpacity={light ? .85 : palette.amoled ? .16 : .25} />
                        <Stop offset="0.45" stopColor={light ? "#ffffff" : "#9dbcf5"} stopOpacity={light ? .34 : .08} />
                        <Stop offset="1" stopColor={light ? "#ffffff" : "#8fb0ee"} stopOpacity={0} />
                    </RadialGradient>
                </Defs>
                <Ellipse cx={width * .08} cy={-20} rx={width * .95} ry={foot * .85} fill="url(#gift-moon)" />
                {light ? null : STARS.map(([x, y, r, a]) => <Circle key={x} cx={x * width} cy={y * sky} r={r} fill="#e6edff" fillOpacity={a} />)}
            </Svg>
            <Ground source={GROUND[palette.mode]} frame={ground} width={width} />
        </View>
    )
}

/** The share of the ground on either side of its middle. The middle has a gap for the parcel and always keeps its size. */
const GROUND_SIDE = .3

/** The ground over the whole width: on a wider screen only its two sides are stretched, else the gap would show beside the parcel. */
function Ground({ source, frame, width }: { source: number, frame: Frame, width: number }) {
    if (width <= frame.width) return <Picture source={source} frame={frame} />
    const round = (dp: number) => PixelRatio.roundToNearestPixel(dp)
    const from = round(frame.left + frame.width * GROUND_SIDE), to = round(frame.left + frame.width * (1 - GROUND_SIDE))
    const slice = (left: number, right: number, stretch: number, start: number) => (
        <View style={[styles.part, { left, top: frame.top, width: right - left, height: frame.height, overflow: "hidden" }]}>
            <Picture source={source} frame={{ left: -frame.width * stretch * start, top: 0, width: frame.width * stretch, height: frame.height }} />
        </View>
    )
    return <>
        {slice(0, from, from / (frame.width * GROUND_SIDE), 0)}
        {slice(to, width, (width - to) / (frame.width * GROUND_SIDE), 1 - GROUND_SIDE)}
        {slice(from, to, 1, GROUND_SIDE)}
    </>
}

/** The snow before the lower edge. Parcel and cover sink into it. */
export function GiftSnowLip({ width, x = width / 2, y = giftHeight(width), style }: Part) {
    const palette = usePalette()
    return <Single name="lip" source={LIP[palette.mode]} width={width} x={x} y={y} style={style} />
}

/** One of the four strips of the wrapped front, with its piece of the right side */
export function GiftStrip({ width, index, style }: { width: number, index: number, style?: StyleProp<ViewStyle> }) {
    const { top, height } = stripBounds(index, width, PixelRatio.get())
    const paper = placePicture("paper", width, 0, -top), under = index < GIFT.strips - 1 ? 1 : 0   // reaches below its neighbour: a tilted edge would shine through
    return (
        <View pointerEvents="none" style={[styles.part, { left: 0, top, width: paper.width, height: height + under, overflow: "hidden" }, style]}>
            <Picture source={PAPER} frame={paper} />
        </View>
    )
}

/** White fibre along a torn edge. index: the strip that is still there. */
export function GiftTear({ width, index, edge, style }: { width: number, index: number, edge: "top" | "bottom", style?: StyleProp<ViewStyle> }) {
    const s = stripBounds(index, width, PixelRatio.get()), p = GIFT_PICTURES.tear, k = width / GIFT.width
    const frame = placePicture("tear", width, 0, edge === "top" ? s.top : s.top + s.height - (p.height - 2 * p.y) * k)
    return <View pointerEvents="none" style={[styles.part, frame, edge === "bottom" ? styles.upsideDown : null, style]}><Picture source={TEAR} /></View>
}

/** The white back of a strip. Its loose end is on the right. */
export function GiftFlapSheet({ width, left = 0 }: { width: number, left?: number }) {
    return <Picture source={FLAP} frame={{ ...placePicture("flap", width), left, top: 0 }} />
}

/** The round fold where the paper turns over */
export function GiftFold({ width, left = 0 }: { width: number, left?: number }) {
    return <Picture source={FOLD} frame={{ ...placePicture("fold", width), left, top: 0 }} />
}

/** A strip that is being pulled off, lying back on itself. from: the side the finger started at. */
export function GiftFlap({ width, index, pulled, from = "left", style }: { width: number, index: number, pulled: number, from?: "left" | "right", style?: StyleProp<ViewStyle> }) {
    const { top } = stripBounds(index, width, PixelRatio.get()), k = width / GIFT.width
    const p = peel(pulled, width), high = GIFT_PICTURES.flap.height * k
    return (
        <View pointerEvents="none" style={[styles.part, { left: 0, top: top - GIFT_PICTURES.flap.y * k, width, height: high }, from === "right" ? styles.mirrored : null, style]}>
            <View style={[styles.part, { left: p.fold, top: 0, width: GIFT_PICTURES.flap.width * k, height: high, overflow: "hidden" }]}>
                <GiftFlapSheet width={width} left={p.sheet - p.fold} />
            </View>
            <GiftFold width={width} left={p.roll} />
        </View>
    )
}

/** One of the two bands round the parcel */
export function GiftRibbon({ width, axis, style }: { width: number, axis: "across" | "down", style?: StyleProp<ViewStyle> }) {
    return axis === "across"
        ? <Silk sources={BAND_ACROSS} frame={placePicture("bandAcross", width, 0, GIFT.knot * width / GIFT.width)} style={style} />
        : <Silk sources={BAND_DOWN} frame={placePicture("bandDown", width, width / 2, 0)} style={style} />
}

export function GiftBow({ width, x = width / 2, y = GIFT.knot * width / GIFT.width, style }: Part) {
    return <Silk sources={BOW} frame={placePicture("bow", width, x, y)} style={style} />
}

/** The opened ribbon, lying softly in the snow */
export function GiftLooseRibbon({ width, x = 0, y = 0, style }: Part) {
    return <Silk sources={LOOSE} frame={placePicture("loose", width, x, y)} style={style} />
}

/** A tag of thick card on a thread: a quiet first line, the value large below it */
export function GiftTag({ width, x = width / 2, y = GIFT.knot * width / GIFT.width, label, value, style }: Part & { label: string, value: string }) {
    const k = width / GIFT.width, t = TAG_TEXT
    return (
        <View pointerEvents="none" style={[styles.part, placePicture("tag", width, x, y), style]}>
            <Picture source={TAG} />
            <View style={[styles.part, styles.middle, { left: (t.x - t.width / 2) * k, top: (t.y - t.height / 2) * k, width: t.width * k, height: t.height * k, transform: [{ rotate: `${t.tilt}deg` }] }]}>
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.7} allowFontScaling={false} style={{ fontSize: 11 * k, lineHeight: 15 * k, fontWeight: "500", color: "#a9b6da" }}>{label}</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.6} allowFontScaling={false} style={{ fontSize: 18.5 * k, lineHeight: 24 * k, fontWeight: "600", letterSpacing: -.2 * k, color: "#f0f4ff" }}>{value}</Text>
            </View>
        </View>
    )
}

/** A slip of paper with a hint. It is as wide as its text. */
export function GiftSlip({ width, x = width / 2, y = 0, text, style }: Part & { text: string }) {
    const k = width / GIFT.width, wide = 220 * k
    return (
        <View pointerEvents="none" style={[styles.part, styles.slip, { left: x - wide / 2, top: y - 34 * k, width: wide, height: 34 * k }, style]}>
            <View style={{ height: 34 * k, paddingHorizontal: 14 * k, justifyContent: "center" }}>
                <Image source={SLIP} contentFit="fill" style={[styles.part, { left: -9 * k, right: -9 * k, top: -8 * k, bottom: -10 * k }]} />
                <Text numberOfLines={1} allowFontScaling={false} style={{ fontSize: 14.5 * k, lineHeight: 20 * k, fontWeight: "600", letterSpacing: -.1 * k, color: "#27345f" }}>{text}</Text>
            </View>
        </View>
    )
}

/** Torn paper in the snow */
export function GiftScrap({ width, x = 0, y = 0, back = false, style }: Part & { back?: boolean }) {
    return <Single name={back ? "scrapBack" : "scrapFront"} source={back ? SCRAP_BACK : SCRAP_FRONT} width={width} x={x} y={y} style={style} />
}

/** Snow on an upper edge */
export function GiftCap({ width, x = 0, y = 0, style }: Part) {
    return <Single name="cap" source={CAP} width={width} x={x} y={y} style={style} />
}

/** The picture of the anime; without one its title in large type on the accent colour */
function CoverFace({ uri, title, size }: { uri?: string | null, title: string, size: number }) {
    const palette = usePalette(), deep = toHex(palette.ramp[palette.mode === "light" ? 200 : 800]), dark = toHex(palette.ramp[palette.mode === "light" ? 50 : 950])
    return (
        <View style={[StyleSheet.absoluteFill, styles.face, { backgroundColor: dark, padding: size * .09, experimental_backgroundImage: `linear-gradient(160deg, ${deep}, ${dark})` }]}>
            {uri
                ? <Image source={{ uri }} contentFit="cover" style={StyleSheet.absoluteFill} />
                : <Text numberOfLines={6} adjustsFontSizeToFit minimumFontScale={.5} allowFontScaling={false} style={{ fontSize: size * .125, lineHeight: size * .155, fontWeight: "700", letterSpacing: -size * .003, color: "#ffffff" }}>{title}</Text>}
        </View>
    )
}

/** The unwrapped cover: a glow in the accent colour behind it, moonlight on its face, snow on top */
export function GiftCover({ width, x = 0, y = 0, uri, title, snow = true, style }: Part & { uri?: string | null, title: string, snow?: boolean }) {
    const palette = usePalette(), light = palette.mode === "light", height = giftHeight(width), k = width / GIFT.width, glow = toHex(palette.ramp[light ? 500 : 400])
    return (
        <View pointerEvents="none" style={[styles.part, { left: x, top: y, width, height }, style]}>
            <Svg width={width * 2} height={height * 1.6} style={[styles.part, { left: -width / 2, top: -height * .3 }]}>
                <Defs>
                    <RadialGradient id="gift-glow" cx="50%" cy="50%" rx="50%" ry="50%">
                        <Stop offset="0" stopColor={glow} stopOpacity={light ? .34 : .5} />
                        <Stop offset="0.55" stopColor={glow} stopOpacity={light ? .16 : .24} />
                        <Stop offset="1" stopColor={glow} stopOpacity={0} />
                    </RadialGradient>
                </Defs>
                <Ellipse cx={width} cy={height * .8} rx={width} ry={height * .8} fill="url(#gift-glow)" />
            </Svg>
            <View style={[StyleSheet.absoluteFill, { borderRadius: 7 * k, overflow: "hidden", boxShadow: `${5 * k}px ${8 * k}px ${20 * k}px 0px rgba(8,10,34,${light ? .3 : .5})` }]}>
                <CoverFace uri={uri} title={title} size={width} />
                <View style={[StyleSheet.absoluteFill, styles.moonlight, { borderRadius: 7 * k, boxShadow: `inset ${k}px ${k}px 0px 0px rgba(226,236,255,.42), inset ${-1.5 * k}px ${-k}px ${k}px 0px rgba(8,10,34,.42)` }]} />
            </View>
            {snow ? <GiftCap width={width} /> : null}
        </View>
    )
}

type HomePart = { width?: number, style?: StyleProp<ViewStyle> }

/** The parcel on the home page: 58 dp wide in a 112 x 132 picture with its hill and snow */
export function GiftHomeParcel({ width = HOME_GIFT.width, style }: HomePart) {
    const palette = usePalette(), k = width / HOME_GIFT.width
    return (
        <View pointerEvents="none" style={[{ width: HOME_PICTURE.width * k, height: HOME_PICTURE.height * k }, style]}>
            <Picture source={HOME_PARCEL} />
            <Picture source={HOME_RIBBON[0]} tint={ribbonColor(palette)} />
            <Picture source={HOME_RIBBON[1]} />
        </View>
    )
}

/** The cover on the home page once the parcel is open, in the same snow */
export function GiftHomeCover({ width = HOME_GIFT.width, uri, title, style }: HomePart & { uri?: string | null, title: string }) {
    const k = width / HOME_GIFT.width, w = (HOME_GIFT.width + 2) * k, h = HOME_GIFT.height * k
    return (
        <View pointerEvents="none" style={[{ width: HOME_PICTURE.width * k, height: HOME_PICTURE.height * k }, style]}>
            <View style={[styles.part, { left: HOME_PICTURE.giftX * k - w / 2, top: HOME_PICTURE.giftY * k - h / 2, width: w, height: h, borderRadius: 3 * k, overflow: "hidden", transform: [{ rotate: `${HOME_GIFT.tilt}deg` }] }]}>
                <CoverFace uri={uri} title={title} size={w} />
                <View style={[StyleSheet.absoluteFill, styles.homeLight, { borderRadius: 3 * k }]} />
            </View>
            <Picture source={HOME_SNOW} />
        </View>
    )
}

const styles = StyleSheet.create({
    part: { position: "absolute" },
    middle: { justifyContent: "center", alignItems: "flex-start" },
    slip: { alignItems: "center" },
    face: { justifyContent: "flex-end" },
    upsideDown: { transform: [{ scaleY: -1 }] },
    mirrored: { transform: [{ scaleX: -1 }] },
    moonlight: { experimental_backgroundImage: "linear-gradient(135deg, rgba(214,228,255,.20) 0%, rgba(214,228,255,.06) 28%, rgba(214,228,255,0) 46%, rgba(8,10,34,0) 70%, rgba(8,10,34,.22) 100%)" },
    homeLight: { boxShadow: "inset 0.7px 0.7px 0px 0px rgba(226,236,255,.4), inset -1px -1px 1px 0px rgba(8,10,34,.4)", experimental_backgroundImage: "linear-gradient(180deg, rgba(8,10,34,.45) 6%, rgba(8,10,34,0) 24%)" },
})
