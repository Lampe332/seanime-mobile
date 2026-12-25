import type { AnimeLibraryList } from "@/api/types"
import { useAnimeLibrary } from "@/api/hooks/anime-collection.hooks"
import { cn } from "@/components/ui/core/styling"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { useAppLanguage, useTr } from "@/lib/language/app-language"
import { localSize } from "@/lib/i18n/format"
import { getLibraryCollectionTitle } from "@/lib/server/utils"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { useHandleDetailedLibraryCollection } from "@/features/anime-library/logic/use-detailed-library-collection"
import { type HandleLibraryCollectionProps } from "@/features/anime-library/logic/use-library-collection"
import { MediaCardRow } from "@/features/media/media-card-row"
import { MediaEntryCard } from "@/features/media/media-entry-card"
import { HomeState } from "@/features/home/home-section-state"
import React from "react"
import { View } from "react-native"


/** Local anime library: the anime on this device as rows under their list names, without the library page's filters. */
export function LocalAnimeLibrary({ library }: { library: HandleLibraryCollectionProps }) {
    const t = useTr()
    const { libraryCollectionList } = useHandleDetailedLibraryCollection()
    if (library.isLoading || !library.hasEntries) return null
    const filled = libraryCollectionList.filter((list: AnimeLibraryList) => !!list.entries?.length)
    if (!filled.length) return (
        <HomeState>
            <SectionTitle>{t("Anime on this device", "Anime auf diesem Gerät")}</SectionTitle>
            <Text className="mb-4 mt-2 leading-[22px] text-sm-text-muted">{t("Nothing here yet. Episodes you download or keep in a library folder show up here.", "Noch nichts da. Folgen, die du herunterlädst oder in einem Bibliotheksordner hast, erscheinen hier.")}</Text>
        </HomeState>
    )
    return (
        <View className="gap-3">
            {filled.map((list, i) => (
                <View key={list.type} className={cn("gap-3", i > 0 && "mt-2")}>
                    <SectionTitle>{getLibraryCollectionTitle(list.type, t)}<Text className="text-sm font-medium text-sm-text-muted">{"  "}{t("on this device", "auf diesem Gerät")}</Text></SectionTitle>
                    <MediaCardRow data={list.entries ?? []} keyOf={entry => String(entry.mediaId)}
                        renderCard={(entry, width) => (
                            <MediaEntryCard media={entry.media!} type="anime" width={width} listData={entry.listData} libraryData={entry.libraryData}
                                nakamaLibraryData={entry.nakamaLibraryData} withScore={false}
                                showLibraryBadge={!!library.streamingMediaIds.length && !library.streamingMediaIds.includes(entry.mediaId) && entry.listData?.status === "CURRENT"} />
                        )} />
                </View>
            ))}
        </View>
    )
}

/** The local library's numbers as one group under a heading: 3 columns on phones, 6 on tablets. */
export function LocalLibraryStats({ isNakamaLibrary }: { isNakamaLibrary: boolean }) {
    const t = useTr()
    const language = useAppLanguage()
    const { rail } = useTabletLayout()
    const { data } = useAnimeLibrary()
    const stats = data?.stats
    const facts: [string, React.ReactNode][] = [
        ...(isNakamaLibrary ? [] : [[t("Size", "Größe"), stats && localSize(stats.totalSize, language)] as [string, React.ReactNode]]),
        [t("Files", "Dateien"), stats?.totalFiles],
        [t("Entries", "Einträge"), stats?.totalEntries],
        [t("TV shows", "Serien"), stats?.totalShows],
        [t("Movies", "Filme"), stats?.totalMovies],
        [t("Specials", "Specials"), stats?.totalSpecials],
    ]
    const columns = rail ? 6 : 3
    return (
        <View className="gap-3">
            <SectionTitle>{t("Local library", "Lokale Bibliothek")}</SectionTitle>
            <View className="flex-row flex-wrap gap-0.5 overflow-hidden rounded-surface">
                {facts.map(([label, value], i) => {
                    // a lone last cell in a row of three spans two
                    const span = !rail && i === facts.length - 1 && facts.length % columns === 2 ? 2 : 1
                    return (
                        <View key={label} style={{ flexBasis: `${(100 * span) / columns - 1}%`, flexGrow: 1 }} className="min-w-0 gap-0.5 bg-sm-surface-raised px-4 py-3">
                            <Text className="text-[13px] text-sm-text-muted">{label}</Text>
                            <Text className="text-xl font-bold leading-[26px]" style={{ fontVariant: ["tabular-nums"] }}>{value ?? "–"}</Text>
                        </View>
                    )
                })}
            </View>
        </View>
    )
}
