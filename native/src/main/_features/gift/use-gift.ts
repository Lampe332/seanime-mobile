// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")
import { useServerQuery } from "@/api/client/requests"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { AL_AnimeCollection, AL_MangaCollection, Anime_Entry, Manga_Entry } from "@/api/generated/types"
import { getEntryPreloadStaleTime } from "@/lib/entry-preloader"
import { useToday } from "@/lib/use-clock"
import {
    favoritePool, giftDismissed, giftExchanged, giftLanded, giftOpened, giftSeason, giftView, nextGift, popularPool, winterGiftAtom,
    type Gift, type GiftKind, type GiftMedia,
} from "@/lib/winter/winter-gift"
import { winterSnowAtom, winterTestDayAtom } from "@/lib/winter/winter-season"
import { usePhoneListAnime } from "@/main/discover/_lib/discover-phone-hooks"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { Image } from "expo-image"
import { useAtom, useAtomValue } from "jotai"
import React from "react"

export type GiftNow = {
    seasonId: string
    phase: "wrapped" | "open"
    kind: GiftKind
    mediaId: number
    title: string
    cover: string | null
    /** The parcel already stands in the snow */
    landed: boolean
    /** Call after it has fallen */
    land: () => void
    /** Swiped away until next winter */
    dismiss: () => void
    media: GiftMedia
    /** A popular title from outside the lists */
    popular: boolean
    /** Seconds; null: unknown */
    createdAt: number | null
    today: string
    /** The paper is off */
    open: () => void
    /** Gives the title back for another one; null: there is no other. Only the page gets it (useGiftPage) */
    exchange: (() => void) | null
    /** The favorites to pass on, anime first, else manga; worked out when called */
    favorites: () => Gift[]
}

const LIST_STALE_TIME = 2 * 60_000
const POPULAR = { page: 1, perPage: 30, sort: ["TRENDING_DESC" as const], isAdult: false }

export const giftTitle = (media: GiftMedia) => media.title?.userPreferred || media.title?.romaji || media.title?.english || ""
export const giftCover = (media: GiftMedia) => media.coverImage?.extraLarge || media.coverImage?.large || media.coverImage?.medium || null

/** A title that is on no list any more, or a popular one that is no longer among the popular ones. Muted: without it there is just no gift. */
function useUnlisted(gift: { mediaId: number, kind: GiftKind } | null) {
    const id = gift?.mediaId ?? 0, manga = gift?.kind === "MANGA"
    const entry = manga ? API_ENDPOINTS.MANGA.GetMangaEntry : API_ENDPOINTS.ANIME_ENTRIES.GetAnimeEntry
    return useServerQuery<Anime_Entry | Manga_Entry>({
        endpoint: entry.endpoint.replace("{id}", String(id)),
        method: entry.methods[0],
        queryKey: [entry.key, String(id)],
        enabled: !!gift,
        muteError: true,
        staleTime: () => getEntryPreloadStaleTime(manga ? "manga" : "anime", id),
    })
}

function useGiftRead(page: boolean): GiftNow | "loading" | null {
    const clock = useToday()
    const today = useAtomValue(winterTestDayAtom) ?? clock
    const on = useAtomValue(winterSnowAtom)
    const [state, setState] = useAtom(winterGiftAtom)
    const mangaOff = useServerStatus()?.settings?.library?.enableManga === false

    const seasonId = on ? giftSeason(today) : null
    // nothing is asked outside of the days, with the switch off or once it was swiped away
    const asks = !!seasonId && !(state?.season === seasonId && state.dismissed)
    // the raw collections of api/hooks, but asked only now and silent: a gift that cannot be read is simply not there
    const animeQuery = useServerQuery<AL_AnimeCollection>({
        endpoint: API_ENDPOINTS.ANILIST.GetRawAnimeCollection.endpoint,
        method: API_ENDPOINTS.ANILIST.GetRawAnimeCollection.methods[0],
        queryKey: [API_ENDPOINTS.ANILIST.GetRawAnimeCollection.key],
        enabled: asks,
        muteError: true,
        staleTime: LIST_STALE_TIME,
    })
    const mangaQuery = useServerQuery<AL_MangaCollection>({
        endpoint: API_ENDPOINTS.MANGA.GetRawAnilistMangaCollection.endpoint,
        method: API_ENDPOINTS.MANGA.GetRawAnilistMangaCollection.methods[0],
        queryKey: [API_ENDPOINTS.MANGA.GetRawAnilistMangaCollection.key],
        enabled: asks && !mangaOff,
        muteError: true,
        staleTime: LIST_STALE_TIME,
    })
    const anime = animeQuery.data ? animeQuery.data.MediaListCollection?.lists ?? [] : undefined
    const manga = mangaOff ? [] : mangaQuery.data ? mangaQuery.data.MediaListCollection?.lists ?? [] : undefined
    const view = asks ? giftView({ seasonId, state, anime, manga }) : null

    const held = view?.phase === "wrapped" || view?.phase === "open" ? view : null
    const noneListed = !!held?.pool && !held.pool.length
    const asksPopular = view?.phase === "popular" || noneListed && (page || !held?.gift.media)
    const popularQuery = usePhoneListAnime(POPULAR, asksPopular)
    const popular = asksPopular && popularQuery.data ? popularPool(popularQuery.data.Page?.media ?? [], anime ?? [], manga ?? []) : null

    const gift = held?.gift ?? (popular && seasonId ? nextGift(popular, state, seasonId) : null)
    const known = gift?.media ?? popular?.find(other => other.mediaId === gift?.mediaId)?.media ?? null
    const unlisted = useUnlisted(gift && !known && !(asksPopular && popularQuery.isPending) ? gift : null)
    const media = known ?? unlisted.data?.media ?? null
    const cover = media && giftCover(media)

    React.useEffect(() => {
        if (cover) void Image.prefetch(cover).catch(() => undefined)
    }, [cover])

    if (!seasonId || !view || view.phase === "none") return null
    if (view.phase === "loading") return animeQuery.isError && !anime || mangaQuery.isError && !manga ? null : "loading"
    if (!gift) return popularQuery.isPending ? "loading" : null
    if (!media) return unlisted.isError || unlisted.isSuccess ? null : "loading"

    const next = page && view.phase === "open" ? nextGift(view.pool?.length ? view.pool : popular, state, seasonId) : null
    return {
        seasonId,
        phase: view.phase === "open" ? "open" : "wrapped",
        kind: gift.kind,
        mediaId: gift.mediaId,
        title: giftTitle(media),
        cover,
        landed: view.phase === "open" || (view.phase === "wrapped" ? view.landed : state?.season === seasonId && state.landed),
        land: () => setState(before => giftLanded(before, seasonId, gift)),
        dismiss: () => setState(before => giftDismissed(before, seasonId)),
        media,
        popular: gift.popular,
        createdAt: gift.createdAt,
        today,
        open: () => setState(before => giftOpened(before, seasonId, gift, Date.now())),
        exchange: next && (() => setState(before => giftExchanged(before, seasonId, next))),
        favorites: () => {
            const loved = favoritePool(anime ?? [], seasonId)
            return loved.length ? loved : favoritePool(manga ?? [], seasonId, "MANGA")
        },
    }
}

/** Null: draw nothing (not the time, switch or GIFT_READY off, still loading, swiped away, nothing fits) */
export function useGift(): GiftNow | null {
    const gift = useGiftRead(false)
    return gift === "loading" ? null : gift
}

/** The same for the page: it waits while "loading" and leads Home at null */
export function useGiftPage(): GiftNow | "loading" | null {
    return useGiftRead(true)
}
