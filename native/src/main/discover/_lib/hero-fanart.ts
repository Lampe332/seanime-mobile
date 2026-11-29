import { useServerQuery } from "@/api/client/requests"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Anime_Entry, Nullish } from "@/api/generated/types"
import { HERO_FANART_WAIT_MS, heroBackdropOf, keptHeroBackdrop } from "@/lib/helpers/media-images"
import React from "react"

/*
 * ani.zip's Fanart for a hero (discover spotlight, Home's discover card). The own core carries it on the anime's entry
 * (library.ts `fanartImage`), so the hero asks the entry page's own query (same endpoint and key): a later tap on the
 * title opens from that cache. Only the card in view and the next one ask (heroFanartIds); a failed or slow answer falls
 * back to AniList's banner without a message. The title logo (Clearlogo) comes from the same answer: no further question.
 */

/** The entry kept that long: the Fanart of an anime does not change within a session */
const HERO_FANART_STALE_MS = 6 * 60 * 60 * 1000
const HERO_FANART_GC_MS = 30 * 60 * 1000

type HeroAnime = { id: number, bannerImage?: Nullish<string>, coverImage?: Nullish<{ extraLarge?: Nullish<string>, large?: Nullish<string>, medium?: Nullish<string> }> }

/**
 * - "ask": asks for the entry and waits up to HERO_FANART_WAIT_MS before the banner shows
 * - "hold": no question yet (a card out of view); shows what the cache already has, else no picture
 * - "skip": never asks (manga); AniList's banner right away
 */
export type HeroFanartMode = "ask" | "hold" | "skip"

/**
 * The hero's picture ("" while it still waits), whether it is ani.zip's Fanart, and the title logo (ani.zip's Clearlogo
 * from the same answer, "" for text) kept with the picture: the hero shows its title once `uri` is there.
 */
export function useHeroBackdrop(anime: HeroAnime, mode: HeroFanartMode): { uri: string, fanart: boolean, logo: string } {
    const skip = mode === "skip"
    const query = useServerQuery<Anime_Entry>({
        endpoint: API_ENDPOINTS.ANIME_ENTRIES.GetAnimeEntry.endpoint.replace("{id}", String(anime.id)),
        method: API_ENDPOINTS.ANIME_ENTRIES.GetAnimeEntry.methods[0],
        queryKey: [API_ENDPOINTS.ANIME_ENTRIES.GetAnimeEntry.key, String(anime.id)],
        enabled: mode === "ask" && !!anime.id,
        muteError: true,
        retry: false,
        staleTime: HERO_FANART_STALE_MS,
        gcTime: HERO_FANART_GC_MS,
    })
    const [waitedFor, setWaitedFor] = React.useState<number | null>(null)
    React.useEffect(() => {
        if (mode !== "ask") return
        const timer = setTimeout(() => setWaitedFor(anime.id), HERO_FANART_WAIT_MS)
        return () => clearTimeout(timer)
    }, [mode, anime.id])
    const fanart = skip ? undefined : query.data?.fanartImage
    const candidate = heroBackdropOf(anime, { fanart, answered: skip || query.isSuccess || query.isError, waitedOut: waitedFor === anime.id })
    // the first picture chosen for this anime stays (state from the previous render, set while rendering as React allows)
    const [kept, setKept] = React.useState<{ id: number, uri: string, logo: string } | null>(null)
    const now = keptHeroBackdrop(kept, anime.id, candidate, skip ? undefined : query.data?.clearlogoImage)
    if (now !== kept) setKept(now)
    const uri = now?.uri ?? ""
    return { uri, fanart: !!uri && uri === fanart, logo: now?.logo ?? "" }
}
