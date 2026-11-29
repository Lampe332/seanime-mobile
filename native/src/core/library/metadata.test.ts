import { describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { openDatabaseSync } from "../../../test/expo-sqlite"
import { device } from "../account/__fixtures__/harness"
import type { CoreEnvironment } from "../registry"
import { TMDB_TOKEN_SECRET, TMDB_URL } from "../tmdb/client"
import { tmdbImageUrl } from "../tmdb/tmdb"
import { animeMetadata, clearlogoOf, clearlogoPart, fanartOf, fanartPart, METADATA_URL, metadataOf, tmdbSeasonPlan, withTmdb } from "./metadata"

/* Titles, numbers and dates are made up. */

type Json = Record<string, unknown>

const MEDIA_ID = 4242
const TMDB_ID = 77
const driver = (name: string) => sqlDriverFor(openDatabaseSync(name) as never)

const aniZip = (fields: Json = {}, mappings: Json = {}) => ({
    titles: { en: "Made Up" },
    episodes: {
        1: { episodeNumber: 13, seasonNumber: 2, absoluteEpisodeNumber: 13, airDate: "2026-01-05", title: { en: "One" }, image: "https://a.example/1.jpg" },
        2: { episodeNumber: 14, seasonNumber: 2, absoluteEpisodeNumber: 14, airDate: "2026-01-12", title: {}, image: "" },
        ...fields,
    },
    episodeCount: 3, specialCount: 0,
    mappings: { anilist_id: MEDIA_ID, themoviedb_id: TMDB_ID, ...mappings },
})

const tmdbEpisode = (episode_number: number, name: string, air_date: string | null) =>
    ({ episode_number, name, overview: "", still_path: `/s${episode_number}.jpg`, air_date })

const SEASON_EN = { season_number: 2, episodes: [
    tmdbEpisode(13, "One EN", "2026-01-05"), tmdbEpisode(14, "Two", "2026-01-12"), tmdbEpisode(15, "Three", "2026-01-19"), tmdbEpisode(16, "Four", null),
] }
const SEASON_DE = { season_number: 2, episodes: [tmdbEpisode(13, "Eins", "2026-01-05"), tmdbEpisode(14, "Folge 14", "2026-01-12"), tmdbEpisode(15, "Drei", "2026-01-19")] }
const SEASON_JA = { season_number: 2, episodes: [tmdbEpisode(13, "一", "2026-01-05"), tmdbEpisode(14, "第14話", "2026-01-12"), tmdbEpisode(15, "三", "2026-01-19")] }
const SEASON_ZH = { season_number: 2, episodes: [tmdbEpisode(13, "壹", "2026-01-05"), tmdbEpisode(14, "第14集", "2026-01-12"), tmdbEpisode(15, "叁", "2026-01-19")] }
const IMAGES = { backdrops: [{ file_path: "/b.jpg", width: 1920, height: 1080, iso_639_1: null, vote_average: 5 }], logos: [], posters: [] }

function phone(options: { token?: boolean, language?: string, aniZip?: unknown, season?: unknown, movie?: unknown } = {}) {
    const calls: string[] = []
    const answers: Record<string, unknown> = {
        [METADATA_URL + MEDIA_ID]: options.aniZip ?? aniZip(),
        [`${TMDB_URL}/tv/${TMDB_ID}/season/2?language=en-US`]: options.season ?? SEASON_EN,
        [`${TMDB_URL}/tv/${TMDB_ID}/season/2?language=de-DE`]: SEASON_DE,
        [`${TMDB_URL}/tv/${TMDB_ID}/season/2?language=ja-JP`]: SEASON_JA,
        [`${TMDB_URL}/tv/${TMDB_ID}/season/2?language=zh-CN`]: SEASON_ZH,
        [`${TMDB_URL}/tv/${TMDB_ID}/images?include_image_language=en,ja,null`]: IMAGES,
        [`${TMDB_URL}/movie/${TMDB_ID}?language=de-DE`]: options.movie,
    }
    const fetch = async (url: string) => {
        calls.push(url)
        const body = answers[url]
        return body === undefined ? new Response("{}", { status: 404 }) : new Response(JSON.stringify(body), { status: 200 })
    }
    const time = Date.UTC(2026, 10, 28)
    const one = device(driver, () => time)
    if (options.token !== false) one.secrets.set(TMDB_TOKEN_SECRET, "made-up-token")
    const environment = { ...one.environment, fetch, sleep: async () => undefined, language: () => options.language ?? "en" } as unknown as CoreEnvironment & { language: () => string }
    return { environment, calls, secrets: one.secrets, tmdbCalls: () => calls.filter(url => url.startsWith(TMDB_URL)) }
}

const episodesOf = (metadata: Json | null) => (metadata?.episodes ?? {}) as Record<string, Json>

describe("TMDB next to ani.zip", () => {
    it("fills missing titles and pictures, adds episodes up to ani.zip's count and keeps ani.zip's numbers", async () => {
        const { environment } = phone()
        const episodes = episodesOf(await animeMetadata(environment, MEDIA_ID))
        expect(Object.keys(episodes)).toEqual(["1", "2", "3"])
        expect(episodes["1"]).toMatchObject({ title: "One", image: "https://a.example/1.jpg", episodeNumber: 13, seasonNumber: 2, absoluteEpisodeNumber: 13 })
        expect(episodes["2"]).toMatchObject({ title: "Two", image: tmdbImageUrl("/s14.jpg", "w500"), hasImage: true, episodeNumber: 14, seasonNumber: 2, absoluteEpisodeNumber: 14 })
        expect(episodes["3"]).toMatchObject({ title: "Three", episodeNumber: 15, seasonNumber: 2, airDate: "2026-01-19" })
    })

    it("gives TMDB's German titles when the app speaks German, but no stand-in name", async () => {
        const { environment } = phone({ language: "de" })
        const episodes = episodesOf(await animeMetadata(environment, MEDIA_ID))
        expect([episodes["1"].title, episodes["2"].title, episodes["3"].title]).toEqual(["Eins", "Two", "Drei"])
        expect(episodes["1"]).toMatchObject({ episodeNumber: 13, seasonNumber: 2, image: "https://a.example/1.jpg" })
    })

    it("asks TMDB in every app language and skips its stand-in names there too", async () => {
        const japanese = phone({ language: "ja" })
        const ja = episodesOf(await animeMetadata(japanese.environment, MEDIA_ID))
        expect([ja["1"].title, ja["2"].title, ja["3"].title]).toEqual(["一", "Two", "三"])
        const chinese = phone({ language: "zh-Hans" })
        const zh = episodesOf(await animeMetadata(chinese.environment, MEDIA_ID))
        expect([zh["1"].title, zh["2"].title, zh["3"].title]).toEqual(["壹", "Two", "叁"])
        expect(chinese.tmdbCalls()).toContain(`${TMDB_URL}/tv/${TMDB_ID}/season/2?language=zh-CN`)
    })

    it("asks TMDB only in English when the app speaks English", async () => {
        const { environment, tmdbCalls } = phone()
        await animeMetadata(environment, MEDIA_ID)
        expect(tmdbCalls().filter(url => url.includes("/season/"))).toEqual([`${TMDB_URL}/tv/${TMDB_ID}/season/2?language=en-US`])
    })

    it("the core's environment carries the app's language: with \"de\" the German title arrives", async () => {
        const { environment } = phone()
        const german: CoreEnvironment = { ...environment, language: () => "de" }
        const episodes = episodesOf(await animeMetadata(german, MEDIA_ID))
        expect(episodes["1"].title).toBe("Eins")
    })

    it("without a token asks TMDB nothing and keeps ani.zip's metadata", async () => {
        const { environment, calls } = phone({ token: false })
        expect(await animeMetadata(environment, MEDIA_ID)).toEqual(metadataOf(aniZip()))
        expect(calls).toEqual([METADATA_URL + MEDIA_ID])
    })

    it("keeps only ani.zip's answer: without the token the kept metadata has no TMDB parts", async () => {
        const { environment, secrets } = phone()
        expect(episodesOf(await animeMetadata(environment, MEDIA_ID))["2"].title).toBe("Two")
        secrets.delete(TMDB_TOKEN_SECRET)
        expect(await animeMetadata(environment, MEDIA_ID)).toEqual(metadataOf(aniZip()))
    })

    it("an unsure season mixes nothing: two seasons in ani.zip, or air dates that disagree", async () => {
        const twoSeasons = phone({ aniZip: aniZip({ 2: { episodeNumber: 1, seasonNumber: 3, airDate: "2026-01-12", title: {} } }) })
        expect(await animeMetadata(twoSeasons.environment, MEDIA_ID)).toEqual(metadataOf(aniZip({ 2: { episodeNumber: 1, seasonNumber: 3, airDate: "2026-01-12", title: {} } })))
        expect(twoSeasons.tmdbCalls()).toEqual([])
        expect(tmdbSeasonPlan(episodesOf(metadataOf(aniZip())))).toEqual({ season: 2, shift: 12 })

        const otherDates = phone({ season: { season_number: 2, episodes: [tmdbEpisode(13, "X", "2025-03-01"), tmdbEpisode(14, "Y", "2025-03-08")] } })
        expect(await animeMetadata(otherDates.environment, MEDIA_ID)).toEqual(metadataOf(aniZip()))
    })

    it("a TMDB failure leaves the metadata as it is", async () => {
        const { environment } = phone({ season: "not a season" })
        expect(await animeMetadata(environment, MEDIA_ID)).toEqual(metadataOf(aniZip()))
    })

    it("asks for a backdrop only when AniList has no banner", async () => {
        const metadata = metadataOf(aniZip())
        const withBanner = phone()
        expect((await withTmdb(withBanner.environment, metadata, { hasBanner: true })).backdrop).toBeNull()
        expect(withBanner.tmdbCalls().some(url => url.includes("/images"))).toBe(false)
        const noBanner = phone()
        expect((await withTmdb(noBanner.environment, metadata, { hasBanner: false })).backdrop).toBe(tmdbImageUrl("/b.jpg"))
    })

    it("a film: TMDB's German title only when it is not the original one", async () => {
        const film = (title: string) => phone({
            language: "de",
            aniZip: aniZip({ 2: undefined }, { type: "MOVIE" }),
            movie: { id: TMDB_ID, title, original_title: "Eiga", overview: "", backdrop_path: "/m.jpg", release_date: "2026-01-05" },
        })
        expect(episodesOf(await animeMetadata(film("Der Film").environment, MEDIA_ID))["1"].title).toBe("Der Film")
        expect(episodesOf(await animeMetadata(film("Eiga").environment, MEDIA_ID))["1"].title).toBe("One")
    })
})

describe("ani.zip's Fanart", () => {
    const answer = (images: unknown) => ({ titles: { "x-jat": "Cowboy Bebop" }, episodes: { 1: { episodeNumber: 1, title: { en: "Asteroid Blues" } } }, images })
    it("keeps the first https Fanart, not the banner, poster or logo", () => {
        const images = [
            { coverType: "Banner", url: "https://artworks.thetvdb.com/banners/v4/series/76885/banners/688bfe4e8451b.jpg" },
            { coverType: "Poster", url: "https://artworks.thetvdb.com/banners/posters/76885-4.jpg" },
            { coverType: "Fanart", url: "https://artworks.thetvdb.com/banners/fanart/original/76885-20.jpg" },
            { coverType: "Fanart", url: "https://artworks.thetvdb.com/banners/fanart/original/76885-21.jpg" },
            { coverType: "Clearlogo", url: "https://artworks.thetvdb.com/banners/v4/series/76885/clearlogo/611b7fa9c4ac2.png" },
        ]
        expect(fanartOf(images)).toBe("https://artworks.thetvdb.com/banners/fanart/original/76885-20.jpg")
        expect(metadataOf(answer(images))?.fanart).toBe("https://artworks.thetvdb.com/banners/fanart/original/76885-20.jpg")
    })
    it("skips an empty, plain-http or broken Fanart entry", () => {
        expect(fanartOf([{ coverType: "Fanart", url: "" }, { coverType: "Fanart", url: "http://example.org/a.jpg" }, null, "x",
            { coverType: "Fanart", url: "https://artworks.thetvdb.com/banners/v4/series/81797/backgrounds/616009a8bd688.jpg" }]))
            .toBe("https://artworks.thetvdb.com/banners/v4/series/81797/backgrounds/616009a8bd688.jpg")
    })
    it("has no field without images or without a Fanart", () => {
        for (const images of [undefined, null, {}, [], [{ coverType: "Banner", url: "https://artworks.thetvdb.com/banners/blank/80472.jpg" }]]) {
            const metadata = metadataOf(answer(images))
            expect(metadata).not.toBeNull()
            expect(metadata).not.toHaveProperty("fanart")
        }
    })
})

describe("ani.zip's Clearlogo", () => {
    const answer = (images: unknown) => ({ titles: { "x-jat": "Cowboy Bebop" }, episodes: { 1: { episodeNumber: 1, title: { en: "Asteroid Blues" } } }, images })
    const logo = "https://artworks.thetvdb.com/banners/v4/series/76885/clearlogo/611b7fa9c4ac2.png"
    it("keeps the first https Clearlogo of the same answer, not the Fanart, banner or poster", () => {
        const images = [
            { coverType: "Banner", url: "https://artworks.thetvdb.com/banners/v4/series/76885/banners/688bfe4e8451b.jpg" },
            { coverType: "Fanart", url: "https://artworks.thetvdb.com/banners/fanart/original/76885-20.jpg" },
            { coverType: "Clearlogo", url: "http://example.org/logo.png" },
            { coverType: "Clearlogo", url: ` ${logo} ` },
            { coverType: "Clearlogo", url: "https://artworks.thetvdb.com/banners/v4/series/76885/clearlogo/other.png" },
        ]
        expect(clearlogoOf(images)).toBe(logo)
        const metadata = metadataOf(answer(images))
        expect(metadata?.clearlogo).toBe(logo)
        expect(metadata?.fanart).toBe("https://artworks.thetvdb.com/banners/fanart/original/76885-20.jpg")
        expect(clearlogoPart(metadata)).toEqual({ clearlogoImage: logo })
        expect(fanartPart(metadata)).toEqual({ fanartImage: "https://artworks.thetvdb.com/banners/fanart/original/76885-20.jpg" })
    })
    it("has no field without a Clearlogo, and an older state gives none", () => {
        for (const images of [undefined, null, {}, [], [{ coverType: "Fanart", url: "https://artworks.thetvdb.com/banners/fanart/original/1.jpg" }], [{ coverType: "Clearlogo", url: "" }]]) {
            const metadata = metadataOf(answer(images))
            expect(metadata).not.toHaveProperty("clearlogo")
            expect(clearlogoPart(metadata)).toEqual({})
        }
        expect(clearlogoPart(null)).toEqual({})
        expect(clearlogoPart({ titles: {} })).toEqual({})
    })
})
