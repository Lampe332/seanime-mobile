import type { AnimeSearchInput } from "@/api/types/variables"
import type { AnilistAnime, AnimeSearchPage, AiringPage } from "@/api/types"
import { useAfterPageEnter } from "@/components/shared/cover-flight"
import { CoverRowBones } from "@/components/shared/cover-bones"
import { useRowCoverWidth } from "@/components/shared/cover-sizes"
import { PagePart } from "@/components/ui/core/page-parts"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { type Translate, useTr } from "@/lib/language/app-language"
import { useClock } from "@/lib/helpers/use-clock"
import { useStagedCount } from "@/features/entry/logic/staged-count"
import { useServerStatus } from "@/state/use-server-status"
import {
    airedAgoLabel, type Airing, byMeanScore, discoverSeasons, episodeTag, genreLabel, latestAiredPerShow, pickSpotlight, recentWindow, type SeasonYear,
    seeAllLinks, withoutFeatured,
} from "@/features/discover/logic/discover-phone"
import { type BecauseRow, sourceTitle } from "@/features/discover/logic/because-you-watched"
import { useBecauseYouWatched, usePhoneListAnime, usePhoneMissedSequels, usePhoneRecentAiring } from "@/features/discover/logic/discover-phone-hooks"
import { DiscoverTodayLine } from "@/features/discover/discover-phone-today"
import { MediaCardRow } from "@/features/media/media-card-row"
import { useDiscoverLook } from "@/features/discover/discover-look-context"
import { useRowItems, mediaOf, unavailable, spotlightLoading, type Media, type RowItems } from "@/features/discover/discover-row-data"
import { GenreChips, TabNotice, ALL, DiscoverRow } from "@/features/discover/discover-rows"
import { Spotlight, DiscoverCover } from "@/features/discover/discover-cards"
import { atom, useAtom } from "jotai"
import React from "react"
import { View } from "react-native"


/** Phone-owned genre filters, one for the anime rows and one for the manga rows; Home's Discover atoms stay untouched. */
const animeGenreAtom = atom<string | null>(null)

/** "Fall 2026 season", "Top of Fall 2026", "Best of Summer 2026" as whole texts, so each language words season and year itself. */
export function seasonTitle(t: Translate, kind: "season" | "top" | "best", { season, year }: SeasonYear) {
    if (kind === "season") {
        switch (season) {
            case "WINTER": return t(`Winter ${year} season`, `Winter-Saison ${year}`)
            case "SPRING": return t(`Spring ${year} season`, `Frühlings-Saison ${year}`)
            case "SUMMER": return t(`Summer ${year} season`, `Sommer-Saison ${year}`)
            default: return t(`Fall ${year} season`, `Herbst-Saison ${year}`)
        }
    }
    if (kind === "top") {
        switch (season) {
            case "WINTER": return t(`Top of Winter ${year}`, `Bestbewertet im Winter ${year}`)
            case "SPRING": return t(`Top of Spring ${year}`, `Bestbewertet im Frühling ${year}`)
            case "SUMMER": return t(`Top of Summer ${year}`, `Bestbewertet im Sommer ${year}`)
            default: return t(`Top of Fall ${year}`, `Bestbewertet im Herbst ${year}`)
        }
    }
    switch (season) {
        case "WINTER": return t(`Best of Winter ${year}`, `Bestbewertet im Winter ${year}`)
        case "SPRING": return t(`Best of Spring ${year}`, `Bestbewertet im Frühling ${year}`)
        case "SUMMER": return t(`Best of Summer ${year}`, `Bestbewertet im Sommer ${year}`)
        default: return t(`Best of Fall ${year}`, `Bestbewertet im Herbst ${year}`)
    }
}

/**
 * The anime rows. The genre-aware ones come first, right under the chips (spotlight, trending, both season rows); the
 * rest (aired, missed, coming soon, movies) shows every genre.
 */
// memo: no props, so a render of Discover (the tab bar, the subtitle) does not rebuild every row of the tab
export const AnimeTab = React.memo(function AnimeTab() {
    const t = useTr()
    const [genre, setGenre] = useAtom(animeGenreAtom)
    const look = useDiscoverLook()
    const now = useClock()
    const seasons = React.useMemo(() => discoverSeasons(new Date(now)), [now])
    const blurAdult = !!useServerStatus()?.settings?.anilist?.blurAdultContent
    const trending = useRowItems(usePhoneListAnime({ page: 1, perPage: 20, sort: ["TRENDING_DESC"], genres: genre ? [genre] : undefined }, true), mediaOf)
    const recentRange = recentWindow(now)
    const recent = useRowItems(usePhoneRecentAiring({ page: 1, perPage: 50, ...recentRange }, true), recentOf)
    const spotlight = React.useMemo(() => pickSpotlight(trending.items, { hideAdult: blurAdult, skipUnreleased: true }), [trending.items, blurAdult])
    const rest = React.useMemo(() => withoutFeatured(trending.items, spotlight), [trending.items, spotlight])
    const qualifier = genre ? genreLabel(t, genre) : undefined
    const clearGenre = () => setGenre(null)
    // the first screen (chips, spotlight, trending) comes with the page; the rows under it one per frame once the page has
    // risen in (S22: the first open built 543–715 views in the frame of the tap, 26–31 % janky); built once, the tab stays
    const entered = useAfterPageEnter()
    const below = useStagedCount(BELOW_ROWS, { first: 0, step: 1, active: entered })

    // AniList, the server or the connection is down when both rows of the first screen fail: one notice, not a wall of them.
    // With a genre chosen the chips stay, so "All" (often still cached) is one tap away.
    if (unavailable(trending) && unavailable(recent)) return <>
        {!!genre && <GenreChips genre={genre} onChange={setGenre} />}
        <TabNotice offline={trending.offline || recent.offline} retry={() => {
            trending.retry()
            recent.retry()
        }} />
    </>

    return <>
        <GenreChips genre={genre} onChange={setGenre} />
        <Spotlight key={genre ?? ALL} items={spotlight} type="anime" loading={spotlightLoading(trending, spotlight)} stale={trending.stale} />
        <DiscoverTodayLine fresh={look.fresh} />
        <DiscoverRow title={t("Trending now", "Gerade angesagt")} qualifier={qualifier} seeAll={seeAllLinks.trending(genre)} row={{ ...trending, items: rest }}
            genre={genre} onClearGenre={clearGenre} empty={t("Nothing is trending right now.", "Gerade ist nichts angesagt.")}
            renderCard={(media, width) => <DiscoverCover media={media} type="anime" width={width} />} />
        {below > 0 && <BecauseYouWatchedBlocks />}
        {below > 1 && <SeasonBlock part={3} season={seasons.current} genre={genre} onClearGenre={clearGenre}
            title={seasonTitle(t, "top", seasons.current)} />}
        {below > 2 && <SeasonBlock part={4} season={seasons.previous} genre={genre} onClearGenre={clearGenre}
            title={seasonTitle(t, "best", seasons.previous)} />}
        {below > 3 && <RecentBlock row={recent} />}
        {below > 4 && <MissedBlock />}
        {below > 5 && <AnimeBlock part={7} title={t("Coming soon", "Demnächst")} seeAll={seeAllLinks.upcoming()} variables={UPCOMING} releaseMark={false}
            empty={t("No announced anime right now.", "Gerade sind keine Anime angekündigt.")} />}
        {below > 6 && <AnimeBlock part={8} title={t("Trending movies", "Angesagte Filme")} seeAll={seeAllLinks.movies()} variables={MOVIES}
            empty={t("No movies are trending right now.", "Gerade sind keine Filme angesagt.")} />}
    </>
})

/** The anime rows under the first screen, staged in AnimeTab; their `part` is their order from the top (page-parts.tsx) */
const BELOW_ROWS = 7

const UPCOMING: AnimeSearchInput = { page: 1, perPage: 20, sort: ["TRENDING_DESC"], status: ["NOT_YET_RELEASED"] }
const MOVIES: AnimeSearchInput = { page: 1, perPage: 20, format: "MOVIE", sort: ["TRENDING_DESC"], status: ["RELEASING", "FINISHED"] }
const recentOf = (data: AiringPage | null) => latestAiredPerShow(data?.Page?.airingSchedules)
const missedOf = (data: AnilistAnime[] | null) => (data ?? []).filter(Boolean) as Media[]
const sortedByScore = (data: AnimeSearchPage | null) => {
    const media = mediaOf(data)
    return media && byMeanScore(media)
}

/** Top of this season / best of last season: score-sorted with the score under each cover, by the shared genre. */
function SeasonBlock({ part, season, genre, onClearGenre, title }: { part: number, season: SeasonYear, genre: string | null, onClearGenre: () => void, title: string }) {
    const t = useTr()
    const row = useRowItems(usePhoneListAnime({
        page: 1, perPage: 20, sort: ["SCORE_DESC"], season: season.season, seasonYear: season.year, genres: genre ? [genre] : undefined,
    }, true), sortedByScore)
    return <DiscoverRow part={part} title={title} qualifier={genre ? genreLabel(t, genre) : undefined} seeAll={seeAllLinks.season(season, genre)} row={row}
        genre={genre} onClearGenre={onClearGenre} empty={t("No rated anime for this season yet.", "Für diese Saison gibt es noch keine bewerteten Anime.")}
        renderCard={(media, width) => <DiscoverCover media={media} type="anime" width={width} line="score" />} />
}

/** Coming soon and trending movies: no genre. */
function AnimeBlock({ part, title, seeAll, variables, empty, releaseMark = true }: {
    part: number
    title: string
    seeAll: string
    variables: AnimeSearchInput
    empty: string
    releaseMark?: boolean
}) {
    const row = useRowItems(usePhoneListAnime(variables, true), mediaOf)
    return <DiscoverRow part={part} title={title} seeAll={seeAll} row={row} empty={empty}
        renderCard={(media, width) => <DiscoverCover media={media} type="anime" width={width} releaseMark={releaseMark} />} />
}

/**
 * Episodes of the last 14 days, one card per show; hidden when nothing aired. No "See all": the calendar shows the
 * user's list by default, not this row.
 */
function RecentBlock({ row }: { row: RowItems<Airing> }) {
    const t = useTr()
    const now = useClock()
    if (row.items && !row.items.length) return null
    return <DiscoverRow part={5} title={t("Aired recently", "Kürzlich ausgestrahlt")} row={row} empty=""
        renderCard={(item, width) => <DiscoverCover media={item.media!} type="anime" width={width} tag={episodeTag(t, item)} after={airedAgoLabel(t, item.airingAt, now)} />} />
}

/**
 * Sequels to finished or paused anime that are not on the list yet; shown only with titles: no heading that
 * disappears again while the user scrolls to it.
 */
function MissedBlock() {
    const t = useTr()
    const row = useRowItems(usePhoneMissedSequels(true), missedOf)
    if (!row.failed && !row.offline && !row.items?.length) return null
    return <DiscoverRow part={6} title={t("You might have missed", "Vielleicht verpasst")} row={row} empty=""
        note={t("Sequels to anime on your list that you have not added yet.", "Fortsetzungen von Anime auf deiner Liste, die dort noch fehlen.")}
        renderCard={(media, width) => <DiscoverCover media={media} type="anime" width={width} />} />
}

/**
 * "Because you watched {title}": AniList's recommendations to up to two anime the user finished lately, without titles on
 * their lists (because-you-watched.ts). Bones only once a source is known; a row that fails or ends up with too few
 * titles stays away without a notice.
 */
function BecauseYouWatchedBlocks() {
    const rows = useBecauseYouWatched()
    return <>{rows.map((row, index) => <BecauseYouWatchedRow key={row.source.id} part={index + 1} row={row} />)}</>
}

function BecauseYouWatchedRow({ part, row }: { part: number, row: BecauseRow }) {
    const t = useTr()
    const coverWidth = useRowCoverWidth()
    const template = t("Because you watched {0}", "Weil du {0} geschaut hast")
    const source = sourceTitle(row.source)
    const title = template.replace("{0}", () => source)
    // the words around {0} in any language, quieter than the anime's title
    const at = template.indexOf("{0}")
    const [before, after] = at < 0 ? [template, ""] : [template.slice(0, at), template.slice(at + 3)]
    // PhoneSection's head; a long title wraps to a second line (some are a sentence long), a wide screen keeps one
    return (
        <PagePart order={part}><View className="gap-3">
            <View className="min-h-9 flex-row items-center">
                <SectionTitle className="min-w-0 shrink" numberOfLines={2} ellipsizeMode="tail">
                    {!!before && <Text className="text-xl leading-[27px] font-medium text-sm-text-muted">{before}</Text>}
                    {at >= 0 && source}
                    {!!after && <Text className="text-xl leading-[27px] font-medium text-sm-text-muted">{after}</Text>}
                </SectionTitle>
            </View>
            {!row.items ? (
                <CoverRowBones label={`${title}: ${t("loading", "wird geladen")}`} />
            ) : (
                <MediaCardRow data={row.items} keyOf={media => String(media.id)} renderCard={(media, width) => <DiscoverCover media={media} type="anime" width={width} />}
                    desired={coverWidth} bottom={4} />
            )}
        </View></PagePart>
    )
}
