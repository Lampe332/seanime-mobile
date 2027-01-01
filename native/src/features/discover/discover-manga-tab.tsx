import { useAfterPageEnter } from "@/components/shared/cover-flight"
import { NearRows } from "@/components/shared/near-rows"
import { useTr } from "@/lib/language/app-language"
import { useServerStatus } from "@/state/use-server-status"
import { genreLabel, pickSpotlight, seeAllLinks, withoutFeatured } from "@/features/discover/logic/discover-phone"
import { usePhoneListManga } from "@/features/discover/logic/discover-phone-hooks"
import { unavailable, spotlightLoading, useRowItems, mediaOf, type RowItems } from "@/features/discover/discover-row-data"
import { GenreChips, TabNotice, ALL, DiscoverRow, useDiscoverNearRows } from "@/features/discover/discover-rows"
import { Spotlight, DiscoverCover } from "@/features/discover/discover-cards"
import { atom, useAtom } from "jotai"
import React from "react"


const mangaGenreAtom = atom<string | null>(null)

export const MangaTab = React.memo(function MangaTab() {
    const [genre, setGenre] = useAtom(mangaGenreAtom)
    const blurAdult = !!useServerStatus()?.settings?.anilist?.blurAdultContent
    const jp = useMangaRow("JP", genre)
    const kr = useMangaRow("KR", genre)
    const cn = useMangaRow("CN", genre)
    const spotlight = React.useMemo(() => pickSpotlight(jp.items, { hideAdult: blurAdult }), [jp.items, blurAdult])
    const rest = React.useMemo(() => withoutFeatured(jp.items, spotlight), [jp.items, spotlight])
    const clearGenre = () => setGenre(null)
    const entered = useAfterPageEnter()
    const nearRows = useDiscoverNearRows()
    // nothing loads at all: one notice for the tab, as on Anime
    if (unavailable(jp) && unavailable(kr) && unavailable(cn)) return <>
        {!!genre && <GenreChips genre={genre} onChange={setGenre} />}
        <TabNotice offline={jp.offline || kr.offline || cn.offline} retry={() => {
            jp.retry()
            kr.retry()
            cn.retry()
        }} />
    </>
    return <>
        <GenreChips genre={genre} onChange={setGenre} />
        <Spotlight key={genre ?? ALL} items={spotlight} type="manga" loading={spotlightLoading(jp, spotlight)} stale={jp.stale} />
        <MangaRow country="JP" genre={genre} row={{ ...jp, items: rest }} onClearGenre={clearGenre} />
        <NearRows active={entered} {...nearRows}>
            <MangaRow part={1} country="KR" genre={genre} row={kr} onClearGenre={clearGenre} />
            <MangaRow part={2} country="CN" genre={genre} row={cn} onClearGenre={clearGenre} />
        </NearRows>
    </>
})

function useMangaRow(country: string, genre: string | null) {
    return useRowItems(usePhoneListManga({ page: 1, perPage: 20, sort: ["TRENDING_DESC"], countryOfOrigin: country, genres: genre ? [genre] : undefined }, true), mediaOf)
}

const MANGA_ROWS: Record<string, [string, string]> = {
    JP: ["Trending manga", "Angesagte Manga"],
    KR: ["Trending manhwa", "Angesagte Manhwa"],
    CN: ["Trending manhua", "Angesagte Manhua"],
}

function MangaRow({ part, country, genre, row, onClearGenre }: { part?: number, country: string, genre: string | null, row: RowItems, onClearGenre: () => void }) {
    const t = useTr()
    return <DiscoverRow part={part} title={t(...MANGA_ROWS[country])} qualifier={genre ? genreLabel(t, genre) : undefined} seeAll={seeAllLinks.manga(country, genre)}
        row={row} genre={genre} onClearGenre={onClearGenre} empty={t("Nothing is trending here right now.", "Hier ist gerade nichts angesagt.")}
        renderCard={(media, width) => <DiscoverCover media={media} type="manga" width={width} />} />
}
