import { useCoreQuery } from "@/api/client/core-hooks"
import type { CustomSourceAnimeInput, CustomSourceMangaInput } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { CustomSourceAnimePage, CustomSourceMangaPage } from "@/api/types"

const { CustomSourceListAnime, CustomSourceListManga } = API_ENDPOINTS.CUSTOM_SOURCE

export function useCustomSourceAnime(variables: CustomSourceAnimeInput, { enabled }: { enabled: boolean }) {
    return useCoreQuery<CustomSourceAnimePage>(CustomSourceListAnime, { key: [variables], data: variables, enabled })
}

export function useCustomSourceManga(variables: CustomSourceMangaInput, { enabled }: { enabled: boolean }) {
    return useCoreQuery<CustomSourceMangaPage>(CustomSourceListManga, { key: [variables], data: variables, enabled })
}
