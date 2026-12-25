import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { selectStartOffset } from "@/components/ui/select/select-start"
import { Slider } from "@/components/ui/slider/slider"
import { appLanguageAtom, type Translate, useTr } from "@/lib/app-language"
import { ANDROID_PLAYER_PRESETS } from "@/lib/external-player-link/android-player-presets"
import { formatNumber } from "@/lib/i18n/format"
import { accentInput } from "@/lib/theme/tokens"
import { useThemeColors } from "@/lib/theme/appearance"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import { getSkipPatternError } from "@/features/media-core/logic/media-core-chapters"
import { mediaCorePreferencesAtom } from "@/features/media-core/logic/media-core-preferences"
import type { StreamChoice } from "@/features/onlinestream/logic/onlinestream-source"
import {
    playerAutoNextAtom,
    playerAutoPlayVideoAtom,
    autoSkipOpeningsAtom,
    playerBeautifyImageAtom,
    highlightOpeningsAtom,
    playerSettingsAtom,
    playerSleepTimerAtom,
    playerStoredVolumeBoostAtom,
    playerVideoFitAtom,
    type VideoCoreFit,
    type VideoCoreSettings,
} from "@/features/video-core/logic/video-core.atoms"
import { useAtom, useAtomValue } from "jotai"
import ArrowDown from "lucide-react-native/icons/arrow-down"
import ArrowUp from "lucide-react-native/icons/arrow-up"
import Bookmark from "lucide-react-native/icons/bookmark"
import BookmarkCheck from "lucide-react-native/icons/bookmark-check"
import Cast from "lucide-react-native/icons/cast"
import Check from "lucide-react-native/icons/check"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import ChevronLeft from "lucide-react-native/icons/chevron-left"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import ChevronUp from "lucide-react-native/icons/chevron-up"
import Download from "lucide-react-native/icons/download"
import ExternalLink from "lucide-react-native/icons/external-link"
import Minus from "lucide-react-native/icons/minus"
import PictureInPicture2 from "lucide-react-native/icons/picture-in-picture-2"
import Plus from "lucide-react-native/icons/plus"
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal"
import XIcon from "lucide-react-native/icons/x"
import React from "react"
import { BackHandler, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, TextInput, View } from "react-native"
import Animated, { Easing, Keyframe, ReduceMotion, useAnimatedStyle, withTiming } from "react-native-reanimated"
import { useKeyboardHeight } from "@/components/ui/core/use-keyboard-height"
import { useIsTabletScreen } from "@/lib/use-tablet-ui"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { deviceScreen } from "./logic/device-screen"
import { sameLanguage } from "@/features/onlinestream/logic/onlinestream-languages"
import type { StreamLanguages } from "@/features/onlinestream/logic/onlinestream-player.atoms"
import { languageList, type PlayerTrack, runningQuality, sleepTimerChoice, sleepTimerFrom, sleepTimerRemainingMs } from "./logic/player-logic"
import { useRealWindow } from "./logic/page-window"
import { playerSleepPickAtom } from "./logic/player.atoms"
import { type KeepState, keepRowOf } from "./logic/keep-stream"
import {
    CAPTION_BACKGROUND_OPACITIES,
    CAPTION_SHADOWS,
    captionLook,
    type MenuOption,
    optionText,
    rememberedCodes,
    SPEED_MAX,
    SPEED_MIN,
    SPEED_PRESETS,
    SPEED_STEP,
    stepSpeed,
    SUBTITLE_OUTLINES,
    type SubtitleKind,
    subtitleLook,
    TRANSLATE_LANGUAGES,
    translateLanguageLabel,
    TRANSLATE_PROVIDERS,
    translateModelValue,
    translateProviderChanges,
    translateSettings,
    withCaptionLook,
    withSubtitleLook,
} from "./logic/player-menu-logic"
import { sliderFromVolume, volumeFromSlider } from "./player-volume"
import {
    CARD_PAD,
    CHIP_FONT,
    CHIP_GAP,
    chipColumns,
    HEIGHT_MAX,
    HEIGHT_MIN,
    languageRows,
    LOOK_COLORS,
    LOOK_GAP,
    lookLayout,
    lookRows,
    type MenuEntry,
    menuEntries,
    type MenuWindow,
    menuWindow,
    pairsFit,
    resetLook,
    sizePercent,
    stepDelay,
    stepHeight,
    stepPercent,
    switchRoom,
    valueWidth,
    WINDOW_GAP,
    WINDOW_HEAD,
    WINDOW_PAD,
    WINDOW_ROW,
    type WishLanguage,
    withSizePercent,
    LOOK_ROW,
    fromOtherSource,
    withStreamLanguages,
} from "./logic/player-window-layout"
import { usePatchSetting } from "@/api/hooks/settings.hooks"
import { useServerStatus } from "@/state/use-server-status"
import { trackChoices } from "./logic/track-names"

const SLEEP_MINUTES = [15, 30, 45, 60, 90]
/** media-core-volume-boost VOLUME_BOOST_OPTIONS */
const VOLUME_BOOSTS = [1, 1.25, 1.5, 2, 2.5, 3]
const FITS: VideoCoreFit[] = ["contain", "cover", "fill"]

export type PlayerMenuPage = "main" | "languages" | "quality" | "speed" | "fit" | "boost" | "sleep" | "advanced" | "external"

/** The tapped bar button, in the player's coordinates */
export type MenuAnchor = { x: number, y: number, width: number, height: number }

/** "1x", "1.25x": the same words as on the player's button */
const speedName = (speed: number) => `${Number(speed.toFixed(2))}x`

function fitLabel(fit: VideoCoreFit, t: Translate) {
    if (fit === "cover") return t("Zoom to fill", "Zoomen (füllen)")
    if (fit === "fill") return t("Stretch", "Strecken")
    return t("Fit", "Anpassen")
}

/* 2.0.32 opening curves (video-core-phone-settings.css): portrait rises 2rem from the bottom edge in 240 ms, landscape
   grows from 94 % out of the tapped button in 200 ms; closing is quicker and settles back only a little. */
const portraitIn = new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 32 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }], easing: Easing.bezier(0.32, 0.72, 0, 1) },
}).duration(240).reduceMotion(ReduceMotion.System)
const portraitOut = new Keyframe({
    0: { opacity: 1, transform: [{ translateY: 0 }] },
    100: { opacity: 0, transform: [{ translateY: 24 }], easing: Easing.bezier(0.32, 0.72, 0, 1) },
}).duration(160).reduceMotion(ReduceMotion.System)
const popIn = new Keyframe({
    0: { opacity: 0, transform: [{ scale: 0.94 }] },
    100: { opacity: 1, transform: [{ scale: 1 }], easing: Easing.bezier(0.23, 1, 0.32, 1) },
}).duration(200).reduceMotion(ReduceMotion.System)
const popOut = new Keyframe({
    0: { opacity: 1, transform: [{ scale: 1 }] },
    100: { opacity: 0, transform: [{ scale: 0.97 }], easing: Easing.bezier(0.23, 1, 0.32, 1) },
}).duration(140).reduceMotion(ReduceMotion.System)
/* pages: the first page comes in from the left, the deeper ones from the right (media-core-menu, 150 ms) */
const pageFromLeft = new Keyframe({ 0: { opacity: 0, transform: [{ translateX: -10 }] }, 100: { opacity: 1, transform: [{ translateX: 0 }] } })
    .duration(150).reduceMotion(ReduceMotion.System)
const pageFromRight = new Keyframe({ 0: { opacity: 0, transform: [{ translateX: 10 }] }, 100: { opacity: 1, transform: [{ translateX: 0 }] } })
    .duration(150).reduceMotion(ReduceMotion.System)
/* the subtitle's look, opened with its button */
const lookFade = new Keyframe({ 0: { opacity: 0 }, 100: { opacity: 1 } }).duration(150).reduceMotion(ReduceMotion.System)

/*
 * The player's two windows, "Subtitles & audio" and "Settings", made of the same blocks: rows on cards, chips, steppers. No
 * backdrop, so the picture and its subtitle stay to be seen; a tap beside it, the X or Back closes (Back in a choice first
 * goes back to the settings). Landscape and tablet: one area at the top (player-window-layout menuWindow); portrait: a
 * sheet at the bottom edge.
 */
export function PlayerMenu(props: {
    open: boolean
    onOpenChange: (open: boolean) => void
    page: PlayerMenuPage
    onPageChange: (page: PlayerMenuPage) => void
    anchor: MenuAnchor | null
    tracks: PlayerTrack[]
    audioId: number
    subId: number
    /** which look the playing subtitle takes: its own style override (ASS) or the caption style (plain); null = pictures or none */
    subtitleKind: SubtitleKind | null
    /** how many styles the playing ASS track has (assStyleCount); with several its colours cannot be changed */
    assStyles?: number
    onAudio: (track: PlayerTrack) => void
    /** the languages the online stream's other sources have: they stand in the "Audio" list too */
    streamLanguages?: StreamLanguages
    /** one of them was picked: its source takes over at the same place */
    onStreamLanguage?: (lang: string) => void
    onSubtitle: (track: PlayerTrack | null) => void
    /** a language this episode does not have was chosen for the next ones (`lang` is its first code) */
    onWishLanguage?: (type: "audio" | "sub", lang: string) => void
    speed: number
    onSpeed: (speed: number) => void
    onExternal: (packageName: string) => void
    qualities?: string[]
    quality?: string
    /** a stream addon's streams: the page lists them with the addon's full name and description */
    qualityTexts?: StreamChoice[]
    onQuality?: (quality: string) => void
    onSave?: () => void
    saving?: boolean
    /** 4.2.0 "Keep in library": only while a torrent stream plays (keep-stream.ts) */
    onKeep?: () => void
    keepState?: KeepState
    /** called before a "Translate subtitles" setting is written (the player may start a translation) */
    onTranslateSettings?: () => void
    /** the player's own volume, 0 to 1 as stored (0 while muted) */
    volume?: { value: number, set: (value: number) => void }
    onPictureInPicture?: () => void
    onCast?: () => void
}) {
    const colors = useThemeColors()
    const { open, onOpenChange, onPageChange, anchor, page } = props
    // the page the menu was opened on: it has nothing above it
    const [entry, setEntry] = React.useState<PlayerMenuPage | null>(null)
    // the subtitle's look opens with its button, anew each time the menu is opened
    const [lookOpen, setLookOpen] = React.useState(false)
    if (open && !entry) {
        setEntry(page)
        setLookOpen(false)
    }
    if (!open && entry) setEntry(null)
    const canGoBack = page !== "main" && page !== (entry ?? page)
    const t = useTr()
    const windowSize = useRealWindow()
    // the size the menu really has: the window's dimensions can still be the portrait ones right after the turn into
    // landscape fullscreen, which docked a portrait sheet taller than the screen (title and Playback above the top, S22 4.5.1)
    const [measured, setMeasured] = React.useState<{ width: number, height: number } | null>(null)
    const window = measured ?? windowSize
    const insets = useSafeAreaInsets()
    // a text field (skip patterns, blacklist) lifts the menu onto the open keyboard
    const keyboard = useKeyboardHeight()
    const landscape = window.width > window.height
    const isTablet = useIsTabletScreen()

    const close = React.useCallback(() => {
        onOpenChange(false)
    }, [onOpenChange])
    const back = React.useCallback(() => {
        if (canGoBack) onPageChange("main")
        else close()
    }, [canGoBack, onPageChange, close])

    // Back steps one page up before it closes (onEscapeKeyDown). A turn of the device lets the page behind register its own
    // listeners again, and the newest answers first: this one registers after them, as the player's does (player-screen)
    React.useEffect(() => {
        if (!open) return
        let sub: { remove: () => void } | null = null
        const timer = setTimeout(() => {
            sub = BackHandler.addEventListener("hardwareBackPress", () => {
                back()
                return true
            })
        }, 0)
        return () => {
            clearTimeout(timer)
            sub?.remove()
        }
    }, [open, back, windowSize.width, windowSize.height])

    const still = useMotionMode() === "reduced"
    const area = menuWindow({
        screen: window, insets, isTablet, keyboard, languages: page === "languages", look: lookOpen, fontScale: windowSize.fontScale,
        // "More" is the longest column: another player and Advanced are always there
        rows: 2 + [props.onPictureInPicture, props.onCast, props.onSave, props.onKeep].filter(Boolean).length,
    })
    const padTop = area.kind === "sheet" ? 8 : 4
    const padBottom = landscape ? 8 : keyboard ? 12 : Math.max(12, insets.bottom)
    const { left, top, width, height } = area
    const originX = anchor ? Math.min(width, Math.max(0, anchor.x + anchor.width / 2 - left)) : width / 2

    return (
        <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={e => {
            const { width: w, height: h } = e.nativeEvent.layout
            if (w > 0 && h > 0 && (w !== measured?.width || h !== measured?.height)) setMeasured({ width: w, height: h })
        }}>
            {open && (
                <Pressable accessibilityLabel={t("Close", "Schließen")} onPress={close} style={StyleSheet.absoluteFill} />
            )}
            {open && (
                <Animated.View
                    entering={still ? undefined : landscape ? popIn : portraitIn}
                    exiting={still ? undefined : landscape ? popOut : portraitOut}
                    style={[
                        landscape
                            ? { position: "absolute", top, left, width, borderRadius: 20, transformOrigin: `${originX}px 0px` }
                            : { position: "absolute", left: 0, right: 0, bottom: keyboard, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
                        // the window keeps its size from page to page; a sheet is as high as its page, up to its limit
                        landscape || page === "languages" ? { height } : null,
                        { backgroundColor: colors.smSurface, paddingHorizontal: WINDOW_PAD, paddingTop: padTop, paddingBottom: padBottom, elevation: 16 },
                    ]}
                >
                    {/* each page brings its own scroll area under its head (MenuScroll): a page opens at its top with its
                        title and Back in view, never at the scroll position of the page before (S22 4.3.1 sleep timer) */}
                    <MenuRoom value={height - padTop - padBottom}>
                        <Animated.View key={page} entering={still ? undefined : page === "main" ? pageFromLeft : pageFromRight}>
                            {page === "languages"
                                ? <LanguagesWindow {...props} close={close} area={area} lookOpen={lookOpen} onLook={setLookOpen} still={still} />
                                : <MenuPages {...props} back={canGoBack ? back : undefined} close={close} wide={area.kind === "wide"} width={width} />}
                        </Animated.View>
                    </MenuRoom>
                </Animated.View>
            )}
        </View>
    )
}

type MenuProps = React.ComponentProps<typeof PlayerMenu>

/* ── Settings ─────────────────────────────────────────────────────────── */

function MenuPages({ page, onPageChange, speed, onSpeed, onExternal, qualities, quality, qualityTexts, streamLanguages, onQuality, onSave, saving, onKeep, keepState,
    onTranslateSettings, volume, onPictureInPicture, onCast, open, back, close, wide, width }: MenuProps & {
    /** absent on the page the menu was opened on */
    back?: () => void
    close: () => void
    /** columns side by side */
    wide: boolean
    /** the window's */
    width: number
}) {
    const t = useTr()
    const { fontScale } = useRealWindow()
    const [autoNext, setAutoNext] = useAtom(playerAutoNextAtom)
    const [autoPlay, setAutoPlay] = useAtom(playerAutoPlayVideoAtom)
    const [autoSkip, setAutoSkip] = useAtom(autoSkipOpeningsAtom)
    const [sleepTimer, setSleepTimer] = useAtom(playerSleepTimerAtom)
    const [sleepPick, setSleepPick] = useAtom(playerSleepPickAtom)
    const [boost, setBoost] = useAtom(playerStoredVolumeBoostAtom)
    const [fit, setFit] = useAtom(playerVideoFitAtom)
    const [highlight, setHighlight] = useAtom(highlightOpeningsAtom)
    const [colourful, setColourful] = useAtom(playerBeautifyImageAtom)
    const [settings, setSettings] = useAtom(playerSettingsAtom)
    const [preferences, setPreferences] = useAtom(mediaCorePreferencesAtom)

    // the clock for "n min left", read when the menu opens and every 15 s while it is open
    const [now, setNow] = React.useState(0)
    React.useEffect(() => {
        if (!open) return
        const tick = () => setNow(Date.now())
        const first = setTimeout(tick, 0)
        const timer = setInterval(tick, 15_000)
        return () => {
            clearTimeout(first)
            clearInterval(timer)
        }
    }, [open, sleepTimer])
    const remaining = now ? sleepTimerRemainingMs(sleepTimer, now) : null
    const sleepLabel = sleepTimer === "episode"
        ? t("End of episode", "Ende der Folge")
        : remaining !== null ? t(`${Math.max(1, Math.ceil(remaining / 60000))} min left`, `noch ${Math.max(1, Math.ceil(remaining / 60000))} Min.`) : t("Off", "Aus")
    const boostLabel = boost <= 1 ? t("Off", "Aus") : `${Math.round(boost * 100)} %`

    // Subtitle translation lives in the server settings (2.0.x): one PATCH per value, each after the previous one, so
    // every request sees the one before; other settings stay untouched. The key itself is never shown.
    const mediaPlayer = useServerStatus()?.settings?.mediaPlayer
    const translate = translateSettings(mediaPlayer)
    const { mutate: patchSetting } = usePatchSetting()
    const patchMediaPlayer = (changes: [string, string | boolean][], onDone?: () => void): void => {
        const [change, ...rest] = changes
        if (!change) return onDone?.()
        onTranslateSettings?.()
        patchSetting({ path: `mediaPlayer.${change[0]}`, value: change[1] }, { onSuccess: () => patchMediaPlayer(rest, onDone) })
    }

    if (page === "main") {
        const keepRow = keepRowOf(!!onKeep, keepState ?? "idle", t)
        const entries = menuEntries({
            wide, qualities: qualities?.length ?? 0, volume: !!volume, pip: !!onPictureInPicture, cast: !!onCast, save: !!onSave, keep: !!keepRow && !!onKeep,
        })
        const leave = (action?: () => void) => () => {
            close()
            action?.()
        }
        // speed and quality: rows on top of their columns, or the two fields above the groups
        const Setting = wide ? LinkRow : FieldButton
        const row = (entry: MenuEntry) => {
            switch (entry) {
                case "speed": return <Setting key={entry} label={t("Speed", "Tempo")} value={speedName(speed)} onPress={() => onPageChange("speed")} />
                case "quality": return <Setting key={entry} label={t("Quality", "Qualität")} value={runningQuality(quality, qualityTexts) ?? (qualityTexts?.length ? undefined : quality)} onPress={() => onPageChange("quality")} />
                case "skip": return <SwitchRow key={entry} label={t("Auto skip", "Auto überspringen")} checked={autoSkip} onChange={setAutoSkip} />
                case "autoNext": return <SwitchRow key={entry} label={t("Auto next", "Nächste Folge automatisch")} checked={autoNext} onChange={setAutoNext} />
                case "sleep": return <LinkRow key={entry} label={t("Sleep timer", "Sleep-Timer")} value={sleepLabel} onPress={() => onPageChange("sleep")} />
                case "autoPlay": return <SwitchRow key={entry} label={t("Play as soon as it opens", "Beim Öffnen abspielen")} checked={autoPlay} onChange={setAutoPlay} />
                case "advanced": return <ActionRow key={entry} icon={SlidersHorizontal} label={t("Advanced", "Erweitert")} chevron onPress={() => onPageChange("advanced")} />
                case "volume": return volume ? <VolumeRow key={entry} value={volume.value} onChange={volume.set} /> : null
                case "boost": return <LinkRow key={entry} label={t("Volume boost", "Lautstärke-Boost")} value={boostLabel} onPress={() => onPageChange("boost")} />
                case "fit": return <LinkRow key={entry} label={t("Picture", "Bildformat")} value={fitLabel(fit, t)} onPress={() => onPageChange("fit")} />
                case "colours": return <SwitchRow key={entry} label={t("Stronger colors", "Kräftigere Farben")} checked={colourful} onChange={setColourful} />
                case "pip": return <ActionRow key={entry} icon={PictureInPicture2} label={t("Picture in picture", "Bild im Bild")} onPress={leave(onPictureInPicture)} />
                case "cast": return <ActionRow key={entry} icon={Cast} label={t("Cast to a TV", "Auf Fernseher übertragen")} onPress={leave(onCast)} />
                case "external": return <ActionRow key={entry} icon={ExternalLink} label={t("Open in another player", "In anderem Player öffnen")} chevron onPress={() => onPageChange("external")} />
                case "save": return onSave ? (
                    <ActionRow key={entry} icon={Download} label={saving ? t("Preparing download…", "Download wird vorbereitet …") : t("Save this episode", "Diese Folge speichern")}
                        disabled={saving} onPress={onSave} />
                ) : null
                case "keep": return keepRow && onKeep ? (
                    <ActionRow key={entry} icon={keepState === "kept" ? BookmarkCheck : Bookmark} label={keepRow.label} disabled={keepRow.disabled} onPress={onKeep} />
                ) : null
            }
        }
        const groups = [
            { title: t("Playback", "Wiedergabe"), rows: entries.playback.map(row) },
            { title: t("Picture and volume", "Bild und Lautstärke"), rows: entries.picture.map(row) },
            { title: t("More", "Mehr"), rows: entries.more.map(row) },
        ]
        const paired = pairsFit(groups[2].rows.flatMap(more => more ? [more.props as { label: string, chevron?: boolean }] : []), width, fontScale)
        if (wide) return (
            <MenuScroll head={
                <View className="flex-row items-center" style={{ height: WINDOW_HEAD, columnGap: WINDOW_GAP }}>
                    {groups.map(group => <ColumnTitle key={group.title} className="flex-1">{group.title}</ColumnTitle>)}
                    <View className="absolute right-0"><CloseButton onPress={close} /></View>
                </View>
            }>
                <View className="flex-row items-stretch" style={{ columnGap: WINDOW_GAP }}>
                    {groups.map(group => <View key={group.title} className={cn(CARD, "min-w-0 flex-1")}><Group>{group.rows}</Group></View>)}
                </View>
            </MenuScroll>
        )
        return (
            <MenuScroll head={
                <View className="flex-row items-center" style={{ height: WINDOW_HEAD }}>
                    <ColumnTitle className="flex-1">{t("Settings", "Einstellungen")}</ColumnTitle>
                    <CloseButton onPress={close} />
                </View>
            }>
                <View className="flex-row" style={{ columnGap: WINDOW_GAP }}>
                    {entries.fields.map(entry => <View key={entry} className={cn(CARD, "min-w-0 flex-1")}>{row(entry)}</View>)}
                </View>
                {groups.map((group, index) => (
                    <View key={group.title}>
                        <CardTitle>{group.title}</CardTitle>
                        <View className={CARD}>{index === 2 && paired ? <Pairs lines>{group.rows}</Pairs> : <Group>{group.rows}</Group>}</View>
                    </View>
                ))}
            </MenuScroll>
        )
    }

    const head = { onBack: back, onClose: close }
    switch (page) {
        case "quality":
            if (qualityTexts?.length) return (
                <Page title={t("Quality", "Qualität")} {...head}>
                    <Choices>{qualityTexts.map(choice => <StreamOptionRow key={choice.quality} checked={choice.quality === quality} choice={choice} onPress={() => {
                        onQuality?.(choice.quality)
                        close()
                    }} />)}</Choices>
                </Page>
            )
            return (
                <Page title={t("Quality", "Qualität")} {...head}>
                    <Choices wide={wide}>
                        {(qualities ?? []).map(q => <OptionRow key={q} checked={q === quality} label={q} note={streamLanguages?.qualityNotes?.[q]} onPress={() => {
                            onQuality?.(q)
                            close()
                        }} />)}
                    </Choices>
                </Page>
            )
        case "speed":
            return (
                <Page title={t("Playback speed", "Tempo")} {...head}>
                    <View className={cn(CARD, "py-2")} style={{ paddingHorizontal: CARD_PAD }}>
                        <View className="flex-row items-center justify-center gap-3">
                            <RoundButton icon={Minus} label={t("Decrease playback speed", "Langsamer")} disabled={speed <= SPEED_MIN} onPress={() => onSpeed(stepSpeed(speed, -SPEED_STEP))} />
                            <Text accessibilityLiveRegion="polite" className="text-center text-[26px] font-semibold leading-[32px]"
                                style={{ minWidth: 88 * fontScale, fontVariant: ["tabular-nums"] }}>{speedName(speed)}</Text>
                            <RoundButton icon={Plus} label={t("Increase playback speed", "Schneller")} disabled={speed >= SPEED_MAX} onPress={() => onSpeed(stepSpeed(speed, SPEED_STEP))} />
                        </View>
                        <Slider value={speed} min={SPEED_MIN} max={SPEED_MAX} step={SPEED_STEP} onValueChange={v => onSpeed(Math.round(v * 100) / 100)}
                            accessibilityLabel={t("Playback speed", "Tempo")} />
                        <ChipRow label={t("Playback speed", "Tempo")} width={width - 2 * WINDOW_PAD - 2 * CARD_PAD} value={speed} onChange={onSpeed}
                            options={SPEED_PRESETS.map(value => ({ value, name: speedName(value) }))} />
                    </View>
                </Page>
            )
        case "fit":
            return (
                <Page title={t("Picture", "Bildformat")} {...head}>
                    <Choices wide={wide}>{FITS.map(f => <OptionRow key={f} checked={f === fit} label={fitLabel(f, t)} onPress={() => setFit(f)} />)}</Choices>
                </Page>
            )
        case "boost":
            return (
                <Page title={t("Volume boost", "Lautstärke-Boost")} {...head}>
                    <Choices wide={wide}>
                        {VOLUME_BOOSTS.map(b => <OptionRow key={b} checked={b === boost} label={b <= 1 ? t("Off", "Aus") : `${Math.round(b * 100)} %`} onPress={() => setBoost(b)} />)}
                    </Choices>
                </Page>
            )
        case "sleep":
            return (
                <Page title={t("Sleep timer", "Sleep-Timer")} {...head}>
                    <Para className="mx-3 mb-2">{t("Pauses playback after the chosen time.", "Pausiert die Wiedergabe nach der gewählten Zeit.")}</Para>
                    <Choices wide={wide}>
                        <OptionRow checked={sleepTimer === null} label={t("Off", "Aus")} onPress={() => setSleepTimer(null)} />
                        {SLEEP_MINUTES.map(m => <OptionRow key={m} checked={sleepTimerChoice(sleepTimer, sleepPick) === m} label={`${m} min`} onPress={() => {
                            const until = sleepTimerFrom(m, Date.now()) as number
                            setSleepTimer(until)
                            setSleepPick({ until, minutes: m })
                        }} />)}
                        <OptionRow checked={sleepTimer === "episode"} label={t("End of episode", "Ende der Folge")} onPress={() => setSleepTimer("episode")} />
                    </Choices>
                </Page>
            )
        case "external":
            return (
                <Page title={t("Open in another player", "In anderem Player öffnen")} {...head}>
                    <Para className="mx-3 mb-2">{t("Playback pauses here. The other app plays the same stream.", "Die Wiedergabe pausiert hier. Die andere App spielt denselben Stream.")}</Para>
                    <Choices wide={wide}>
                        {ANDROID_PLAYER_PRESETS.map(preset => (
                            <ActionRow key={preset.packageName} icon={ExternalLink} label={preset.name} onPress={() => onExternal(preset.packageName)} />
                        ))}
                    </Choices>
                </Page>
            )
        // everything rarely needed on one page, without further pages behind it
        case "advanced":
            return (
                <Page title={t("Advanced", "Erweitert")} {...head}>
                    <View className={CARD}><Group>
                        <SwitchRow label={t("Mark skippable parts on the seek bar", "Überspringbare Stellen auf der Zeitleiste markieren")} checked={highlight} onChange={setHighlight} />
                        <TextField
                            label={t("Skip patterns", "Muster zum Überspringen")}
                            help={t("Regular expressions for extra chapters to skip, separated by commas. Upper and lower case don't matter. Opening and ending rules stay active.",
                                "Reguläre Ausdrücke für weitere Kapitel, die übersprungen werden, mit Kommas getrennt. Groß- und Kleinschreibung ist egal. Die Regeln für Opening und Ending bleiben aktiv.")}
                            placeholder="^Intro$,^Outro$,^Preview$"
                            value={preferences.skipPatterns}
                            validate={getSkipPatternError}
                            onApply={value => setPreferences(current => ({ ...current, skipPatterns: value.trim() }))}
                        />
                        <TextField
                            label={t("Ignored subtitles", "Ignorierte Untertitel")}
                            help={t("Subtitle tracks with these names are not chosen automatically. Separate names with commas.",
                                "Untertitelspuren mit diesen Namen werden nicht automatisch gewählt. Trenne die Namen mit Kommas.")}
                            placeholder="signs & songs,signs/songs"
                            value={settings.preferredSubtitleBlacklist}
                            onApply={value => setSettings({ ...settings, preferredSubtitleBlacklist: value })}
                        />
                    </Group></View>
                    {!!mediaPlayer && (
                        <View className={cn(CARD, "pb-2")} style={{ marginTop: WINDOW_GAP }}>
                            <SwitchRow label={t("Translate subtitles", "Untertitel übersetzen")} checked={translate.enabled}
                                onChange={value => patchMediaPlayer([["vcTranslate", value]])} />
                            <Para className="mx-3 mb-1">{t("Automatically translates subtitle tracks into the chosen language.", "Übersetzt Untertitelspuren automatisch in die gewählte Sprache.")}</Para>
                            <PageLabel>{t("Service", "Dienst")}</PageLabel>
                            <Chips label={t("Service", "Dienst")} options={TRANSLATE_PROVIDERS} value={translate.provider}
                                onChange={provider => patchMediaPlayer(translateProviderChanges(provider, mediaPlayer))} />
                            {translate.provider === "deepl" && <Para className="mx-3 pt-2">{t("DeepL does not support all target languages.", "DeepL unterstützt nicht alle Zielsprachen.")}</Para>}
                            {translate.provider === "openai-compatible" && (
                                <TextField
                                    label={t("Address", "Adresse")}
                                    help={t("Address of an OpenAI-compatible service ending in /v1, for example LM Studio or Ollama.", "Adresse eines OpenAI-kompatiblen Dienstes mit /v1 am Ende, zum Beispiel LM Studio oder Ollama.")}
                                    placeholder="http://localhost:1234/v1"
                                    value={translate.baseUrl}
                                    onApply={value => patchMediaPlayer([["vcTranslateBaseUrl", value]])}
                                />
                            )}
                            {translate.usesOpenAI && (
                                <TextField
                                    label={t("Model", "Modell")}
                                    help={t("Name of the model that translates.", "Name des Modells, das übersetzt.")}
                                    placeholder={translate.provider === "openai-compatible" ? "local-model" : "gpt-4o-mini"}
                                    value={translate.model}
                                    onApply={value => patchMediaPlayer([["vcTranslateModel", translateModelValue(translate.provider, value)]])}
                                />
                            )}
                            {translate.provider !== "google" && (
                                <TextField
                                    secret
                                    key={translate.provider}
                                    label={`${t("API key", "API-Schlüssel")} · ${translate.hasKey ? t("Set", "Gesetzt") : t("Not set", "Nicht gesetzt")}`}
                                    help={translate.provider === "openai-compatible"
                                        ? t("Optional for local services. Stored in the app.", "Für lokale Dienste optional. Wird in der App gespeichert.")
                                        : t("Stored in the app.", "Wird in der App gespeichert.")}
                                    placeholder={t("Enter your API key", "API-Schlüssel eingeben")}
                                    value={translate.apiKey}
                                    onApply={value => patchMediaPlayer([["vcTranslateApiKey", value]])}
                                />
                            )}
                            <PageLabel>{t("Target language", "Zielsprache")}</PageLabel>
                            <Chips label={t("Target language", "Zielsprache")} value={translate.target}
                                options={TRANSLATE_LANGUAGES.map(({ value }) => ({ value, label: translateLanguageLabel(value, t) }))}
                                onChange={target => patchMediaPlayer([["vcTranslateTargetLanguage", target]])} />
                        </View>
                    )}
                </Page>
            )
    }
    return null
}

/* ── Subtitles & audio ────────────────────────────────────────────────── */

/**
 * Subtitles and audio side by side; the subtitle's look comes with its button, in landscape as a third column, in portrait
 * below. It stays open after every choice; the picture shows each change at once.
 */
function LanguagesWindow({ tracks, audioId, subId, subtitleKind, assStyles = 0, onAudio, onSubtitle, onWishLanguage, streamLanguages, onStreamLanguage, close, area, lookOpen, onLook, still }: MenuProps & {
    close: () => void
    area: MenuWindow
    lookOpen: boolean
    onLook: (open: boolean) => void
    /** reduced motion */
    still: boolean
}) {
    const t = useTr()
    const room = React.use(MenuRoom)
    const appLanguage = useAtomValue(appLanguageAtom)
    const [settings, setSettings] = useAtom(playerSettingsAtom)
    // the order of the languages stays while the window is open: a pick must not move the rows under the finger
    const [saved] = React.useState({ sub: settings.preferredSubtitleLanguage, audio: settings.preferredAudioLanguage })
    const title = { sub: t("Subtitles", "Untertitel"), audio: t("Audio", "Ton"), look: t("Subtitle look", "Aussehen") }

    const rowsOf = (type: "audio" | "sub"): TrackRow[] => {
        const field = type === "sub" ? "preferredSubtitleLanguage" : "preferredAudioLanguage"
        const save = (codes: string) => setSettings({ ...settings, [field]: codes, ...(type === "audio" ? { preferredAudioChosen: true } : {}) })
        const online = type === "audio" ? streamLanguages : undefined
        const listed = withStreamLanguages(tracks, online)
        const own = listed.filter(track => track.type === type)
        // while a source loads its language is the running one, afterwards the track that plays
        const playing = tracks.filter(track => track.type === type)
        const awaited = online?.switching || !playing.length ? online?.language : undefined
        const noteOf = (lang: string) => Object.entries(online?.notes ?? {}).find(([code]) => sameLanguage(code, lang))?.[1]
        const later = t("From the next episode that has it", "Ab der nächsten Folge, die sie hat")
        const names = trackChoices(own, t)
        const { wishes, others, missing } = languageRows(listed, type, saved[type], settings.preferredSubtitleBlacklist, appLanguage)
        // a pick counts for this episode and is the language the next ones start with; "Off" stays with this anime
        const trackRow = (track: PlayerTrack, name: string): TrackRow => ({
            key: online ? `lang-${name}` : `track-${track.id}`,
            name,
            checked: type === "sub" ? track.id === subId
                : awaited ? sameLanguage(track.lang, awaited) : track.id === audioId || (playing.length === 1 && track.id === playing[0]!.id),
            ...(online?.switching && awaited && sameLanguage(track.lang, awaited) ? { note: t("Switching …", "Wird gewechselt …"), busy: true }
                : fromOtherSource(track) && !onStreamLanguage ? { note: later } : { info: noteOf(track.lang) }),
            onPress: () => {
                // the page keeps the language once its source plays
                if (fromOtherSource(track) && onStreamLanguage) return onStreamLanguage(track.lang)
                const codes = rememberedCodes(track)
                if (codes) save(codes)
                if (fromOtherSource(track)) onWishLanguage?.(type, track.lang)
                else if (type === "sub") onSubtitle(track)
                else onAudio(track)
            },
        })
        const wishRow = ({ codes, en, de, next }: WishLanguage): TrackRow => ({
            key: codes,
            name: t(en, de),
            // before the tracks are known nothing is missing yet
            note: !tracks.length ? undefined : next ? later : t("not in this episode", "nicht in dieser Folge"),
            checked: false,
            onPress: () => {
                save(codes)
                onWishLanguage?.(type, languageList(codes)[0])
            },
        })
        return [
            ...(type === "sub" ? [{ key: "off", name: t("Off", "Aus"), checked: subId <= 0, onPress: () => onSubtitle(null) }] : []),
            ...wishes.map(wish => wish.track
                ? trackRow(wish.track, names.find(choice => choice.track === wish.track)?.name ?? t(wish.en, wish.de))
                : wishRow(wish)),
            ...names.filter(choice => others.includes(choice.track)).map(({ track, name }) => trackRow(track, name)),
            ...missing.map(wishRow),
        ]
    }
    // tracks known and none is a subtitle: "German: not in this episode" alone read as "no subtitles at all"
    const noSubtitles = tracks.length > 0 && !tracks.some(track => track.type === "sub")
    const subtitles = <TrackList key="sub" title={title.sub} rows={rowsOf("sub")}
        head={noSubtitles ? t("This episode has no subtitles to choose. With Sub they are usually part of the picture.", "Diese Folge hat keine wählbaren Untertitel. Bei Sub sind sie meist fest im Bild.") : undefined} />
    const audio = <TrackList key="audio" title={title.audio} rows={rowsOf("audio")} foot={t("Also applies to the next episodes.", "Gilt auch für die nächsten Folgen.")} />
    const look = <LookRows area={area} settings={settings} onChange={setSettings} kind={subtitleKind} playing={subId > 0} assStyles={assStyles} />
    const reset = <ResetButton onPress={() => setSettings(resetLook(settings))} />

    const lookButton = <LookButton open={lookOpen} onPress={() => onLook(!lookOpen)} />
    const lookIn = still ? undefined : lookFade

    if (area.kind === "wide") return (
        <View style={{ height: room }}>
            <View className="flex-row items-center" style={{ height: WINDOW_HEAD, columnGap: WINDOW_GAP }}>
                <ColumnTitle className="flex-1">{title.sub}</ColumnTitle>
                <View className="min-w-0 flex-1 flex-row items-center">
                    <ColumnTitle className="flex-1">{title.audio}</ColumnTitle>
                    {!lookOpen && <>{lookButton}<CloseButton onPress={close} /></>}
                </View>
                {/* the button keeps its place at the right: a second tap closes the look and never resets it */}
                {lookOpen && <View className="flex-row items-center" style={{ width: area.lookWidth }}>
                    {reset}
                    <View className="flex-1" />
                    {lookButton}
                    <CloseButton onPress={close} />
                </View>}
            </View>
            <View className="min-h-0 flex-1 flex-row" style={{ columnGap: WINDOW_GAP }}>
                <View className={cn(CARD, "min-w-0 flex-1")}>{subtitles}</View>
                <View className={cn(CARD, "min-w-0 flex-1")}>{audio}</View>
                {lookOpen && <Animated.View entering={lookIn} style={{ width: area.lookWidth }}>
                    <View className={cn(CARD, "flex-1")}><MenuScrollArea style={{ flex: 1 }}>{look}</MenuScrollArea></View>
                </Animated.View>}
            </View>
        </View>
    )

    const lists = <View className={cn("flex-row", !lookOpen && "min-h-0 flex-1")} style={{ columnGap: WINDOW_GAP }}>
        {[{ name: title.sub, list: subtitles }, { name: title.audio, list: audio }].map(({ name, list }) => (
            <View key={name} className="min-w-0 flex-1">
                <CardTitle className="mt-0">{name}</CardTitle>
                <View className={cn(CARD, !lookOpen && "min-h-0 flex-1")} style={lookOpen ? { height: 4 * WINDOW_ROW + 8 } : undefined}>{list}</View>
            </View>
        ))}
    </View>
    return (
        <View style={{ height: room }}>
            <View className="flex-row items-center" style={{ height: WINDOW_HEAD }}>
                <ColumnTitle className="flex-1">{t("Subtitles & audio", "Untertitel & Ton")}</ColumnTitle>
                {area.kind === "narrow" && lookButton}
                <CloseButton onPress={close} />
            </View>
            {area.kind === "sheet"
                ? <>
                    {lists}
                    <View className="flex-row items-center justify-between" style={{ height: LOOK_ROW }}>{lookButton}{lookOpen && reset}</View>
                    {lookOpen && <Animated.View entering={lookIn} style={{ flex: 1, minHeight: 0 }}>
                        <View className={cn(CARD, "min-h-0 flex-1")}><MenuScrollArea style={{ flex: 1 }}>{look}</MenuScrollArea></View>
                    </Animated.View>}
                </>
                : !lookOpen ? lists : <MenuScrollArea style={{ flex: 1 }}>
                    {lists}
                    <View className="mt-1 flex-row items-center" style={{ minHeight: WINDOW_HEAD }}>
                        <CardTitle className="mb-0 mt-0 min-w-0 flex-1">{title.look}</CardTitle>
                        {reset}
                    </View>
                    <View className={CARD}>{look}</View>
                </MenuScrollArea>}
        </View>
    )
}

/** note = why it cannot play now (the name turns grey), info = where it comes from */
type TrackRow = { key: string, name: string, note?: string, info?: string, busy?: boolean, checked: boolean, onPress: () => void }

// a slow drag starts on a row; claimed here, the scroll view still takes it over (select.tsx)
const claimTouch = () => true

/** One of the window's lists, opening with its chosen row in view */
function TrackList({ title, rows, head, foot }: { title: string, rows: TrackRow[], head?: string, foot?: string }) {
    const colors = useThemeColors()
    const scroll = React.useRef<ScrollViewInstance>(null)
    const place = React.useRef<{ visible?: number, row?: { y: number, height: number }, done?: boolean }>({})
    const showChosen = () => {
        const { visible, row, done } = place.current
        if (done || !visible || !row) return
        place.current.done = true
        const y = selectStartOffset({ ...row, content: Infinity, visible })
        if (y > 0) scroll.current?.scrollTo({ y, animated: false })
    }
    return (
        <ScrollView ref={scroll} style={{ flex: 1 }} nestedScrollEnabled overScrollMode="never"
            onLayout={e => {
                place.current.visible = e.nativeEvent.layout.height
                showChosen()
            }}>
            {!!head && <Text className="mx-3 mb-1 mt-3 text-xs leading-[16px] text-sm-text-muted">{head}</Text>}
            <View accessibilityRole="radiogroup" accessibilityLabel={title} onStartShouldSetResponder={claimTouch} className="p-1">
                {rows.map(row => (
                    <Pressable key={row.key} accessibilityRole="radio" accessibilityState={{ checked: row.checked, busy: row.busy }}
                        accessibilityLabel={[title, row.name, row.note ?? row.info].filter(Boolean).join(", ")}
                        onPress={row.onPress}
                        onLayout={row.checked ? e => {
                            place.current.row = { y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height }
                            showChosen()
                        } : undefined}
                        className={cn("min-h-12 flex-row items-center gap-1 rounded-surface-sm px-2 py-1", row.checked ? "bg-sm-accent-soft" : "active:bg-white/10")}>
                        <View className="min-w-0 flex-1">
                            <Text numberOfLines={3} className={cn("text-[15px] leading-[19px]", row.checked ? "font-semibold" : "font-medium", !!row.note && "text-sm-text-muted")}>{row.name}</Text>
                            {!!(row.note ?? row.info) && <Text className="text-xs leading-[15px] text-sm-text-muted">{row.note ?? row.info}</Text>}
                        </View>
                        {row.checked && <Check size={18} color={colors.smAccent} />}
                    </Pressable>
                ))}
            </View>
            {!!foot && <Text className="mx-3 mb-3 mt-1 text-xs leading-[16px] text-sm-text-muted">{foot}</Text>}
        </ScrollView>
    )
}

type LookProps = {
    settings: VideoCoreSettings
    onChange: (settings: VideoCoreSettings) => void
    kind: SubtitleKind | null
}

/** Size, height, delay, colour, background and shadow (ASS: outline); every tap shows on the picture at once */
function LookRows({ area, settings, onChange, kind, playing, assStyles }: LookProps & { area: MenuWindow, playing: boolean, assStyles: number }) {
    const t = useTr()
    const language = useAtomValue(appLanguageAtom)
    const wide = area.kind === "wide"
    const { fontScale } = useRealWindow()
    const works = lookRows(kind, playing, assStyles)
    const ass = kind === "ass"
    const caption = captionLook(settings)
    const style = subtitleLook(settings)
    // an ASS track keeps its own colours until one is chosen here
    const setStyle = (patch: Partial<typeof style>) => onChange(withSubtitleLook(settings, { ...patch, enabled: true }))
    const setCaption = (patch: Partial<typeof caption>) => onChange(withCaptionLook(settings, patch))

    const screen = deviceScreen()
    const percent = sizePercent(settings, kind, screen)
    const smaller = stepPercent(percent, -1)
    const larger = stepPercent(percent, 1)
    const setPercent = (value: number | null) => value !== null && onChange(withSizePercent(settings, kind, value, screen))
    const height = settings.subtitleHeight ?? 0
    const lower = stepHeight(height, -1)
    const higher = stepHeight(height, 1)
    const heightText = (value: number) => value > 0 ? `+${value}` : `${value}`.replace("-", "−")
    const setHeight = (value: number | null) => value !== null && onChange({ ...settings, subtitleHeight: value })
    const delay = settings.subtitleDelay ?? 0

    const labels = { size: t("[subtitle] Size", "Größe"), height: t("Subtitle height", "Höhe"), delay: t("Delay", "Versatz") }
    const text = {
        colour: t("Text color", "Textfarbe"), background: t("[subtitle] Background", "Hintergrund"), shadow: ass ? t("Outline", "Kontur") : t("Shadow", "Schatten"),
        bold: t("Bold", "Fett"), none: t("None", "Ohne"),
    }
    const layout = lookLayout({
        labels: { size: labels.size, height: labels.height, rows: [labels.delay, text.colour, text.background, text.shadow] },
        width: (wide ? area.lookWidth : area.width - 2 * WINDOW_PAD) - 2 * CARD_PAD, wide, fontScale,
    })
    const size = (
        <Stepper value={`${percent} %`} disabled={!works.size}
            down={{ icon: Minus, label: `${labels.size}, ${smaller ?? percent} %`, disabled: smaller === null, onPress: () => setPercent(smaller) }}
            up={{ icon: Plus, label: `${labels.size}, ${larger ?? percent} %`, disabled: larger === null, onPress: () => setPercent(larger) }} />
    )
    const place = (
        <Stepper value={heightText(height)} disabled={!works.place}
            down={{ icon: ArrowDown, label: `${labels.height}, ${lower ?? HEIGHT_MIN}`, disabled: lower === null, onPress: () => setHeight(lower) }}
            up={{ icon: ArrowUp, label: `${labels.height}, ${higher ?? HEIGHT_MAX}`, disabled: higher === null, onPress: () => setHeight(higher) }} />
    )
    const delayStep = (step: number) => {
        const name = `${step < 0 ? "−" : "+"}${formatNumber(Math.abs(step), language, 1)}`
        return <Chip key={step} name={name} label={`${labels.delay}, ${name} s`} disabled={!works.place} style={{ flex: 1 }}
            onPress={() => onChange({ ...settings, subtitleDelay: stepDelay(delay, step) })} />
    }

    // a line on its own box has no shadow (mpv)
    const noShadow = !works.style || (!ass && caption.backgroundOpacity > 0)
    const shadowWidth = layout.control - (wide ? switchRoom(text.bold, fontScale) : 0)
    const names = <T extends number>(options: MenuOption<T>[]) => options.map(option => ({ value: option.value, name: option.value === 0 ? text.none : optionText(option, t) }))
    const shadow = ass
        ? <ChipRow label={text.shadow} width={shadowWidth} options={names(SUBTITLE_OUTLINES)} value={style.enabled ? style.outline : null} disabled={!works.style} onChange={outline => setStyle({ outline })} />
        : <ChipRow label={t("Text shadow", "Textschatten")} width={shadowWidth} options={names(CAPTION_SHADOWS)} value={caption.textShadow} disabled={noShadow} onChange={textShadow => setCaption({ textShadow })} />
    const colour = ass ? (style.enabled ? style.primaryColor : null) : caption.textColor
    const bold = <BoldSwitch settings={settings} onChange={onChange} kind={kind} disabled={!works.style} row={!wide} />
    return (
        <Group>
            {layout.size !== null ? (
                <View className="flex-row items-center" style={{ minHeight: WINDOW_ROW, columnGap: LOOK_GAP, paddingHorizontal: CARD_PAD }}>
                    <LookLabel style={{ minWidth: layout.size, flexShrink: 0 }} disabled={!works.size}>{labels.size}</LookLabel>
                    {size}
                    <LookLabel style={{ flex: 1, textAlign: "right" }} disabled={!works.place}>{labels.height}</LookLabel>
                    {place}
                </View>
            ) : [
                <LookRow key="size" label={labels.size} disabled={!works.size} end>{size}</LookRow>,
                <LookRow key="height" label={labels.height} disabled={!works.place} end>{place}</LookRow>,
            ]}
            <LookRow label={labels.delay} width={layout.label} disabled={!works.place}>
                <View className="min-w-0 flex-1 flex-row items-center" style={{ columnGap: CHIP_GAP }}>
                    {[-0.5, -0.1].map(delayStep)}
                    <Text accessibilityLiveRegion="polite" className="text-center text-sm font-semibold" style={{ width: valueWidth(fontScale), fontVariant: ["tabular-nums"] }}>{formatNumber(delay, language, 1).replace("-", "−")} s</Text>
                    {[0.1, 0.5].map(delayStep)}
                </View>
            </LookRow>
            <LookRow label={text.colour} width={layout.label} disabled={!works.style}>
                <View accessibilityRole="radiogroup" className="flex-1 flex-row flex-wrap">
                    {LOOK_COLORS.map(option => (
                        <ColourField key={option.value} color={option.value} label={optionText(option, t)} width={layout.control >= 8 * 38 ? "12.5%" : "25%"}
                            checked={colour?.toUpperCase() === option.value} disabled={!works.style}
                            onPress={() => ass ? setStyle({ primaryColor: option.value }) : setCaption({ textColor: option.value })} />
                    ))}
                </View>
            </LookRow>
            {works.background && (
                <LookRow label={text.background} width={layout.label} disabled={!works.style}>
                    <ChipRow label={text.background} width={layout.control} value={caption.backgroundOpacity} disabled={!works.style}
                        options={CAPTION_BACKGROUND_OPACITIES.map(({ value }) => ({ value, name: value === 0 ? text.none : `${Math.round(value * 100)} %` }))}
                        onChange={backgroundOpacity => setCaption({ backgroundOpacity })} />
                </LookRow>
            )}
            <LookRow label={text.shadow} width={layout.label} disabled={!works.style}>
                <View className="min-w-0 flex-1" style={{ opacity: noShadow && works.style ? 0.4 : 1 }}>{shadow}</View>
                {wide && bold}
            </LookRow>
            {!wide && bold}
            {works.own && (
                <Text className="my-2 text-[13px] leading-[18px] text-sm-text-muted" style={{ marginHorizontal: CARD_PAD }}>
                    {t("This episode has its own subtitle look. Size, height and delay still work.",
                        "Diese Folge bringt ihr eigenes Aussehen mit. Größe, Höhe und Versatz wirken trotzdem.")}
                </Text>
            )}
        </Group>
    )
}

function LookLabel({ children, disabled, style }: { children: React.ReactNode, disabled?: boolean, style: { width?: number, minWidth?: number, flexShrink?: number, flex?: number, textAlign?: "right" } }) {
    return <Text numberOfLines={2} className="text-sm leading-[17px] text-sm-text-muted" style={[style, { opacity: disabled ? 0.4 : 1 }]}>{children}</Text>
}

/** A labelled row of the look; `width` = label in its own column (null = above the control), `end` = the control at the right edge */
function LookRow({ label, width, disabled, end, children }: { label: string, width?: number | null, disabled?: boolean, end?: boolean, children: React.ReactNode }) {
    const above = !end && width === null
    return (
        <View className={above ? "pt-2" : "flex-row items-center"} style={{ minHeight: WINDOW_ROW, columnGap: LOOK_GAP, paddingHorizontal: CARD_PAD }}>
            <LookLabel style={end ? { flex: 1 } : above ? {} : { width: width ?? undefined }} disabled={disabled}>{label}</LookLabel>
            <View className={cn("flex-row items-center", !end && !above && "min-w-0 flex-1")} style={{ opacity: disabled ? 0.4 : 1 }}>{children}</View>
        </View>
    )
}

type RoundButtonProps = { icon: Icon, label: string, disabled: boolean, onPress: () => void }

/** One step down or up */
function RoundButton({ icon: StepIcon, label, disabled, onPress }: RoundButtonProps) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
            className="size-12 items-center justify-center active:opacity-60" style={disabled ? { opacity: 0.4 } : undefined}>
            <View className="size-9 items-center justify-center rounded-full bg-sm-surface-control"><StepIcon size={18} color={colors.smText} /></View>
        </Pressable>
    )
}

/** − value +: the buttons say the value they lead to */
function Stepper({ value, down, up, disabled }: { value: string, down: RoundButtonProps, up: RoundButtonProps, disabled?: boolean }) {
    const { fontScale } = useRealWindow()
    return (
        <View className="flex-row items-center">
            <RoundButton {...down} disabled={down.disabled || !!disabled} />
            <Text accessibilityLiveRegion="polite" className="text-center text-sm font-semibold"
                style={{ width: valueWidth(fontScale), fontVariant: ["tabular-nums"], opacity: disabled ? 0.4 : 1 }}>{value}</Text>
            <RoundButton {...up} disabled={up.disabled || !!disabled} />
        </View>
    )
}

/** A value to tap, 36dp high in its 48dp; the chosen one is tinted with an accent line. Without `checked` it is a button */
function Chip({ name, label, checked, disabled, style, onPress }: {
    name: string
    label: string
    checked?: boolean
    disabled?: boolean
    style?: { flex?: number, flexGrow?: number, width?: number }
    onPress: () => void
}) {
    const colors = useThemeColors()
    const choice = checked !== undefined
    return (
        <Pressable accessibilityRole={choice ? "radio" : "button"} accessibilityState={choice ? { checked, disabled: !!disabled } : { disabled: !!disabled }}
            accessibilityLabel={label} disabled={disabled} onPress={onPress} className="h-12 justify-center active:opacity-60" style={[{ minWidth: 40 }, style]}>
            <View className={cn("h-9 items-center justify-center rounded-lg", checked ? "bg-sm-accent-soft" : "bg-sm-surface-control")}
                style={{ borderWidth: 1.5, borderColor: checked ? colors.smAccentStrong : "transparent", paddingHorizontal: 6 }}>
                <Text numberOfLines={1} className={checked ? "font-semibold" : "font-medium"} style={{ fontSize: CHIP_FONT, fontVariant: ["tabular-nums"] }}>{name}</Text>
            </View>
        </Pressable>
    )
}

/** One of a few values in `width` dp: side by side, or in even columns where a word would be cut (chipColumns) */
function ChipRow<T extends number>({ label, options, value, disabled, width, onChange }: {
    label: string
    options: { value: T, name: string }[]
    /** null = none of them is in effect */
    value: T | null
    disabled?: boolean
    width: number
    onChange: (value: T) => void
}) {
    const { fontScale } = useRealWindow()
    const columns = chipColumns(options.map(option => option.name), width, fontScale)
    const single = columns === options.length
    return (
        <View accessibilityRole="radiogroup" accessibilityLabel={label} className={cn("flex-row", !single && "flex-wrap")} style={{ width, columnGap: CHIP_GAP }}>
            {options.map(option => (
                <Chip key={option.value} name={option.name} label={`${label}, ${option.name}`} checked={option.value === value} disabled={disabled}
                    style={single ? { flexGrow: 1 } : { width: Math.floor((width - CHIP_GAP * (columns - 1)) / columns) }} onPress={() => onChange(option.value)} />
            ))}
        </View>
    )
}

function ColourField({ color, label, checked, disabled, width, onPress }: { color: string, label: string, checked: boolean, disabled?: boolean, width: "12.5%" | "25%", onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="radio" accessibilityState={{ checked, disabled: !!disabled }} accessibilityLabel={label} disabled={disabled} onPress={onPress}
            className="h-12 items-center justify-center active:opacity-60" style={{ width }}>
            <View className="size-9 items-center justify-center rounded-full" style={{ borderWidth: 2, borderColor: checked ? colors.smAccent : "transparent" }}>
                <View className="size-[26px] rounded-full" style={{ backgroundColor: color, borderWidth: 1, borderColor: colors.smLineStrong }} />
            </View>
        </Pressable>
    )
}

/** `row` = a row of its own, else small behind the shadow */
function BoldSwitch({ settings, onChange, kind, disabled, row }: LookProps & { disabled: boolean, row: boolean }) {
    const t = useTr()
    const style = subtitleLook(settings)
    const checked = kind === "ass" ? style.enabled && !!style.bold : captionLook(settings).bold
    return (
        <Pressable accessibilityRole="switch" accessibilityLabel={t("Bold", "Fett")} accessibilityState={{ checked, disabled }} disabled={disabled}
            onPress={() => onChange(kind === "ass" ? withSubtitleLook(settings, { bold: !checked, enabled: true }) : withCaptionLook(settings, { bold: !checked }))}
            className={cn("h-12 flex-row items-center gap-2 active:opacity-60", row ? "justify-between px-3" : "pl-2")} style={disabled ? { opacity: 0.4 } : undefined}>
            <Text className="text-sm text-sm-text-muted">{t("Bold", "Fett")}</Text>
            <Toggle checked={checked} />
        </Pressable>
    )
}

function LookButton({ open, onPress }: { open: boolean, onPress: () => void }) {
    const t = useTr()
    const colors = useThemeColors()
    const Chevron = open ? ChevronUp : ChevronDown
    return (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onPress} hitSlop={4} className="min-h-10 shrink justify-center px-1 active:opacity-60">
            <View className={cn("min-h-8 flex-row items-center gap-1 rounded-full pl-3 pr-2", open ? "bg-sm-accent-soft" : "bg-sm-surface-control")}>
                <Text numberOfLines={1} className="shrink text-[13px] font-medium">{t("Subtitle look", "Aussehen")}</Text>
                <Chevron size={16} color={open ? colors.smAccent : colors.smTextSubtle} />
            </View>
        </Pressable>
    )
}

function ResetButton({ onPress }: { onPress: () => void }) {
    const t = useTr()
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={`${t("Subtitle look", "Aussehen")}: ${t("Reset", "Zurücksetzen")}`} onPress={onPress}
            hitSlop={4} className="h-10 justify-center px-1 active:opacity-60">
            <View className="h-8 justify-center rounded-full bg-sm-surface-control px-3">
                <Text numberOfLines={1} className="text-[13px] font-medium">{t("Reset", "Zurücksetzen")}</Text>
            </View>
        </Pressable>
    )
}

/* ── Building blocks ──────────────────────────────────────────────────── */

type Icon = React.ComponentType<{ size?: number, color?: string }>

const ROW = "min-h-12 w-full flex-row items-center gap-2 rounded-surface-sm px-3 py-1 active:bg-sm-surface-control"
const ROW_LABEL = "min-w-0 flex-1 text-[15px] leading-[19px]"
const CARD = "overflow-hidden rounded-surface bg-sm-surface-raised"

/** Between two rows of a card; takes no height */
function Divider() {
    const colors = useThemeColors()
    return <View pointerEvents="none" className="absolute top-0" style={{ left: CARD_PAD, right: CARD_PAD, height: 1, backgroundColor: colors.smLine }} />
}

/** Rows of a card, a fine line between them */
function Group({ children }: { children: React.ReactNode }) {
    return <>{React.Children.toArray(children).map((child, index) => <View key={index}>{child}{index > 0 && <Divider />}</View>)}</>
}

/** Above a card */
function CardTitle({ children, className }: { children: React.ReactNode, className?: string }) {
    return <Text accessibilityRole="header" className={cn("mx-3 mb-1 mt-3 text-[13px] font-medium leading-[17px] text-sm-text-muted", className)}>{children}</Text>
}

/** What is changed most, as a field of its own: label, below it the value */
function FieldButton({ label, value, onPress }: { label: string, value?: string, onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} onPress={onPress}
            className="w-full flex-row items-center gap-2 px-3 py-2 active:bg-sm-surface-control" style={{ minHeight: 60 }}>
            <View className="min-w-0 flex-1">
                <Text className="text-[13px] leading-[17px] text-sm-text-muted">{label}</Text>
                {!!value && <Text numberOfLines={1} className="text-[17px] font-semibold leading-[23px]" style={{ fontVariant: ["tabular-nums"] }}>{value}</Text>}
            </View>
            <ChevronRight size={16} color={colors.smTextSubtle} />
        </Pressable>
    )
}

/** A title of the window's columns */
function ColumnTitle({ children, className }: { children: React.ReactNode, className?: string }) {
    return <Text accessibilityRole="header" numberOfLines={1} className={cn("min-w-0 pl-3 text-base font-semibold leading-[21px]", className)}>{children}</Text>
}

/** Opens a choice: its value and a chevron on the right */
function LinkRow({ label, value, onPress }: { label: string, value?: string, onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} onPress={onPress} className={ROW}>
            <Text className={ROW_LABEL}>{label}</Text>
            {!!value && <Text numberOfLines={1} className="shrink-0 text-sm text-sm-text-muted" style={{ maxWidth: "45%", fontVariant: ["tabular-nums"] }}>{value}</Text>}
            <ChevronRight size={16} color={colors.smTextSubtle} />
        </Pressable>
    )
}

/** Does something at once; `chevron` = leads to a choice first */
function ActionRow({ icon: RowIcon, label, disabled, chevron, onPress }: { icon: Icon, label: string, disabled?: boolean, chevron?: boolean, onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} className={ROW} style={disabled ? { opacity: 0.6 } : undefined}>
            <RowIcon size={20} color={colors.smTextMuted} />
            <Text className={ROW_LABEL}>{label}</Text>
            {chevron && <ChevronRight size={16} color={colors.smTextSubtle} />}
        </Pressable>
    )
}

/** The whole row flips */
function SwitchRow({ label, checked, onChange }: { label: string, checked: boolean, onChange: (value: boolean) => void }) {
    return (
        <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked }} onPress={() => onChange(!checked)} className={ROW}>
            <Text className={ROW_LABEL}>{label}</Text>
            <Toggle checked={checked} />
        </Pressable>
    )
}

/** The 38×22 switch of the web sheet */
function Toggle({ checked }: { checked: boolean }) {
    const colors = useThemeColors()
    const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: withTiming(checked ? 16 : 0, { duration: 150 }) }] }), [checked])
    return (
        <View style={{
            width: 38, height: 22, borderRadius: 999, padding: 3,
            backgroundColor: checked ? colors.smAccentStrong : colors.smSurfaceControl,
            borderWidth: checked ? 0 : 1, borderColor: colors.smLineStrong,
        }}>
            <Animated.View style={[{
                width: 16, height: 16, borderRadius: 999, marginTop: checked ? 0 : -1, marginLeft: checked ? 0 : -1,
                backgroundColor: checked ? "#fff" : colors.smTextMuted,
            }, thumb]} />
        </View>
    )
}

/** The player's own volume (player-volume.tsx): linear in loudness, like the slider under the speaker */
function VolumeRow({ value, onChange }: { value: number, onChange: (value: number) => void }) {
    const t = useTr()
    const level = sliderFromVolume(value, false)
    return (
        <View className="min-h-12 w-full flex-row items-center gap-2 px-3">
            <Text className="text-[15px] leading-[19px]" style={{ maxWidth: "45%" }}>{t("Volume", "Lautstärke")}</Text>
            <View className="min-w-0 flex-1">
                <Slider value={level} min={0} max={1} step={0.01} onValueChange={next => onChange(volumeFromSlider(next))} accessibilityLabel={t("Volume", "Lautstärke")} />
            </View>
            <Text numberOfLines={1} className="w-14 text-right text-sm text-sm-text-muted" style={{ fontVariant: ["tabular-nums"] }}>{Math.round(level * 100)} %</Text>
        </View>
    )
}

/** The height the open menu leaves a page (the surface's room inside its padding), set by PlayerMenu */
const MenuRoom = React.createContext(0)

function MenuScrollArea({ style, children }: { style: { flex?: number, flexShrink?: number, width?: number }, children: React.ReactNode }) {
    return (
        <ScrollView style={{ ...style, flexGrow: style.flex ? 1 : 0 }} nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} overScrollMode="never">
            {children}
        </ScrollView>
    )
}

/**
 * A page: its head (title, Back) stays on top, the rest scrolls under it in the page's own scroll area, which starts at
 * the top whenever the page opens (a new page is a new scroll area).
 */
function MenuScroll({ head, children }: { head: React.ReactNode, children: React.ReactNode }) {
    const room = React.use(MenuRoom)
    return (
        <View style={{ maxHeight: room }}>
            {head}
            <MenuScrollArea style={{ flexShrink: 1 }}>{children}</MenuScrollArea>
        </View>
    )
}

/** A choice of the settings: Back with its title and the X, always in view above the rows */
function Page({ title, onBack, onClose, children }: { title: string, onBack?: () => void, onClose: () => void, children: React.ReactNode }) {
    const colors = useThemeColors()
    const t = useTr()
    return (
        <MenuScroll head={
            <View className="flex-row items-center" style={{ minHeight: WINDOW_HEAD }}>
                {onBack ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={t(`Back: ${title}`, `Zurück: ${title}`)} onPress={onBack} hitSlop={4}
                        className="min-h-10 min-w-0 flex-1 flex-row items-center rounded-lg px-1 active:bg-white/10">
                        <View className="w-8"><ChevronLeft size={20} color={colors.smText} /></View>
                        <Text className="min-w-0 flex-1 text-base font-semibold">{title}</Text>
                    </Pressable>
                ) : <ColumnTitle className="flex-1">{title}</ColumnTitle>}
                <CloseButton onPress={onClose} />
            </View>
        }>
            {children}
        </MenuScroll>
    )
}

function CloseButton({ onPress }: { onPress: () => void }) {
    const colors = useThemeColors()
    const t = useTr()
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={t("Close", "Schließen")} onPress={onPress} hitSlop={4}
            className="size-10 items-center justify-center rounded-full active:bg-white/10">
            <XIcon size={20} color={colors.smText} />
        </Pressable>
    )
}

/** Rows two by two; `lines` = a fine line between them */
function Pairs({ lines, children }: { lines?: boolean, children: React.ReactNode }) {
    return (
        <View className="flex-row flex-wrap">
            {React.Children.toArray(children).map((child, index) => <View key={index} style={{ width: "50%" }}>{child}{lines && index > 1 && <Divider />}</View>)}
        </View>
    )
}

/** The rows of a choice on their card: two by two where the window is wide */
function Choices({ wide, children }: { wide?: boolean, children: React.ReactNode }) {
    return <View className={cn(CARD, "p-1")}>{wide ? <Pairs>{children}</Pairs> : children}</View>
}

/** The chosen one is tinted with a check at its end, as in the languages (TrackList) */
function OptionRow({ checked, label, note, onPress }: { checked: boolean, label: string, note?: string, onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="radio" accessibilityState={{ checked }} onPress={onPress}
            className={cn("min-h-12 flex-row items-center gap-1 rounded-surface-sm px-2 py-2", checked ? "bg-sm-accent-soft" : "active:bg-white/10")}>
            <View className="min-w-0 flex-1">
                <Text numberOfLines={2} className={checked ? "font-semibold" : "font-medium"}>{label}</Text>
                {!!note && <Text className="text-xs leading-[15px] text-sm-text-muted">{note}</Text>}
            </View>
            {checked && <Check size={18} color={colors.smAccent} />}
        </Pressable>
    )
}

/** A stream addon's stream: every line of its name and description, as the addon writes them */
function StreamOptionRow({ checked, choice, onPress }: { checked: boolean, choice: StreamChoice, onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="radio" accessibilityState={{ checked }} onPress={onPress}
            className={cn("min-h-12 flex-row items-center gap-2 rounded-surface-sm px-2 py-2.5", checked ? "bg-sm-accent-soft" : "active:bg-white/10")}>
            <View className="min-w-0 flex-1 gap-1">
                <Text className={checked ? "font-semibold" : "font-medium"}>{choice.name}</Text>
                {!!choice.description && <Text className="text-[13px] leading-[18px] text-sm-text-muted">{choice.description}</Text>}
            </View>
            {checked && <Check size={18} color={colors.smAccent} />}
        </Pressable>
    )
}

/** One of many values, wrapped over as many lines as they need */
function Chips<T extends string>({ label, options, value, onChange }: { label: string, options: MenuOption<T>[], value: string, onChange: (value: T) => void }) {
    const t = useTr()
    return (
        <View accessibilityRole="radiogroup" accessibilityLabel={label} className="mx-3 flex-row flex-wrap" style={{ columnGap: CHIP_GAP }}>
            {options.map(option => {
                const name = optionText(option, t)
                return <Chip key={option.value} name={name} label={name} checked={option.value === value} onPress={() => onChange(option.value)} />
            })}
        </View>
    )
}

/** The pages' notes: 14dp, muted (`menu-section p`) */
function Para({ children, className }: { children: React.ReactNode, className: string }) {
    return <Text className={cn("text-sm leading-[20px] text-sm-text-muted", className)}>{children}</Text>
}

/** `.vc-phone-page-label` */
function PageLabel({ children }: { children: React.ReactNode }) {
    return <Text className="mx-3 mb-1 mt-3 text-[13px] font-medium text-sm-text-muted">{children}</Text>
}

/** A text setting on its page: edits a draft, written only on Apply; Cancel brings the stored value back */
function TextField({ label, help, placeholder, value, validate, onApply, secret }: {
    /** a key: dots instead of letters (type="password") */
    secret?: boolean
    label: string
    help: string
    placeholder: string
    value: string
    validate?: (value: string) => string
    onApply: (value: string) => void
}) {
    const colors = useThemeColors()
    const t = useTr()
    const [draft, setDraft] = React.useState(value)
    const [editing, setEditing] = React.useState(false)
    // the stored value changed (the server answered): the field shows it, unless something is being typed
    const [known, setKnown] = React.useState(value)
    if (known !== value) {
        setKnown(value)
        if (!editing) setDraft(value)
    }
    const error = editing ? validate?.(draft) || "" : ""
    const apply = () => {
        if (error || !editing) return
        setEditing(false)
        onApply(draft)
    }
    return (
        <View className="mx-3 my-3">
            <Text className="text-[15px] font-medium">{label}</Text>
            <Para className="mt-0.5">{help}</Para>
            <TextInput {...accentInput}
                value={draft}
                onChangeText={text => {
                    setDraft(text)
                    setEditing(true)
                }}
                placeholder={placeholder}
                placeholderTextColor={colors.smTextSubtle}
                accessibilityLabel={label}
                secureTextEntry={secret}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={apply}
                className="mt-2 min-h-12 rounded-surface-sm bg-sm-surface-control px-3 py-2 font-sans text-base text-sm-text"
                style={{ borderWidth: 1, borderColor: error ? "rgb(248, 113, 113)" : colors.smLineStrong }}
            />
            {!!error && <Text accessibilityRole="alert" className="mt-1.5 text-sm" style={{ color: "rgb(252, 165, 165)" }}>{error}</Text>}
            {editing && (
                <View className="mt-2 flex-row flex-wrap gap-2">
                    <Pressable accessibilityRole="button" className="min-h-12 flex-1 items-center justify-center rounded-lg bg-sm-surface-control active:opacity-60"
                        onPress={() => {
                            setDraft(value)
                            setEditing(false)
                        }}
                        style={{ minWidth: 128 }}>
                        <Text className="font-medium">{t("Cancel", "Abbrechen")}</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" disabled={!!error} onPress={apply}
                        className="min-h-12 flex-1 items-center justify-center rounded-lg bg-brand-500 active:bg-brand-600" style={{ minWidth: 128, opacity: error ? 0.5 : 1 }}>
                        <Text className="font-medium text-white">{t("Apply", "Übernehmen")}</Text>
                    </Pressable>
                </View>
            )}
        </View>
    )
}
