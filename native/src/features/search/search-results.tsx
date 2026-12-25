import type { AnilistAnime, AnilistManga, AnimeFilesSummary, AnimeListState, MangaListState } from "@/api/types"
import { PhoneCoverCard } from "@/components/shared/cover-card"
import { useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { anilistUserAnimeListDataAtom } from "@/state/anilist.atoms"
import { getAnimeLibraryEntryAtom } from "@/state/anime-library-collection.atoms"
import { getMangaCollectionEntryAtom } from "@/state/manga-collection.atoms"
import { useLibraryExplorer } from "@/features/library-explorer/logic/library-explorer.atoms"
import { useServerStatus } from "@/state/use-server-status"
import { mangaLibraryLatestChapterNumbersAtom } from "@/features/manga/logic/use-manga-collection"
import { resultCardFacts, type SearchType, unseenCount } from "@/features/search/logic/search-phone"
import { useAtomValue } from "jotai"
import FolderOpen from "lucide-react-native/icons/folder-open"
import Library from "lucide-react-native/icons/library"
import React from "react"
import { View } from "react-native"


export type Media = AnilistAnime | AnilistManga

export const EMPTY: Media[] = []
/** rows of cards in the first commit of new results: what a phone shows under the search head (S22: about 1.5 rows) */
export const FIRST_ROWS = 2
/** Rows that come in one per frame after them; past these the list's draw range is full and the rest costs no views */
export const STAGED_ROWS = 8
/** rows of cells per frame that take their new card when new results replace shown ones */
export const SWAP_ROWS = 1
/**
 * A cell is its place in the grid (results are only appended): keyed by title, FlashList handed the mounted cells to
 * other places when new results came, so every cell rendered another card in the first commit
 */
export const cellKey = (_media: Media, index: number) => String(index)

/** What the collections know about a result (list status, progress, score, local files), read per cell from the atoms. */
/** Whether the shown results belong to the search before (a new one loads): their cells are dimmed. */
export const StaleContext = React.createContext(false)

/** A switch of new results over shown cards: from index `from` on, the cells still show their card of `before` */
export type Swap = { from: number, before: readonly Media[], type: SearchType }
export const NO_SWAP: Swap = { from: Infinity, before: [], type: "anime" }
/** From which cell index on the cells still show their card before (new results reach them a few rows per frame) */
export const SwapContext = React.createContext<Swap>(NO_SWAP)

/** A grid cell: dimmed while its results are stale, and until its turn in a switch it keeps its card before, dimmed too */
export function ResultSlot({ media, index, type, width, paddingHorizontal, paddingBottom }: {
    media: Media
    index: number
    type: SearchType
    width: number
    paddingHorizontal: number
    paddingBottom: number
}) {
    const stale = React.use(StaleContext)
    const swap = React.use(SwapContext)
    const before = index >= swap.from ? swap.before[index] : undefined
    const waiting = !!before && before.id !== media.id
    return <View style={{ paddingHorizontal, paddingBottom, opacity: stale || waiting ? 0.45 : 1 }}>
        <ResultCell media={waiting ? before : media} type={waiting ? swap.type : type} width={width} />
    </View>
}

export const ResultCell = React.memo(function ResultCell({ media, type, width }: { media: Media, type: SearchType, width: number }) {
    const serverStatus = useServerStatus()
    const { showAnimeUnwatchedCount, showMangaUnreadCount } = useThemeSettings()
    const chapters = useAtomValue(mangaLibraryLatestChapterNumbersAtom)
    // List data as MediaEntryCard finds it: the AniList collection first, then the local library; manga from the manga collection.
    const animeListData = useAtomValue(anilistUserAnimeListDataAtom)
    // the collections' id indexes (one lookup, not a walk through every list per cell)
    const animeEntry = useAtomValue(getAnimeLibraryEntryAtom(media.id))
    const mangaCollectionEntry = useAtomValue(getMangaCollectionEntryAtom(media.id))
    const libraryEntry = type === "anime" ? animeEntry : undefined
    const mangaEntry = type === "manga" ? mangaCollectionEntry : undefined
    const libraryData: AnimeFilesSummary | undefined = libraryEntry?.libraryData
    const listData: AnimeListState | MangaListState | undefined = type === "anime" ? animeListData[String(media.id)] ?? libraryEntry?.listData : mangaEntry?.listData
    const unseen = unseenCount(type, media, listData, { anime: showAnimeUnwatchedCount, manga: showMangaUnreadCount, library: libraryData, chapters })
    return <ResultCard media={media} type={type} width={width} blurAdult={!!serverStatus?.settings?.anilist?.blurAdultContent}
        listData={listData} local={!!libraryData?.mainFileCount} sharedPath={libraryData?.sharedPath} unseen={unseen} />
})

/**
 * A result: progress (else airing / upcoming) and episodes left or new chapters on the cover; under the title the list
 * status and year in the accent, else season or form and year, with a mark for local files and the user's own score.
 */
function ResultCard({ media, type, width, blurAdult, listData, local, sharedPath, unseen }: {
    media: Media
    type: SearchType
    width: number
    blurAdult: boolean
    listData: AnimeListState | MangaListState | undefined
    local: boolean
    /** the title's folder in the local library */
    sharedPath?: string
    unseen: number
}) {
    const colors = useThemeColors()
    const t = useTr()
    const facts = resultCardFacts(t, type, media, listData, { unseen, local })
    const total = type === "anime" ? (media as AnilistAnime).episodes : (media as AnilistManga).chapters
    const progress = listData?.status !== "COMPLETED" && listData?.progress && total ? { value: listData.progress, total } : undefined
    const { openDirInLibraryExplorer } = useLibraryExplorer()
    // "Open in library explorer" for a title with local files, at its folder
    const menuItems = React.useMemo(() => sharedPath ? [{ id: "explorer", label: t("Open in library explorer", "Im Bibliotheks-Explorer öffnen"), icon: FolderOpen,
        onPress: () => openDirInLibraryExplorer(sharedPath) }] : undefined, [sharedPath, openDirInLibraryExplorer, t])
    return <PhoneCoverCard media={media} type={type} width={width} blurAdult={blurAdult} progress={progress} badge={facts.badge} badgeFirst={facts.badgeFirst} tag={facts.tag} ownScore={facts.score}
        meta={facts.meta} metaTone={facts.onList ? "accent" : undefined} label={facts.label} menuItems={menuItems}
        metaIcon={local ? <View className="mr-1"><Library size={12} color={facts.onList ? colors.smAccent : colors.smTextSubtle} /></View> : undefined} />
}

/** A title of TVmaze (negative id): its source and year under the title; no list or library marks, AniList has no entry */
export function OtherSourceCard({ media, width }: { media: Media, width: number }) {
    const year = media.startDate?.year
    return <PhoneCoverCard media={media} type="anime" width={width} blurAdult={false} meta={["TVmaze", year].filter(Boolean).join(" · ")} />
}
