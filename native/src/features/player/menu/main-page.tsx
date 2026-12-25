import { speedName, fitLabel, boostLabel } from "../logic/player-menu-logic"
import { type SleepTimer, runningQuality, sleepTimerRemainingMs } from "../logic/player-logic"
import { cn } from "@/components/ui/core/styling"
import { type Translate, useTr } from "@/lib/language/app-language"
import {
    playerAutoNextAtom,
    playerAutoPlayVideoAtom,
    autoSkipOpeningsAtom,
    playerBeautifyImageAtom,
    playerSleepTimerAtom,
    playerStoredVolumeBoostAtom,
    playerVideoFitAtom,
} from "@/features/player/logic/video-core.atoms"
import { useAtom, useAtomValue } from "jotai"
import Bookmark from "lucide-react-native/icons/bookmark"
import BookmarkCheck from "lucide-react-native/icons/bookmark-check"
import Cast from "lucide-react-native/icons/cast"
import Download from "lucide-react-native/icons/download"
import ExternalLink from "lucide-react-native/icons/external-link"
import PictureInPicture2 from "lucide-react-native/icons/picture-in-picture-2"
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal"
import React from "react"
import { View } from "react-native"
import { useRealWindow } from "../logic/page-window"
import { keepRowOf } from "../logic/keep-stream"
import { type MenuEntry, menuEntries, pairsFit, WINDOW_GAP, WINDOW_HEAD } from "../logic/player-window-layout"
import type { MenuPageProps } from "./menu-props"
import {
    LinkRow,
    FieldButton,
    SwitchRow,
    ActionRow,
    VolumeRow,
    MenuScroll,
    ColumnTitle,
    CloseButton,
    CARD,
    Group,
    CardTitle,
    Pairs,
} from "./menu-rows"

/** What is left of the sleep timer in ms, read when the page opens and every 15 s from then on. */
function useSleepRemaining(sleepTimer: SleepTimer) {
    const [now, setNow] = React.useState(0)
    React.useEffect(() => {
        const tick = () => setNow(Date.now())
        const first = setTimeout(tick, 0)
        const timer = setInterval(tick, 15_000)
        return () => {
            clearTimeout(first)
            clearInterval(timer)
        }
    }, [sleepTimer])
    return now ? sleepTimerRemainingMs(sleepTimer, now) : null
}

function sleepTimerLabel(sleepTimer: SleepTimer, remaining: number | null, t: Translate) {
    if (sleepTimer === "episode") return t("End of episode", "Ende der Folge")
    if (remaining === null) return t("Off", "Aus")
    const minutes = Math.max(1, Math.ceil(remaining / 60000))
    return t(`${minutes} min left`, `noch ${minutes} Min.`)
}

export function MainPage({ onPageChange, speed, qualities, quality, qualityTexts, onSave, saving, onKeep, keepState, volume, onPictureInPicture, onCast, close, wide, width }: MenuPageProps) {
    const t = useTr()
    const { fontScale } = useRealWindow()
    const [autoNext, setAutoNext] = useAtom(playerAutoNextAtom)
    const [autoPlay, setAutoPlay] = useAtom(playerAutoPlayVideoAtom)
    const [autoSkip, setAutoSkip] = useAtom(autoSkipOpeningsAtom)
    const sleepTimer = useAtomValue(playerSleepTimerAtom)
    const boost = useAtomValue(playerStoredVolumeBoostAtom)
    const fit = useAtomValue(playerVideoFitAtom)
    const [colourful, setColourful] = useAtom(playerBeautifyImageAtom)
    const sleepRemaining = useSleepRemaining(sleepTimer)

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
            case "sleep": return <LinkRow key={entry} label={t("Sleep timer", "Sleep-Timer")} value={sleepTimerLabel(sleepTimer, sleepRemaining, t)} onPress={() => onPageChange("sleep")} />
            case "autoPlay": return <SwitchRow key={entry} label={t("Play as soon as it opens", "Beim Öffnen abspielen")} checked={autoPlay} onChange={setAutoPlay} />
            case "advanced": return <ActionRow key={entry} icon={SlidersHorizontal} label={t("Advanced", "Erweitert")} chevron onPress={() => onPageChange("advanced")} />
            case "volume": return volume ? <VolumeRow key={entry} value={volume.value} onChange={volume.set} /> : null
            case "boost": return <LinkRow key={entry} label={t("Volume boost", "Lautstärke-Boost")} value={boostLabel(boost, t)} onPress={() => onPageChange("boost")} />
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
