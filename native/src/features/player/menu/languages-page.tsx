import { rememberedCodes } from "../logic/player-menu-logic"
import { languageList, type PlayerTrack } from "../logic/player-logic"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { selectStartOffset } from "@/components/ui/select/select-start"
import { appLanguageAtom, useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { playerSettingsAtom } from "@/features/player/logic/video-core.atoms"
import { useAtom, useAtomValue } from "jotai"
import Check from "lucide-react-native/icons/check"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import ChevronUp from "lucide-react-native/icons/chevron-up"
import React from "react"
import { Pressable, ScrollView, type ScrollViewInstance, View } from "react-native"
import Animated, { Keyframe, ReduceMotion } from "react-native-reanimated"
import { sameLanguage } from "@/features/onlinestream/logic/onlinestream-languages"
import {
    languageRows,
    type MenuWindow,
    resetLook,
    WINDOW_GAP,
    WINDOW_HEAD,
    WINDOW_ROW,
    type WishLanguage,
    LOOK_ROW,
    fromOtherSource,
    withStreamLanguages,
} from "../logic/player-window-layout"
import { readableTrack, trackChoices } from "../logic/track-names"
import type { PlayerMenuProps } from "./menu-props"
import { MenuRoom, ColumnTitle, CloseButton, CARD, MenuScrollArea, CardTitle } from "./menu-rows"
import { LookRows } from "./subtitle-look"

/* the subtitle's look, opened with its button */
const lookFade = new Keyframe({ 0: { opacity: 0 }, 100: { opacity: 1 } }).duration(150).reduceMotion(ReduceMotion.System)

/**
 * Subtitles and audio side by side; the subtitle's look comes with its button, in landscape as a third column, in portrait
 * below. It stays open after every choice; the picture shows each change at once.
 */
export function LanguagesWindow({ tracks, audioId, subId, subtitleKind, assStyles = 0, onAudio, onSubtitle, onWishLanguage, streamLanguages, onStreamLanguage, close, area, lookOpen, onLook, still }: PlayerMenuProps & {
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
        const listed = withStreamLanguages(tracks.map(readableTrack), online)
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
                // as the source writes it too: only so the next episodes find it by themselves
                const own = tracks.find(other => other.type === track.type && other.id === track.id) ?? track
                const codes = [track, own].flatMap(each => languageList(rememberedCodes(each)))
                if (codes.length) save([...new Set(codes)].join(","))
                if (fromOtherSource(track)) onWishLanguage?.(type, track.lang)
                else if (type === "sub") onSubtitle(own)
                else onAudio(own)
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

// a slow drag starts on a row; claimed here, the scroll view still takes it over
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
