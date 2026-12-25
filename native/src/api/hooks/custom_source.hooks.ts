import { useCoreQuery } from "@/api/client/core-hooks"
import type { CustomSourceListAnime_Variables, CustomSourceListManga_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { HibikeCustomSource_ListAnimeResponse, HibikeCustomSource_ListMangaResponse } from "@/api/generated/types"

const { CustomSourceListAnime, CustomSourceListManga } = API_ENDPOINTS.CUSTOM_SOURCE

export function useCustomSourceListAnime(variables: CustomSourceListAnime_Variables, { enabled }: { enabled: boolean }) {
    return useCoreQuery<HibikeCustomSource_ListAnimeResponse>(CustomSourceListAnime, { key: [variables], data: variables, enabled })
}

export function useCustomSourceListManga(variables: CustomSourceListManga_Variables, { enabled }: { enabled: boolean }) {
    return useCoreQuery<HibikeCustomSource_ListMangaResponse>(CustomSourceListManga, { key: [variables], data: variables, enabled })
}
