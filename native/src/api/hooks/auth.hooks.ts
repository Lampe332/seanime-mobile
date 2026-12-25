import { failureText } from "@/api/client/core-error-text"
import { type CoreRoute, useCoreMutation, useReload } from "@/api/client/core-hooks"
import type { Login_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Status } from "@/api/generated/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import { useRouter } from "@/lib/navigation"
import { useSetServerStatus } from "@/main/_hooks/use-server-status"

const { ANILIST, ANIME_COLLECTION, ANIME_ENTRIES, AUTH, MANGA } = API_ENDPOINTS

/** The account's lists, read again before Home opens */
const LISTS: CoreRoute[] = [
    ANIME_COLLECTION.GetLibraryCollection,
    ANILIST.GetRawAnimeCollection,
    ANILIST.GetRawAnimeCollectionTags,
    ANILIST.GetAnimeCollection,
    MANGA.GetRawAnilistMangaCollection,
    MANGA.GetRawAnilistMangaCollectionTags,
    MANGA.GetMangaCollection,
    // worked out from the account's lists; Home and Discover share it
    ANILIST.AnilistListMissedSequels,
]

/** What may follow while Home is already open */
const REST: CoreRoute[] = [
    ANIME_ENTRIES.GetMissingEpisodes,
    ANIME_ENTRIES.GetAnimeEntry,
    MANGA.GetMangaEntry,
    ANIME_COLLECTION.GetAnimeCollectionSchedule,
    ANIME_ENTRIES.GetUpcomingEpisodes,
    ANILIST.GetAniListStats,
]

function useOpenHomeAnew() {
    const reload = useReload()
    const router = useRouter()

    return async (beforeHome?: () => void) => {
        for (const route of LISTS) await reload(route)
        beforeHome?.()
        router.push("/")
        void reload(...REST)
    }
}

/** `quietFailure`: the caller explains a failure itself (switching accounts) */
export function useLogin({ quietFailure = false }: { quietFailure?: boolean } = {}) {
    const openHomeAnew = useOpenHomeAnew()
    const setServerStatus = useSetServerStatus()

    return useCoreMutation<Status, Login_Variables>(AUTH.Login, {
        onSuccess: async data => {
            if (!data) return
            toast.success(tr("Signed in", "Angemeldet"))
            await openHomeAnew(() => setServerStatus(data))
        },
        onError: error => {
            if (!quietFailure) toast.error(failureText(error.message))
        },
    })
}

export function useLogout() {
    const openHomeAnew = useOpenHomeAnew()
    const setServerStatus = useSetServerStatus()

    return useCoreMutation<Status>(AUTH.Logout, {
        onSuccess: async data => {
            if (data) setServerStatus(data)
            toast.success(tr("Signed out", "Abgemeldet"))
            await openHomeAnew()
        },
    })
}
