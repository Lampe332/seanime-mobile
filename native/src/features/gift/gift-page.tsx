// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")
import { useNavBarHeight } from "@/components/navigation/use-nav-items"
import { RoundButton } from "@/components/shared/floating-head"
import { usePageBottomPad, usePageTop } from "@/components/shared/phone-screen"
import { Button } from "@/components/ui/button/button"
import { PageFocusContext } from "@/components/ui/core/page-focus"
import { Heading, Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { useAppLanguage, useTr } from "@/lib/language/app-language"
import { useRouter } from "@/lib/nav/navigation"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { giftHeight } from "@/lib/winter/gift-shapes"
import type { Gift } from "@/lib/winter/winter-gift"
import { shareEntry } from "@/features/entry/logic/share-entry"
import { Image } from "expo-image"
import X from "lucide-react-native/icons/x"
import React from "react"
import { AccessibilityInfo, BackHandler, ScrollView, useWindowDimensions, View } from "react-native"
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg"
import { GiftBackdrop } from "./gift-art"
import { BUTTON_GAP, giftLink, giftPageLayout, giftPageText, openTextHeight, type GiftButton } from "./logic/gift-copy"
import { GiftWrap, type GiftWrapHandle } from "./gift-wrap"
import { giftCover, giftTitle, useGiftPage, type GiftNow } from "./logic/use-gift"

/**
 * The page of the gift: the parcel in the snow, and once it is open the title with its ways on. A favorite that is passed on
 * is wrapped on the same page; it lives only in the state here, so the own gift stays as it is.
 */
export function GiftPage() {
    const gift = useGiftPage()
    const inFront = React.useContext(PageFocusContext)
    const router = useRouter()
    const palette = usePalette()
    const away = gift === null && inFront
    // not the days, the switch off, swiped away or nothing to give: this address leads Home
    React.useEffect(() => {
        if (away) router.replace("/")
    }, [away, router])

    const close = () => router.canGoBack() ? router.back() : router.replace("/")
    return (
        <View style={{ flex: 1, backgroundColor: palette.js.background }}>
            {gift && gift !== "loading" ? <GiftScene gift={gift} inFront={inFront} onClose={close} /> : <CloseButton onPress={close} />}
        </View>
    )
}

function CloseButton({ onPress, label }: { onPress: () => void, label?: string }) {
    const t = useTr(), colors = useThemeColors(), top = usePageTop(), insets = useSafeAreaInsets()
    return (
        <View pointerEvents="box-none" style={{ position: "absolute", top, left: Math.max(16, insets.left + 8) }}>
            <RoundButton label={label ?? t("Close", "Schließen")} onPress={onPress}><X size={22} color={colors.smText} /></RoundButton>
        </View>
    )
}

function GiftScene({ gift, inFront, onClose }: { gift: GiftNow, inFront: boolean, onClose: () => void }) {
    const t = useTr(), language = useAppLanguage(), palette = usePalette()
    const router = useRouter()
    const reduced = useMotionMode() === "reduced"
    const insets = useSafeAreaInsets()
    const { rail } = useTabletLayout()
    const barHeight = useNavBarHeight()
    const window = useWindowDimensions()
    const [size, setSize] = React.useState<{ width: number, height: number } | null>(null)
    const { width, height } = size ?? window
    const top = usePageTop() + 56
    const bottom = usePageBottomPad((rail ? 32 : barHeight + 32) + insets.bottom)

    /* ---- the own gift, or a favorite for somebody else ---- */
    const favorites = gift.phase === "open" ? gift.favorites() : []
    const [passed, setPassed] = React.useState(0)
    const [passing, setPassing] = React.useState<{ gift: Gift, opened: boolean } | null>(null)
    const nextFavorite = favorites.length ? favorites[passed % favorites.length] : null
    const media = passing?.gift.media ?? gift.media
    const shown = passing?.gift ?? gift
    const opened = passing ? passing.opened : gift.phase === "open"
    const subject = passing ? `pass-${passed}` : `own-${gift.mediaId}`
    const [bow, setBow] = React.useState<string | null>(null)
    const link = giftLink(shown.kind, shown.mediaId)
    const title = giftTitle(media)
    const facts = {
        title, kind: shown.kind, media, popular: shown.popular, createdAt: shown.createdAt, today: gift.today,
        opened, bowOpen: bow === subject, passing: !!passing, reduced, canExchange: !!gift.exchange, canPass: !!nextFavorite, canShare: !!link,
    }
    const text = giftPageText(t, language, facts)

    const nextCover = nextFavorite?.media ? giftCover(nextFavorite.media) : null
    React.useEffect(() => {
        if (nextCover) void Image.prefetch(nextCover).catch(() => undefined)
    }, [nextCover])

    const toOwn = () => setPassing(null)
    const back = passing ? toOwn : onClose
    // back leads from the favorite to the own gift first
    const away = !!passing && inFront
    React.useEffect(() => {
        if (!away) return
        const sub = BackHandler.addEventListener("hardwareBackPress", () => {
            setPassing(null)
            return true
        })
        return () => sub.remove()
    }, [away])
    // the page stays mounted behind the others: the next visit begins at the own gift
    React.useEffect(() => {
        if (inFront) return () => setPassing(null)
    }, [inFront])

    /* ---- where it stands ---- */
    const said = `${subject}-${width}`
    const lineWidth = 7.6 * window.fontScale, lines = text.line ? Math.ceil(text.line.length * lineWidth / (width - 40)) : 0
    const guess = (32 + (lines ? 6 + lines * 22 : 0)) * window.fontScale
    const [head, setHead] = React.useState({ said: "", height: 0 })
    const header = head.said === said ? head.height : guess
    const openLine = giftPageText(t, language, { ...facts, opened: true }).line
    const side = Math.max(16, insets.left + 8, insets.right + 8)
    const openText = openTextHeight(title, openLine, width - 2 * side - 8, window.fontScale)
    const at = giftPageLayout({ width, height, top, bottom, header, fontScale: window.fontScale, openText })
    const foot = at.parcelTop + giftHeight(at.parcel)

    // open, parcel and snow go up together into the room of the head
    const up = useSharedValue(opened ? 1 : 0)
    const before = React.useRef({ subject, opened })
    const heading = React.useRef<React.ComponentRef<typeof View>>(null)
    const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null)
    React.useEffect(() => {
        const last = before.current
        if (last.subject === subject && last.opened === opened) return
        before.current = { subject, opened }
        up.set(last.subject === subject && opened ? withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }) : opened ? 1 : 0)
        if (last.subject !== subject) scroll.current?.scrollTo({ y: 0, animated: false })
        // the screen reader goes on where the new thing is said
        const timer = setTimeout(() => {
            if (heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, "focus")
        }, 150)
        return () => clearTimeout(timer)
    }, [subject, opened, up])
    const rise = at.rise
    const stage = useAnimatedStyle(() => ({ transform: [{ translateY: -rise * up.get() }] }))
    const dusk = useAnimatedStyle(() => ({ opacity: up.get() }))

    /* ---- the buttons ---- */
    const wrap = React.useRef<GiftWrapHandle>(null)
    // the buttons come up right under the finger (the parcel on Home, the button before): a quick second tap must not press them
    const since = React.useRef(0)
    React.useEffect(() => {
        since.current = Date.now()
    }, [inFront, subject, opened])
    const press: Record<GiftButton, () => void> = {
        unwrap: () => wrap.current?.unwrap(),
        open: () => router.push(`${gift.kind === "MANGA" ? "/manga/entry" : "/entry"}?id=${gift.mediaId}`),
        exchange: () => gift.exchange?.(),
        pass: () => {
            if (!nextFavorite) return
            setPassed(count => count + 1)
            setPassing({ gift: nextFavorite, opened: false })
        },
        share: () => {
            if (link) shareEntry(title, link).catch(() => toast.error(t("Could not open sharing", "Teilen ließ sich nicht öffnen")))
        },
        back: toOwn,
    }
    const button = (id: GiftButton, main: boolean, half = false) => (
        <Button key={id} size="lg" intent={main ? "primary" : "secondary"} className="rounded-2xl" wrapperClassName={half ? "min-w-0 flex-1" : undefined}
            labelLines={2} onPress={() => {
                if (Date.now() - since.current > 500) press[id]()
            }}>{text.labels[id]}</Button>
    )
    const [mainButton, ...others] = text.buttons
    const inRow = others.length > 1 && !at.stacked

    // what is there when the page comes does not fade in, only what follows
    const [first] = React.useState(`${subject}-${opened}`)
    const words = `${subject}-${opened}`
    const appear = words === first ? undefined : FadeIn.duration(260)
    const middle = !at.wide && width >= 600
    // the snow lies in the middle of its picture, so beside the text the picture is as wide as its middle asks for
    const ground = 2 * Math.max(at.centre, width - at.centre)

    const block = (
        <Animated.View key={words} entering={appear} pointerEvents="none" style={{ paddingHorizontal: at.wide ? 0 : 4 }}
            onLayout={opened || at.wide ? undefined : event => {
                const tall = event.nativeEvent.layout.height
                // it only grows: the shorter line after the bow must not move the parcel
                setHead(old => old.said === said && old.height >= tall ? old : { said, height: tall })
            }}>
            <View ref={heading} accessible accessibilityRole="header" accessibilityLabel={text.heading}>
                <Heading numberOfLines={opened ? 3 : undefined} style={middle ? { textAlign: "center" } : undefined}
                    className={opened ? "text-2xl leading-[30px] tracking-[-0.5px]" : undefined}>{text.heading}</Heading>
            </View>
            {text.line ? <Text className="mt-1.5 leading-[22px] text-sm-text-muted" style={middle ? { textAlign: "center" } : undefined}>{text.line}</Text> : null}
        </Animated.View>
    )
    const actions = (
        <View style={{ gap: BUTTON_GAP, width: "100%", maxWidth: 420, alignSelf: at.wide ? "flex-start" : "center" }}>
            {button(mainButton, true)}
            {inRow ? <View style={{ flexDirection: "row", gap: BUTTON_GAP }}>{others.map(id => button(id, false, true))}</View> : others.map(id => button(id, false))}
        </View>
    )

    return (
        <View style={{ flex: 1 }} onLayout={event => {
            const { width: w, height: h } = event.nativeEvent.layout
            setSize(old => old?.width === w && old.height === h ? old : { width: w, height: h })
        }}>
            <ScrollView ref={scroll} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }} overScrollMode="never">
                <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="box-none"
                    style={[{ position: "absolute", left: 0, top: 0, width, height: height + rise }, stage]}>
                    <View pointerEvents="none" style={{ position: "absolute", left: at.centre - ground / 2, top: 0, width: ground, height: height + rise }}>
                        <GiftBackdrop width={ground} height={height + rise} foot={foot} giftWidth={at.parcel} />
                    </View>
                    {/* the text stands in the snow: the ground behind it takes the colour of the page */}
                    {at.wide ? null : (
                        <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: foot, width, height: Math.max(1, height + rise - foot) }, dusk]}>
                            <Svg width={width} height={Math.max(1, height + rise - foot)}>
                                <Defs>
                                    <LinearGradient id="gift-dusk" gradientUnits="userSpaceOnUse" x1={0} y1={at.parcel * .06} x2={0} y2={at.parcel * .31}>
                                        <Stop offset={0} stopColor={palette.js.background} stopOpacity={0} />
                                        <Stop offset={1} stopColor={palette.js.background} stopOpacity={.72} />
                                    </LinearGradient>
                                </Defs>
                                <Rect x={0} y={0} width={width} height={Math.max(1, height + rise - foot)} fill="url(#gift-dusk)" />
                            </Svg>
                        </Animated.View>
                    )}
                    <Animated.View key={subject} entering={first.startsWith(subject) ? undefined : FadeIn.duration(260)} pointerEvents="box-none"
                        style={{ position: "absolute", left: at.centre - at.parcel / 2, top: at.parcelTop, width: at.parcel, height: giftHeight(at.parcel) }}>
                        <GiftWrap ref={wrap} width={at.parcel} cover={giftCover(media)} title={title} tag={text.tag} hints={text.hints} opened={opened}
                            active={inFront} onBow={() => setBow(subject)}
                            // left while the last strip still flies: it must not come back
                            onOpened={() => passing ? setPassing(now => now?.gift === passing.gift ? { ...now, opened: true } : now) : gift.open()} />
                    </Animated.View>
                </Animated.View>
                {at.wide ? (
                    <View pointerEvents="box-none" style={{
                        flexGrow: 1, justifyContent: "center", minHeight: foot + bottom, gap: 20,
                        paddingLeft: at.textLeft, paddingRight: side, paddingTop: 16, paddingBottom: bottom,
                    }}>
                        {block}
                        <SpokenTag text={text.tagSpoken} />
                        {actions}
                    </View>
                ) : (
                    <View pointerEvents="box-none" style={{
                        flexGrow: 1, paddingHorizontal: side, paddingBottom: bottom + at.lift,
                        paddingTop: opened ? foot - rise + at.text - openText - 16 : top + at.lift,
                    }}>
                        {block}
                        <SpokenTag text={text.tagSpoken} />
                        <View pointerEvents="none" style={{ flexGrow: 1, minHeight: opened ? 16 : foot + 24 - top - at.lift - header }} />
                        {actions}
                    </View>
                )}
            </ScrollView>
            <CloseButton onPress={back} label={passing ? text.labels.back : undefined} />
        </View>
    )
}

/** What the tag says, for the screen reader: the parcel itself is only a picture to it */
function SpokenTag({ text }: { text: string | null }) {
    return text ? <View accessible accessibilityLabel={text} pointerEvents="none" style={{ height: 1, marginTop: -1 }} /> : null
}
