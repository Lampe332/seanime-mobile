import type { AnilistAnimeList, AnilistAnime, HomeItem } from "@/api/types"
import { useMissedSequels, useAiringAnime, useFullAnimeLists } from "@/api/hooks/anilist.hooks"
import { useAnilistMangaLists } from "@/api/hooks/manga.hooks"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { listRowState } from "@/lib/helpers/media-page"
import { useClock } from "@/lib/helpers/use-clock"
import { MediaCardRow, MediaCardRowSkeleton } from "@/features/media/media-card-row"
import { MediaEntryCard } from "@/features/media/media-entry-card"
import { airedAgoLabel, episodeTag } from "@/features/discover/logic/discover-phone"
import { useHandleUserAnilistLists } from "@/features/lists/logic/use-user-anilist-lists"
import { CarouselHeading, SectionError, SectionNote } from "@/features/home/home-section-state"
import { subDays } from "date-fns/subDays"
import React from "react"
import { View } from "react-native"


/** Aired recently (global): episodes of the last 14 days, the newest first, Japanese TV and films, no adult titles. */
export function AiredRecently() {
    const t = useTr()
    const now = useClock()
    const { data: answer, isLoading, isError, refetch } = useAiringAnime({
        page: 1,
        perPage: 50,
        airingAt_lesser: Math.floor(now / 1000),
        airingAt_greater: Math.floor(subDays(now, 14).getTime() / 1000),
        // without a sort AniList starts with the oldest of the 14 days
        sort: ["TIME_DESC"],
    })
    // the clock moves the range on: the shown episodes stay until the new ones are there
    const [data, setData] = React.useState(answer)
    if (answer && answer !== data) setData(answer)
    const aired = (data?.Page?.airingSchedules ?? []).filter(item => item?.media?.isAdult === false && item.media.type === "ANIME"
        && item.media.countryOfOrigin === "JP" && item.media.format !== "TV_SHORT")
    return (
        <View className="pb-6">
            <CarouselHeading>{t("Aired recently", "Kürzlich ausgestrahlt")}</CarouselHeading>
            {!data && isLoading ? <MediaCardRowSkeleton />
                : !data && isError ? <SectionError onRetry={() => void refetch()} />
                : !aired.length ? <SectionNote>{t("No Japanese TV episodes or films aired in the last 14 days.", "In den letzten 14 Tagen wurden keine japanischen TV-Folgen oder Filme ausgestrahlt.")}</SectionNote>
                : (
                <MediaCardRow data={aired} keyOf={item => String(item.id)}
                    renderCard={(item, width) => (
                        <MediaEntryCard media={item.media as AnilistAnime} type="anime" width={width} showLibraryBadge hideReleasingBadge
                            episodeTag={episodeTag(t, item)} subline={airedAgoLabel(t, item.airingAt, now)} />
                    )} />
            )}
        </View>
    )
}

/** Missed sequels: stays visible while loading, empty or failed instead of silently rendering nothing. */
export function MissedSequels() {
    const t = useTr()
    const { data, isLoading, isError, refetch } = useMissedSequels(true)
    return (
        <View className="gap-2">
            <SectionTitle>{t("Missed sequels", "Verpasste Fortsetzungen")}</SectionTitle>
            {isLoading ? <MediaCardRowSkeleton /> : !data?.length ? (
                isError ? <SectionError onRetry={() => void refetch()} />
                    : <SectionNote>{t("No missed sequels. This section shows sequels of anime you completed that aren't on any of your lists, not even Planning.",
                        "Keine verpassten Fortsetzungen. Hier stehen Fortsetzungen von abgeschlossenen Anime, die auf keiner deiner Listen sind, auch nicht auf „Geplant“.")}</SectionNote>
            ) : (
                <MediaCardRow data={data.filter(Boolean)} keyOf={media => String(media.id)}
                    renderCard={(media, width) => <MediaEntryCard media={media} type="anime" width={width} showLibraryBadge />} />
            )}
        </View>
    )
}

/** My lists: anime or manga of the picked statuses, or one custom list, each as a row under its name and count. */
export function MyLists({ item }: { item: HomeItem }) {
    const t = useTr()
    const type: "anime" | "manga" = item.options?.type === "manga" ? "manga" : "anime"
    const lists = useHandleUserAnilistLists("", type)
    const animeLists = useFullAnimeLists()
    const mangaLists = useAnilistMangaLists()
    const query = type === "anime" ? animeLists : mangaLists
    const statuses: string[] | undefined = item.options?.statuses?.length ? item.options.statuses : undefined
    const customName = String(item.options?.customListName ?? "").trim()
    const byStatus: [string, string, AnilistAnimeList | undefined][] = [
        ["CURRENT", type === "manga" ? t("Currently reading", "Lese ich gerade") : t("Currently watching", "Schaue ich gerade"), lists.currentList],
        ["REPEATING", type === "manga" ? t("Rereading", "Lese erneut") : t("Rewatching", "Schaue erneut"), lists.repeatingList],
        ["PLANNING", t("Planning", "Geplant"), lists.planningList],
        ["PAUSED", t("Paused", "Pausiert"), lists.pausedList],
        ["COMPLETED", t("Completed", "Abgeschlossen"), lists.completedList],
        ["DROPPED", t("Dropped", "Abgebrochen"), lists.droppedList],
    ]
    const shown = customName
        ? (lists.customLists ?? []).filter(list => list.name === customName && !!list.entries?.length).map(list => ({ key: list.name!, title: list.name!, count: undefined, list }))
        : byStatus.filter(([status, , list]) => !!list?.entries?.length && (!statuses || statuses.includes(status)))
            .map(([status, title, list]) => ({ key: status, title, count: list!.entries!.length, list: list! }))

    // lists that load or failed say so instead of leaving the section away
    if (!query.data) return listRowState(query, undefined) === "loading" ? <MediaCardRowSkeleton /> : <SectionError onRetry={() => void query.refetch()} />
    if (customName && !shown.length) {
        return <SectionNote>{type === "manga"
            ? t(`You have no manga list named "${customName}" with entries on AniList. Check the name in Customize Home.`,
                `Du hast auf AniList keine Manga-Liste „${customName}“ mit Einträgen. Prüfe den Namen unter „Startseite anpassen“.`)
            : t(`You have no anime list named "${customName}" with entries on AniList. Check the name in Customize Home.`,
                `Du hast auf AniList keine Anime-Liste „${customName}“ mit Einträgen. Prüfe den Namen unter „Startseite anpassen“.`)}</SectionNote>
    }
    if (!shown.length) return <SectionNote>{t("Your lists have no entries with the picked statuses.", "Deine Listen haben keine Einträge mit den gewählten Status.")}</SectionNote>
    return (
        <View className="gap-6">
            {shown.map(({ key, title, count, list }) => (
                <View key={key} className="gap-6">
                    <SectionTitle>{title}{count !== undefined && <Text className="text-sm font-medium text-sm-text-muted">{"   "}{count}</Text>}</SectionTitle>
                    <MediaCardRow data={list.entries!.filter(entry => !!entry.media)} keyOf={entry => String(entry.media!.id)}
                        renderCard={(entry, width) => (
                            <MediaEntryCard media={entry.media!} type={type} width={width} showLibraryBadge
                                listData={{ progress: entry.progress!, score: entry.score!, status: entry.status! }} />
                        )} />
                </View>
            ))}
        </View>
    )
}
