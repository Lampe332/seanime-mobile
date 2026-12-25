import { useServerMutation } from "@/api/client/requests"
import { reloadAll } from "@/api/hooks/list-reload"
import { readListsAnew } from "@/core/anilist/anilist"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { AnilistAnimeLists } from "@/api/types"
import { useMalStatus } from "@/api/hooks/mal.hooks"
import { useOfflineAware } from "@/hooks/use-offline-aware"
import { cn } from "@/components/ui/core/styling"
import { Tabs } from "@/components/ui/tabs/tabs"
import { toast } from "@/components/ui/toast/toast-store"
import { type Translate, useTr } from "@/lib/language/app-language"
import { useRouter } from "@/lib/nav/navigation"
import { atomWithStorage } from "@/lib/storage"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { TABLET_SEGMENT_WIDTH } from "@/lib/device/tablet-ui"
import { useServerStatus } from "@/state/use-server-status"
import { type ListType } from "@/features/lists/logic/lists-phone"
import { ListsAction } from "@/features/lists/lists-phone-header"
import { ListsStats } from "@/features/lists/lists-phone-stats"
import { ListsCollection } from "@/features/lists/lists-collection"
import { useQueryClient } from "@tanstack/react-query"
import { useFocusEffect } from "expo-router"
import { useAtom } from "jotai"
import ChartColumn from "lucide-react-native/icons/chart-column"
import RefreshCcw from "lucide-react-native/icons/refresh-ccw"
import Sparkles from "lucide-react-native/icons/sparkles"
import React from "react"
import { BackHandler, View } from "react-native"


/*
 * "My lists": the anime and manga list by status as cover grids (progress, new episodes, next airing), live search,
 * filter & sort in a sheet, AniList refresh and, as a view of the chosen type, the AniList stats.
 *
 * Home's "My lists" section reads the __myLists_* atoms, this tab never writes them. The grid is one FlashList, so
 * only covers near the screen are drawn. Every card is on the list, so a streaming source or local files suffice for
 * "Add to playlist" (onList).
 */

const typeAtom = atomWithStorage<string>("sea-mobile-lists-type", "anime")

export function ListsPhone() {
    const t = useTr()
    const router = useRouter()
    const serverStatus = useServerStatus()
    const enableManga = !!serverStatus?.settings?.library?.enableManga
    // a real AniList account: the guest (simulated user) keeps its lists on the phone, so it has no stats and nothing to refresh
    const hasAniList = !!serverStatus?.user && !serverStatus.user.isSimulated
    const canStats = hasAniList
    const [storedType, setType] = useAtom(typeAtom)
    const type: ListType = storedType === "manga" && enableManga ? "manga" : "anime"
    // The stats show the chosen type; Back or the switch again returns to the list, and every visit starts on the list.
    const [statsOpen, setStatsOpen] = React.useState(false)
    const stats = statsOpen && canStats
    useFocusEffect(React.useCallback(() => {
        if (!stats) return
        const sub = BackHandler.addEventListener("hardwareBackPress", () => {
            setStatsOpen(false)
            return true
        })
        return () => sub.remove()
    }, [stats]))
    useFocusEffect(React.useCallback(() => () => setStatsOpen(false), []))
    const fromMal = useMalStatus().data?.listService === "mal"
    const { mutate: refresh, mutateAsync: refreshAsync, isPending: refreshing } = useRefreshLists(t, fromMal ? "mal" : hasAniList ? "anilist" : null)
    // pull to refresh: the same "Refresh AniList" (read only), its spinner held by the page until AniList answered; a guest's
    // reads the phone's own lists again and names no service
    const pullRefresh = () => refreshing ? Promise.resolve() : refreshAsync()

    const refreshButton = hasAniList && <ListsAction icon={RefreshCcw} label={t("Refresh", "Aktualisieren")} spinning={refreshing}
        accessibilityLabel={fromMal
            ? (refreshing ? t("Refreshing MyAnimeList", "MyAnimeList wird aktualisiert") : t("Refresh MyAnimeList", "MyAnimeList aktualisieren"))
            : (refreshing ? t("Refreshing AniList", "AniList wird aktualisiert") : t("Refresh AniList", "AniList aktualisieren"))}
        onPress={() => { if (!refreshing) refresh() }} />
    const statsButton = (square: boolean) => canStats
        ? <ListsAction icon={ChartColumn} label={t("Stats", "Statistik")} labeled pressed={stats} square={square} onPress={() => setStatsOpen(open => !open)} />
        : null
    // "Your year" counts from the lists alone, so it shows for every account, the simulated one too
    const wrappedButton = (square: boolean) => serverStatus?.user
        ? <ListsAction icon={Sparkles} label={t("Year", "Jahr")} accessibilityLabel={t("Your year", "Dein Jahr")} labeled square={square} onPress={() => router.push("/wrapped")}
            accessibilityHint={t("Shows what you watched and read this year", "Zeigt, was du dieses Jahr geschaut und gelesen hast")} />
        : null
    // With Manga on, the stats switch sits next to Anime | Manga, whose choice it shows; without, it joins the header actions.
    // the list built anew for a type chosen here rises in; the first one comes with the page
    const [typeSwitched, setTypeSwitched] = React.useState(false)
    const typeSwitch = enableManga ? <TypeSwitch type={type} onType={value => {
        setTypeSwitched(true)
        setType(value)
    }}>{wrappedButton(true)}{statsButton(true)}</TypeSwitch> : null
    const headerStats = enableManga ? null : <>{wrappedButton(false)}{statsButton(false)}</>

    return stats
        ? <ListsStats type={type} typeSwitch={typeSwitch} actions={<>{refreshButton}{headerStats}</>} onRefresh={pullRefresh} />
        : <ListsCollection key={type} type={type} typeSwitch={typeSwitch} refreshButton={refreshButton} statsButton={headerStats} swapOnMount={typeSwitched} onRefresh={pullRefresh} />
}

/**
 * Anime | Manga with the stats switch beside it; on a tablet the segment keeps its 26rem. A new type builds the list
 * anew and this switch with it; the new switch takes over the old one's bubble (`glideMemory`), so it still glides.
 */
function TypeSwitch({ type, onType, children }: { type: ListType, onType: (type: string) => void, children: React.ReactNode }) {
    const t = useTr()
    const { rail } = useTabletLayout()
    return (
        <View accessibilityLabel={t("Anime or manga", "Anime oder Manga")} className="flex-row items-center gap-2">
            {/* a set width (not flex-1) so the switch keeps its size when the search field stands beside it */}
            <View className={cn("min-w-0", rail ? "shrink" : "flex-1")} style={rail ? { width: TABLET_SEGMENT_WIDTH } : undefined}>
                <Tabs variant="segment" value={type} onValueChange={onType} glideMemory="lists-type"
                    items={[{ value: "anime", label: t("Anime", "Anime") }, { value: "manga", label: t("Manga", "Manga") }]} />
            </View>
            {children}
        </View>
    )
}

/**
 * "Refresh AniList" as in the sidebar (the server refreshes the anime list and, in the background, the manga list), with
 * the same invalidations but toasts in the app language that name the service the lists come from (null: a guest's own).
 */
function useRefreshLists(t: Translate, service: "mal" | "anilist" | null) {
    const queryClient = useQueryClient()
    const offlineAware = useOfflineAware()
    return useServerMutation<AnilistAnimeLists>({
        endpoint: API_ENDPOINTS.ANILIST.GetAnimeCollection.endpoint,
        method: API_ENDPOINTS.ANILIST.GetAnimeCollection.methods[1],
        mutationKey: [API_ENDPOINTS.ANILIST.GetAnimeCollection.key],
        onMutate: readListsAnew,
        onSuccess: async () => {
            if (service) toast.success(service === "mal" ? t("MyAnimeList is up to date", "MyAnimeList ist aktuell") : t("AniList is up to date", "AniList ist aktuell"))
            await reloadAll(queryClient, [
                [API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key],
                [API_ENDPOINTS.ANILIST.GetAnimeCollection.key],
                [API_ENDPOINTS.ANILIST.GetRawAnimeCollection.key],
                [API_ENDPOINTS.ANILIST.GetRawAnimeCollectionTags.key],
                [API_ENDPOINTS.ANIME_ENTRIES.GetMissingEpisodes.key],
                [API_ENDPOINTS.MANGA.GetRawAnilistMangaCollection.key],
                [API_ENDPOINTS.MANGA.GetRawAnilistMangaCollectionTags.key],
                [API_ENDPOINTS.MANGA.GetMangaCollection.key],
                [API_ENDPOINTS.ANIME_ENTRIES.GetAnimeEntry.key],
                [API_ENDPOINTS.MANGA.GetMangaEntry.key],
                [API_ENDPOINTS.ANIME_COLLECTION.GetAnimeCollectionSchedule.key],
                [API_ENDPOINTS.ANILIST.GetAniListStats.key],
                [API_ENDPOINTS.ANILIST.AnilistListMissedSequels.key],
            ])
        },
        // Replaces the shared English error toast; a failed sign-in already leads to the login (buildSeaQuery).
        onError: error => {
            if (error.response?.status === 401) return
            if (!service) return void toast.error(t("Your lists could not be refreshed.", "Deine Listen konnten nicht aktualisiert werden."))
            const busy = error.response?.data?.error?.includes("Too many requests")
            if (service === "mal") return void toast.error(busy
                ? t("MyAnimeList is busy right now. Try again in a minute.", "MyAnimeList ist gerade ausgelastet. Versuch es in einer Minute noch einmal.")
                : offlineAware(["MyAnimeList could not be refreshed.", "MyAnimeList konnte nicht aktualisiert werden."],
                    ["No internet connection, so MyAnimeList could not be refreshed.", "Keine Internetverbindung, deshalb konnte MyAnimeList nicht aktualisiert werden."]))
            toast.error(busy
                ? t("AniList is busy right now. Try again in a minute.", "AniList ist gerade ausgelastet. Versuch es in einer Minute noch einmal.")
                : offlineAware(["AniList could not be refreshed.", "AniList konnte nicht aktualisiert werden."],
                    ["No internet connection, so AniList could not be refreshed.", "Keine Internetverbindung, deshalb konnte AniList nicht aktualisiert werden."]))
        },
    })
}
