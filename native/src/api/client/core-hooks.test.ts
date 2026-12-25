import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { QueryClient } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ client: undefined as unknown, said: [] as string[] }))
vi.mock("@/api/client/requests", () => ({ useServerMutation: (options: unknown) => options, useServerQuery: (options: unknown) => options }))
vi.mock("@tanstack/react-query", async original => ({ ...await original<typeof import("@tanstack/react-query")>(), useQueryClient: () => mocks.client }))
vi.mock("@/components/ui/toast/toast-store", () => ({ toast: { success: (text: string) => mocks.said.push(text) } }))

import { useCoreMutation, useCoreQuery } from "./core-hooks"

const { ANIME_ENTRIES, PLAYLIST } = API_ENDPOINTS

describe("useCoreQuery", () => {
    it("puts the id into address and key", () => {
        expect(useCoreQuery(ANIME_ENTRIES.GetAnimeEntry, { id: 7, enabled: false })).toEqual({
            endpoint: "/api/v1/library/anime-entry/7", method: "GET", queryKey: [ANIME_ENTRIES.GetAnimeEntry.key, "7"], enabled: false,
        })
        expect(useCoreQuery(PLAYLIST.GetPlaylists, { key: ["a", 1] })).toMatchObject({ queryKey: [PLAYLIST.GetPlaylists.key, "a", 1], enabled: true })
    })
})

describe("useCoreMutation", () => {
    it("reads again, then says so", async () => {
        const client = new QueryClient()
        mocks.client = client
        client.setQueryData([PLAYLIST.GetPlaylists.key], [])
        const options = useCoreMutation<boolean, string>(PLAYLIST.DeletePlaylist, { reload: [PLAYLIST.GetPlaylists], message: name => `${name} deleted` })
        const { onSuccess } = options as unknown as { onSuccess: (data: boolean, variables: string) => Promise<void> }
        await onSuccess(true, "one")
        expect(client.getQueryState([PLAYLIST.GetPlaylists.key])?.isInvalidated).toBe(true)
        expect(mocks.said).toEqual(["one deleted"])
    })

    it("leaves the usual error toast alone when the caller has none", () => {
        mocks.client = new QueryClient()
        expect(useCoreMutation(PLAYLIST.DeletePlaylist, { onError: undefined })).not.toHaveProperty("onError")
    })
})
