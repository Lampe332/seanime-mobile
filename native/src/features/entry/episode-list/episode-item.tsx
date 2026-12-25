import type { AnilistAnime, AnimeEpisode, LocalFileKind } from "@/api/types"
import { useUpdateAnimeProgress } from "@/api/hooks/anime-entries.hooks"
import { useEditLocalFile } from "@/api/hooks/localfiles.hooks"
import { CardMenu, type CardMenuAnchor } from "@/components/shared/card-menu"
import { PickRow, RowGroup } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { Sheet, SheetGroup } from "@/components/ui/sheet/sheet"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { accentInput } from "@/lib/theme/tokens"
import { episodeTitleText } from "@/features/entry/logic/episode-row"
import { isMediaServerEpisode } from "@/features/entry/logic/media-server-play"
import { forEpisodeType, usePluginActions, useRunPluginAction } from "@/features/plugin/plugin-actions"
import BadgeCheck from "lucide-react-native/icons/badge-check"
import CircleCheck from "lucide-react-native/icons/circle-check"
import Ellipsis from "lucide-react-native/icons/ellipsis"
import Info from "lucide-react-native/icons/info"
import LockOpen from "lucide-react-native/icons/lock-open"
import PencilLine from "lucide-react-native/icons/pencil-line"
import Puzzle from "lucide-react-native/icons/puzzle"
import Unlink from "lucide-react-native/icons/unlink"
import { successFeedback } from "@/lib/device/feedback"
import React from "react"
import { TextInput } from "react-native"
import { EpisodeRow, IconAction } from "@/features/entry/episode-list/episode-row"
import { EpisodeInfoDialog } from "@/features/entry/episode-list/episode-info-dialog"

const libraryEpisodeItems = forEpisodeType("library")

/** A library episode: lock toggle and its menu (Mark as watched, File info, Update metadata, Unmatch) */
/** memo: a stage of more rows (staged-count.ts) leaves the rows already built alone */
export const EpisodeItem = React.memo(function EpisodeItem({ episode, media, isWatched, watchedProgress, onPlay, percentageComplete, mobileEntry }: {
    episode: AnimeEpisode
    media: AnilistAnime
    isWatched?: boolean
    watchedProgress?: number
    onPlay?: (episode: AnimeEpisode) => void
    percentageComplete?: number
    mobileEntry?: boolean
}) {
    const colors = useThemeColors()
    const t = useTr()
    const { updateLocalFile, isPending } = useEditLocalFile()
    const { mutate: updateProgress, isPending: isUpdatingProgress } = useUpdateAnimeProgress(media.id, episode.progressNumber, false)
    const [menuAt, setMenuAt] = React.useState<CardMenuAnchor | null>(null)
    const [sheet, setSheet] = React.useState<"info" | "metadata" | null>(null)
    const closeMenu = React.useCallback(() => setMenuAt(null), [])
    const pluginItems = usePluginActions("episodeGridItems", libraryEpisodeItems)
    const runPlugin = useRunPluginAction()

    // Nakama's and the media server's files are not this device's: no metadata, unmatching, locking or plugin items
    const ownFile = !episode._isNakamaEpisode && !isMediaServerEpisode(episode)

    const items = [
        // Sets the list progress to this episode, as the player's "Update progress" does
        ...(!isWatched && episode.progressNumber > 0 ? [{
            id: "watched", label: t("Mark as watched", "Als gesehen markieren"), icon: CircleCheck,
            onPress: () => !isUpdatingProgress && updateProgress({ episodeNumber: episode.progressNumber, mediaId: media.id, totalEpisodes: media.episodes || 0, malId: media.idMal || undefined },
                { onSuccess: () => {
                    toast.success(t("Marked as watched", "Als gesehen markiert"))
                    successFeedback()
                } }),
        }] : []),
        ...(episode.localFile ? [{ id: "info", label: t("File info", "Dateiinfo"), icon: Info, onPress: () => setSheet("info") }] : []),
        ...(ownFile ? [{ id: "metadata", label: t("Update metadata", "Metadaten ändern"), icon: PencilLine, onPress: () => setSheet("metadata") }] : []),
        ...(ownFile && episode.localFile ? [{ id: "unmatch", label: t("Unmatch", "Zuordnung lösen"), icon: Unlink,
            onPress: () => updateLocalFile(episode.localFile!, { mediaId: 0, locked: false, ignored: false }) }] : []),
        // the plugins' items for library episodes (PluginEpisodeGridItemMenuItems type "library")
        ...(ownFile ? pluginItems.map(item => ({ id: `plugin:${item.extensionId}:${item.id}`, label: item.label || "???", icon: Puzzle,
            onPress: () => runPlugin(item, { episode, type: "library" }) })) : []),
    ]

    return <>
        <EpisodeRow media={media} image={episode.episodeMetadata?.image} title={episode.displayTitle} episodeTitle={episode.episodeTitle}
            isWatched={episode.progressNumber > 0 && isWatched} isInvalid={episode.isInvalid} isFiller={episode.episodeMetadata?.isFiller}
            length={episode.episodeMetadata?.length} percentageComplete={percentageComplete} episodeNumber={episode.episodeNumber} watchedProgress={watchedProgress}
            mobileEntry={mobileEntry} onPress={onPlay ? () => onPlay(episode) : undefined}
            action={<>
                {ownFile && <IconAction icon={episode.localFile?.locked ? BadgeCheck : LockOpen} disabled={isPending}
                    label={episode.localFile?.locked ? t("Unlock file", "Datei entsperren") : t("Lock file", "Datei sperren")}
                    color={episode.localFile?.locked ? colors.smSuccess : colors.smWarning}
                    onPress={() => episode.localFile && updateLocalFile(episode.localFile, { locked: !episode.localFile.locked })} />}
                <IconAction icon={Ellipsis} label={t("Episode options", "Optionen der Folge")} onPress={setMenuAt} />
            </>} />
        {/* only while open: closed it renders nothing, but its window, inset and bar hooks ran in every row */}
        {!!menuAt && <CardMenu anchor={menuAt} title={episodeTitleText(t, episode.displayTitle)} items={items} onClose={closeMenu} />}
        {sheet === "info" && <EpisodeInfoDialog episode={episode} onClose={() => setSheet(null)} />}
        {sheet === "metadata" && <MetadataSheet episode={episode} onClose={() => setSheet(null)} />}
    </>
})

/** Episode number, AniDB episode and type of a local file */
function MetadataSheet({ episode, onClose }: { episode: AnimeEpisode, onClose: () => void }) {
    const t = useTr()
    const { updateLocalFile, isPending } = useEditLocalFile()
    const [number, setNumber] = React.useState(String(episode.fileMetadata?.episode ?? ""))
    const [anidb, setAnidb] = React.useState(episode.fileMetadata?.aniDBEpisode ?? "")
    const [type, setType] = React.useState<string>(episode.fileMetadata?.type ?? "main")
    const valid = number.trim() !== "" && Number(number) >= 0
    const save = () => episode.localFile && updateLocalFile(episode.localFile, {
        metadata: { ...episode.localFile.metadata, type: type as LocalFileKind, episode: Number(number), aniDBEpisode: anidb.toUpperCase() },
    }, () => {
        onClose()
        toast.success(t("Metadata saved", "Metadaten gespeichert"))
    })
    const field = "min-h-12 rounded-surface-sm bg-sm-surface-raised px-4 font-sans text-base text-sm-text"
    return <Sheet title={episodeTitleText(t, episode.displayTitle)} description={episode.localFile?.name} open onOpenChange={open => !open && onClose()}
        footer={<Button wrapperClassName="flex-1" loading={isPending} disabled={!valid} onPress={save}>{t("Save", "Speichern")}</Button>}>
        <SheetGroup title={t("Episode number", "Folgennummer")} note={t("The episode number within this anime. For a movie, use 1.", "Die Nummer der Folge innerhalb dieses Anime. Bei einem Film ist sie 1.")}>
            <TextInput {...accentInput} value={number} onChangeText={v => setNumber(v.replace(/[^0-9]/g, ""))} keyboardType="number-pad" accessibilityLabel={t("Episode number", "Folgennummer")} className={field} />
        </SheetGroup>
        <SheetGroup title={t("AniDB episode", "AniDB-Folge")} note={t("Specials typically contain the letter S", "Specials enthalten meist den Buchstaben S")}>
            <TextInput {...accentInput} value={anidb} onChangeText={setAnidb} autoCapitalize="characters" accessibilityLabel={t("AniDB episode", "AniDB-Folge")} className={field} />
        </SheetGroup>
        <SheetGroup title={t("Type", "Typ")}>
            <RowGroup>
                {[["main", t("[episode] Main", "Hauptfolge")], ["special", "Special"], ["nc", t("NC/Other", "NC/Sonstiges")]].map(([value, label]) =>
                    <PickRow key={value} radio checked={type === value} label={label} onPress={() => setType(value)} />)}
            </RowGroup>
        </SheetGroup>
    </Sheet>
}
