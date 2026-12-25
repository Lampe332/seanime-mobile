import { MEDIA_STATUS_LABELS } from "@/features/media/logic/media-labels"
import type { AnilistAnime, AnilistManga } from "@/api/types"
import type { CardMenuItem } from "@/components/shared/card-menu"
import { PhoneCoverCard } from "@/components/shared/cover-card"
import { seasonYearLabel } from "@/features/media/logic/media-labels"
import { cn } from "@/components/ui/core/styling"
import { plural, type Translate, useTr } from "@/lib/language/app-language"
import { IN_APP_PLAYER_READY } from "@/features/player/logic/player-availability"
import {
    type CardInfo, type CardMeta, formatIn, formatInSpoken, formatScore, getCardInfo, groupCounts, groupMetaText, type ListEntry, type ListType,
} from "@/features/lists/logic/lists-phone"
import Play from "lucide-react-native/icons/play"
import React from "react"
import { useWindowDimensions, View } from "react-native"
import { groupProgress, type SeriesGroup } from "@/features/media/logic/series-groups"
import { seriesProgressLabel, seriesScore } from "@/features/lists/lists-phone-series"
import type { GlassParts } from "@/lib/theme/glass-parts"


/** A title in the local (or Nakama) library: the card's library mark and its unwatched files. */
export type LibraryInfo = { local: boolean, unwatched: number | null }

/**
 * New's tile around a cover: glass's small tint with its hairline as a 1 dp border while glass is on (no inset shadow: a
 * screen holds a dozen tiles and the shadows cost scroll frames), the raised surface while it is off.
 */
export const ListTile = React.memo(function ListTile({ tilePad, glass, children }: { tilePad: number, glass: GlassParts | null, children: React.ReactNode }) {
    const glassStyle = React.useMemo(() => glass ? {
        backgroundColor: glass.small.backgroundColor,
        borderWidth: 1,
        borderColor: glass.track.boxShadow.match(/rgba?\([^)]*\)/)?.[0] ?? "transparent",
    } : null, [glass])
    if (!tilePad) return <>{children}</>
    return (
        <View className={cn("rounded-[18px]", !glass && "bg-sm-surface-raised")}
            style={[{ padding: tilePad - (glass ? 1 : 0), paddingBottom: tilePad + 4 }, glassStyle]}>
            {children}
        </View>
    )
})

type CardProps = {
    type: ListType
    entry: ListEntry
    width: number
    now: number
    blurAdult: boolean
    library: LibraryInfo | undefined
    showUnwatched: boolean
    /** Unread chapters (manga being read), 0 when unknown */
    unread: number
    onContinue: (mediaId: number) => void
    onEdit: (entry: ListEntry) => void
}

/**
 * One cover: progress bar and tag; as badge the new episodes of a running show, unread chapters or the theme's
 * unwatched count; the next airing, release status or season under the title with the user's score; the library mark for titles with local files.
 */
export const ListCard = React.memo(function ListCard({ type, entry, width, now, blurAdult, library, showUnwatched, unread, onContinue, onEdit }: CardProps) {
    const t = useTr()
    const media = entry.media!
    const info = getCardInfo(type, entry, now)
    // New episodes of a running show always show (the header facts count them too); the theme's switch governs only
    // the unwatched count, which uses the local files when the title has some.
    const unwatched = showUnwatched && (entry.status === "CURRENT" || entry.status === "REPEATING") ? library?.unwatched ?? info.unwatched : 0
    const badge = info.fresh > 0 ? t(`${info.fresh} new`, `${info.fresh} neu`)
        : unread > 0 ? t(`${unread} new`, `${unread} neu`)
            : unwatched > 0 ? t(`${unwatched} left`, `${unwatched} offen`) : undefined
    const menuItems = React.useMemo<CardMenuItem[] | undefined>(() => IN_APP_PLAYER_READY && info.canContinue
        ? [{ id: "continue", label: t("Continue", "Weiterschauen"), icon: Play, onPress: () => onContinue(media.id) }] : undefined,
    [info.canContinue, media.id, onContinue, t])
    // "+1 episode/chapter" and, for manga, "Continue reading" from this entry (card-list-actions.ts)
    const listEntry = React.useMemo(() => ({ status: entry.status, progress: entry.progress }), [entry.status, entry.progress])
    const edit = React.useCallback(() => onEdit(entry), [entry, onEdit])

    return <PhoneCoverCard reserveTitle media={media as AnilistAnime | AnilistManga} type={type} width={width} blurAdult={blurAdult} progress={info.progress} badge={badge}
        badgeFirst={info.fresh > 0 || unread > 0} ownScore={info.score > 0 ? formatScore(t, info.score) : undefined} tag={info.tag} meta={cardMeta(t, info.meta, media)} inLibrary={!!library?.local} menuItems={menuItems} onList listEntry={listEntry} onEdit={edit}
        label={cardLabel(t, type, entry, info, { unread, unwatched: info.fresh > 0 ? 0 : unwatched, local: !!library?.local })} />
})

/**
 * A series group: the head's cover with the other parts' edges behind it, the progress over all parts at the lower left and,
 * before it, new episodes or unread chapters of any part, else the unwatched count, as on a single card. The average of
 * the user's scores stands under the cover, where no tab takes its room
 * (groupMetaText); a tap lists the parts (SeriesSheet).
 */
export const GroupCard = React.memo(function GroupCard({ type, group, width, blurAdult, now, excluded, libraryOf, showUnwatched, unreadOf, onOpen }: {
    type: ListType
    group: SeriesGroup<ListEntry>
    width: number
    blurAdult: boolean
    now: number
    excluded: ReadonlySet<number>
    libraryOf: ReadonlyMap<number, LibraryInfo>
    showUnwatched: boolean
    unreadOf: (entry: ListEntry) => number
    onOpen: (group: SeriesGroup<ListEntry>) => void
}) {
    const t = useTr()
    const media = group.head.media!
    const parts = group.parts.length
    const library = type === "anime" ? libraryOf.get(media.id) : undefined
    const { fresh, unread, unwatched } = groupCounts(type, group.parts, now, unreadOf, showUnwatched ? id => libraryOf.get(id)?.unwatched : null)
    const score = seriesScore(group.parts, excluded)
    const tag = seriesProgressLabel(group.parts)
    const { watched, total, released } = groupProgress(group.parts)
    const badge = fresh > 0 ? t(`${fresh} new`, `${fresh} neu`)
        : unread > 0 ? t(`${unread} new`, `${unread} neu`)
            : unwatched > 0 ? t(`${unwatched} left`, `${unwatched} offen`) : undefined
    const fontScale = useWindowDimensions().fontScale
    const unit = type === "anime" ? t("episodes", "Folgen") : t("chapters", "Kapitel")
    const label = [
        media.title?.userPreferred || media.title?.romaji || media.title?.english,
        t(`series of ${parts} parts, shows every part`, `Serie aus ${parts} Teilen, zeigt alle Teile`),
        watched > 0 && (total ? t(`${watched} of ${total} ${unit} watched`, `${watched} von ${total} ${unit} gesehen`) : type === "anime" ? plural(t, watched, ["1 episode watched", "{0} episodes watched"], ["1 Folge gesehen", "{0} Folgen gesehen"])
                : plural(t, watched, ["1 chapter read", "{0} chapters read"], ["1 Kapitel gelesen", "{0} Kapitel gelesen"])),
        fresh > 0 && plural(t, fresh, ["1 new episode", "{0} new episodes"], ["1 neue Folge", "{0} neue Folgen"]),
        unread > 0 && plural(t, unread, ["1 new chapter", "{0} new chapters"], ["1 neues Kapitel", "{0} neue Kapitel"]),
        fresh === 0 && unwatched > 0 && plural(t, unwatched, ["1 episode left", "{0} episodes left"], ["1 Folge offen", "{0} Folgen offen"]),
        score.average != null && t(`your average ${formatScore(t, score.average)}`, `dein Durchschnitt ${formatScore(t, score.average)}`),
    ].filter(Boolean).join(", ")
    const open = React.useCallback(() => onOpen(group), [onOpen, group])
    // the seasons tab top right spans the parts ("S1-3")
    const partMedia = React.useMemo(() => group.parts.flatMap(part => part.media ? [part.media as AnilistAnime | AnilistManga] : []), [group.parts])
    return <PhoneCoverCard reserveTitle media={media as AnilistAnime | AnilistManga} type={type} width={width} blurAdult={blurAdult} badge={badge} badgeFirst={fresh > 0 || unread > 0} tag={tag}
        progress={watched > 0 ? { value: watched, total: total ?? released } : undefined} meta={groupMetaText(t, parts, score.average, width, fontScale)}
        inLibrary={!!library?.local} stack={parts} group={partMedia} onOpen={open} label={label} />
})

function cardMeta(t: Translate, meta: CardMeta, media: AnilistAnime | AnilistManga) {
    switch (meta.kind) {
        case "airing":
            return t(`Ep ${meta.episode} in ${formatIn(t, meta.inMs)}`, `Folge ${meta.episode} in ${formatIn(t, meta.inMs)}`)
        case "chapters":
            return meta.total ? t(`Ch. ${meta.progress} / ${meta.total}`, `Kap. ${meta.progress} / ${meta.total}`) : t(`Ch. ${meta.progress}`, `Kap. ${meta.progress}`)
        case "count":
            return meta.total === 1 ? t("1 chapter", "1 Kapitel") : t(`${meta.total} chapters`, `${meta.total} Kapitel`)
        case "upcoming":
            return t(...MEDIA_STATUS_LABELS.NOT_YET_RELEASED)
        case "releasing":
            return t(...MEDIA_STATUS_LABELS.RELEASING)
        default:
            return seasonYearLabel(t, media)
    }
}

/** The card's spoken name: what the cover shows, written out ("episode 7 in 2 days", not "Ep 7 in 2 d"), each part once. */
function cardLabel(t: Translate, type: ListType, entry: ListEntry, info: CardInfo, extra: { unread: number, unwatched: number, local: boolean }) {
    const media = entry.media!
    const progress = entry.progress ?? 0
    const known = type === "anime" ? (media as AnilistAnime).episodes : (media as AnilistManga).chapters
    const amount = (value: number, en: [string, string], de: [string, string]) => plural(t, value, en, de)
    const done = !info.tag && info.meta.kind !== "chapters" ? ""
        : type === "anime" ? known ? t(`${progress} of ${known} episodes watched`, `${progress} von ${known} Folgen gesehen`)
                : amount(progress, ["1 episode watched", "{0} episodes watched"], ["1 Folge gesehen", "{0} Folgen gesehen"])
            : known ? t(`${progress} of ${known} chapters read`, `${progress} von ${known} Kapiteln gelesen`)
                : amount(progress, ["1 chapter read", "{0} chapters read"], ["1 Kapitel gelesen", "{0} Kapitel gelesen"])
    const meta = info.meta
    return [
        media.title?.userPreferred || media.title?.romaji || media.title?.english,
        done,
        info.fresh > 0 && amount(info.fresh, ["1 new episode", "{0} new episodes"], ["1 neue Folge", "{0} neue Folgen"]),
        extra.unread > 0 && amount(extra.unread, ["1 new chapter", "{0} new chapters"], ["1 neues Kapitel", "{0} neue Kapitel"]),
        extra.unwatched > 0 && amount(extra.unwatched, ["1 episode left", "{0} episodes left"], ["1 Folge offen", "{0} Folgen offen"]),
        info.score > 0 && t(`your score ${formatScore(t, info.score)}`, `deine Bewertung ${formatScore(t, info.score)}`),
        extra.local && t("in your library", "in deiner Bibliothek"),
        meta.kind === "airing" ? t(`episode ${meta.episode} in ${formatInSpoken(t, meta.inMs)}`, `Folge ${meta.episode} in ${formatInSpoken(t, meta.inMs)}`)
            : meta.kind === "chapters" ? "" : cardMeta(t, meta, media),
    ].filter(Boolean).join(", ")
}
