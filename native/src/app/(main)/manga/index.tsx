import { useHandleMangaCollection } from "@/features/manga/logic/use-manga-collection"
import { MangaLibraryPhone } from "@/features/manga/manga-library-phone"

// The Manga tab at the web app's path "/manga" (manga/page.tsx → MangaLibraryPhone); Menu › Manga.
export default function MangaLibraryRoute() {
    const {
        mangaCollectionLoading,
        mangaCollectionError,
        refetchMangaCollection,
        mangaCollectionLists,
        rawMangaCollectionLists,
        latestChapterNumbers,
        storedFilters,
        storedProviders,
    } = useHandleMangaCollection({ redirectOnError: false, keepGenresOnUnreadToggle: true })

    return <MangaLibraryPhone
        lists={mangaCollectionLists}
        rawLists={rawMangaCollectionLists}
        loading={mangaCollectionLoading}
        // a reload that fails (offline) keeps the list that is shown
        error={mangaCollectionError && !rawMangaCollectionLists}
        onRetry={() => void refetchMangaCollection()} onRefresh={() => refetchMangaCollection()}
        latestChapterNumbers={latestChapterNumbers}
        storedProviders={storedProviders}
        storedFilters={storedFilters}
    />
}
