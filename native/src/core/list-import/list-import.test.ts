// geschrieben nach: erfundene Exportdateien im Format von MAL, Shikimori (export.xml.builder) und Kitsu; AniList als Fake-Fetch

import { gunzipSync, gzipSync, strToU8 } from "fflate"
import { beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { ANILIST_URL } from "../anilist/client"
import { storedEntry } from "../anilist/store"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import type { CoreEnvironment } from "../registry"
import { applyImport } from "./apply"
import { matchImport, titleMatches } from "./match"
import { buildImportPlan, fieldsFor, planImport, stateOf } from "./plan"
import { BROKEN_EXPORT, GZIP_BROKEN, GZIP_UNSUPPORTED, type ImportItem, ListImportError, NOT_AN_EXPORT, WRONG_KIND, readMalExport, statusFromExport } from "./read"

/* The list import against invented export files and a fetch double for AniList; never the network. */

type Json = Record<string, unknown>
let clock = 9_000_000
let database: Promise<CoreDatabase> | null = null
let anilistDown = false
const asked: number[][] = []
/** AniList's titles by MAL number; a number missing here is not on AniList */
const ON_ANILIST: Record<number, { romaji: string, english?: string, synonyms?: string[] }> = {
    1: { romaji: "Cowboy Bebop" },
    5114: { romaji: "Hagane no Renkinjutsushi: Fullmetal Alchemist", english: "Fullmetal Alchemist: Brotherhood" },
    9253: { romaji: "Steins;Gate" },
    // Shikimori's number that is not MAL's: AniList has another title under it
    777: { romaji: "Gintama", english: "Gintama" },
    2: { romaji: "Berserk" },
    13: { romaji: "One Piece" },
}

const environment = {
    fetch: async (url: string, init: { body?: string }) => {
        if (!url.startsWith(ANILIST_URL)) return new Response("{}", { status: 404 })
        if (anilistDown) return new Response(JSON.stringify({ errors: [{ message: "down" }] }), { status: 503 })
        const { query, variables } = JSON.parse(init.body ?? "{}") as { query: string, variables: { ids: number[] } }
        asked.push(variables.ids)
        const type = query.includes("type: MANGA") ? "MANGA" : "ANIME"
        const media = variables.ids.filter(id => ON_ANILIST[id]).map(id => ({
            id: 100_000 + id, idMal: id, type, status: "FINISHED", episodes: 12, chapters: 100, synonyms: ON_ANILIST[id].synonyms ?? [],
            title: { userPreferred: ON_ANILIST[id].romaji, romaji: ON_ANILIST[id].romaji, english: ON_ANILIST[id].english ?? null, native: null }, tags: [],
        }))
        return new Response(JSON.stringify({ data: { Page: { media } } }), { status: 200 })
    },
    secret: async () => null,
    keepSecret: async () => undefined,
    database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => clock),
    now: () => clock,
    pause: async () => undefined,
    sleep: async (ms: number) => {
        clock += Math.max(0, ms)
    },
    unasked: async () => undefined,
} as unknown as CoreEnvironment

const SHIKIMORI_ANIME = `<?xml version="1.0" encoding="UTF-8"?>
<myanimelist>
  <myinfo><user_export_type>1</user_export_type></myinfo>
  <anime>
    <series_title><![CDATA[Cowboy Bebop]]></series_title>
    <series_type>tv</series_type>
    <series_episodes>26</series_episodes>
    <series_animedb_id>1</series_animedb_id>
    <my_watched_episodes>5</my_watched_episodes>
    <my_times_watched>1</my_times_watched>
    <my_score>9</my_score>
    <my_status>Watching</my_status>
    <shiki_status>Rewatching</shiki_status>
    <my_comments><![CDATA[]]></my_comments>
    <update_on_import>1</update_on_import>
  </anime>
  <anime>
    <series_title><![CDATA[Steins;Gate]]></series_title>
    <series_episodes>24</series_episodes>
    <series_animedb_id>9253</series_animedb_id>
    <my_watched_episodes>0</my_watched_episodes>
    <my_times_watched>0</my_times_watched>
    <my_score>0</my_score>
    <my_status>Plan to Watch</my_status>
    <shiki_status>Planned</shiki_status>
  </anime>
</myanimelist>`

const SHIKIMORI_MANGA = `<?xml version="1.0" encoding="UTF-8"?>
<myanimelist>
  <myinfo><user_export_type>2</user_export_type></myinfo>
  <manga>
    <series_title><![CDATA[Berserk]]></series_title>
    <series_type>manga</series_type>
    <series_volumes>41</series_volumes>
    <series_chapters>380</series_chapters>
    <manga_mangadb_id>2</manga_mangadb_id>
    <my_read_volumes>10</my_read_volumes>
    <my_read_chapters>90</my_read_chapters>
    <my_times_watched>2</my_times_watched>
    <my_score>10</my_score>
    <my_status>Reading</my_status>
    <shiki_status>Watching</shiki_status>
  </manga>
  <manga>
    <series_title><![CDATA[One Piece]]></series_title>
    <series_chapters>0</series_chapters>
    <manga_mangadb_id>13</manga_mangadb_id>
    <my_read_chapters>1000</my_read_chapters>
    <my_times_watched>0</my_times_watched>
    <my_score>8</my_score>
    <my_status>On-Hold</my_status>
  </manga>
</myanimelist>`

const MAL_WITH_DATES = `<myanimelist>
  <myinfo><user_id>1</user_id><user_export_type>1</user_export_type></myinfo>
  <anime>
    <series_animedb_id>5114</series_animedb_id>
    <series_title>Fullmetal Alchemist: Brotherhood</series_title>
    <series_episodes>64</series_episodes>
    <my_watched_episodes>64</my_watched_episodes>
    <my_start_date>2020-01-05</my_start_date>
    <my_finish_date>2020-03-00</my_finish_date>
    <my_score>10</my_score>
    <my_status>Completed</my_status>
    <my_times_watched>0</my_times_watched>
  </anime>
  <anime>
    <series_animedb_id>1</series_animedb_id>
    <series_title>Cowboy Bebop</series_title>
    <my_watched_episodes>3</my_watched_episodes>
    <my_start_date>0000-00-00</my_start_date>
    <my_finish_date>0000-00-00</my_finish_date>
    <my_score>0</my_score>
    <my_status>On Hold</my_status>
  </anime>
</myanimelist>`

const item = (fields: Partial<ImportItem>): ImportItem => ({
    malId: 1, title: "Cowboy Bebop", total: 26, totalVolumes: null, progress: 0, progressVolumes: 0, score: 0, status: null,
    rewatching: false, repeat: 0, startedAt: null, completedAt: null, ...fields,
})

const failureOf = (work: () => unknown) => {
    try {
        work()
        return null
    }
    catch (error) {
        return error as Error
    }
}

describe("reading MAL XML exports", () => {
    it("reads Shikimori's anime export with CDATA titles and its Rewatching", () => {
        const file = readMalExport(SHIKIMORI_ANIME, "ANIME")
        expect(file.kind).toBe("ANIME")
        expect(file.items).toHaveLength(2)
        expect(file.items[0]).toMatchObject({ malId: 1, title: "Cowboy Bebop", total: 26, progress: 5, score: 9, status: "CURRENT", rewatching: true, repeat: 1, startedAt: null })
        expect(file.items[1]).toMatchObject({ malId: 9253, title: "Steins;Gate", status: "PLANNING", rewatching: false, score: 0 })
    })

    it("reads Shikimori's manga export (manga_mangadb_id, my_times_watched)", () => {
        const file = readMalExport(SHIKIMORI_MANGA, "MANGA")
        expect(file.items[0]).toMatchObject({ malId: 2, total: 380, totalVolumes: 41, progress: 90, progressVolumes: 10, repeat: 2, score: 10, status: "CURRENT" })
        expect(file.items[1]).toMatchObject({ malId: 13, total: null, progress: 1000, status: "PAUSED" })
    })

    it("reads MAL's standard manga fields too", () => {
        const xml = "<myanimelist><myinfo><user_export_type>2</user_export_type></myinfo><manga><series_mangadb_id>2</series_mangadb_id><series_title>Berserk</series_title><my_read_chapters>12</my_read_chapters><my_times_read>3</my_times_read><my_status>Plan to Read</my_status></manga></myanimelist>"
        expect(readMalExport(xml, "MANGA").items[0]).toMatchObject({ malId: 2, progress: 12, repeat: 3, status: "PLANNING" })
    })

    it("reads MAL's own manga export (manga_title, manga_chapters, manga_volumes) and its rereading flag", () => {
        const xml = `<?xml version="1.0" encoding="UTF-8" ?>
<myanimelist>
  <myinfo><user_id>1</user_id><user_name>x</user_name><user_export_type>2</user_export_type></myinfo>
  <manga>
    <manga_mangadb_id>2</manga_mangadb_id>
    <manga_title><![CDATA[Berserk]]></manga_title>
    <manga_volumes>41</manga_volumes>
    <manga_chapters>380</manga_chapters>
    <my_id>0</my_id>
    <my_read_volumes>10</my_read_volumes>
    <my_read_chapters>90</my_read_chapters>
    <my_start_date>0000-00-00</my_start_date>
    <my_finish_date>0000-00-00</my_finish_date>
    <my_score>9</my_score>
    <my_status>Reading</my_status>
    <my_times_read>1</my_times_read>
    <my_rereading>1</my_rereading>
    <update_on_import>1</update_on_import>
  </manga>
</myanimelist>`
        expect(readMalExport(xml, "MANGA").items[0]).toMatchObject({ malId: 2, title: "Berserk", total: 380, totalVolumes: 41, progress: 90, progressVolumes: 10,
            score: 9, status: "CURRENT", rewatching: true, repeat: 1 })
        const anime = "<myanimelist><anime><series_animedb_id>1</series_animedb_id><my_status>Watching</my_status><my_rewatching>1</my_rewatching></anime>"
            + "<anime><series_animedb_id>2</series_animedb_id><my_status>Watching</my_status><my_rewatching>0</my_rewatching></anime></myanimelist>"
        expect(readMalExport(anime, "ANIME").items.map(entry => entry.rewatching)).toEqual([true, false])
    })

    it("reads MAL's dates, 0000-00-00 as none and a missing day left out", () => {
        const [fma, bebop] = readMalExport(MAL_WITH_DATES, "ANIME").items
        expect(fma.startedAt).toEqual({ year: 2020, month: 1, day: 5 })
        expect(fma.completedAt).toEqual({ year: 2020, month: 3 })
        expect(bebop).toMatchObject({ startedAt: null, completedAt: null, status: "PAUSED" })
    })

    it("takes Kitsu's \"On Hold\" and other spellings, and the numbered statuses", () => {
        for (const text of ["On Hold", "On-Hold", "on_hold", " ONHOLD "]) expect(statusFromExport(text)).toBe("PAUSED")
        expect(statusFromExport("plan to watch")).toBe("PLANNING")
        expect(statusFromExport("Plan-To-Read")).toBe("PLANNING")
        expect(["1", "2", "3", "4", "6"].map(statusFromExport)).toEqual(["CURRENT", "COMPLETED", "PAUSED", "DROPPED", "PLANNING"])
        expect(statusFromExport("5")).toBeNull()
        const xml = "<myanimelist><anime><series_animedb_id>1</series_animedb_id><my_status>4</my_status></anime></myanimelist>"
        expect(readMalExport(xml, "ANIME").items[0].status).toBe("DROPPED")
    })

    it("decodes entities and keeps CDATA as it is", () => {
        const xml = `<myanimelist><anime><series_animedb_id>1</series_animedb_id><series_title>Tom &amp; Jerry&#39;s &lt;Show&gt; &#x2665; &quot;x&quot;</series_title></anime>
            <anime><series_animedb_id>2</series_animedb_id><series_title><![CDATA[A &amp; <B>]]></series_title></anime></myanimelist>`
        const [first, second] = readMalExport(xml, "ANIME").items
        expect(first.title).toBe("Tom & Jerry's <Show> ♥ \"x\"")
        expect(second.title).toBe("A &amp; <B>")
    })

    it("unpacks a gzipped export with the gunzip handed in, and reads plain bytes", () => {
        const packed = gzipSync(strToU8(SHIKIMORI_ANIME))
        expect(readMalExport(packed, "ANIME", gunzipSync).items).toHaveLength(2)
        expect(failureOf(() => readMalExport(packed, "ANIME"))?.message).toBe(GZIP_UNSUPPORTED)
        expect(failureOf(() => readMalExport(new Uint8Array([0x1f, 0x8b, 1, 2, 3]), "ANIME", gunzipSync))?.message).toBe(GZIP_BROKEN)
        expect(readMalExport(strToU8(SHIKIMORI_MANGA), "MANGA").items).toHaveLength(2)
    })

    it("refuses a damaged file or no export with a clear error", () => {
        const notXml = failureOf(() => readMalExport("hello, world", "ANIME"))
        expect(notXml).toBeInstanceOf(ListImportError)
        expect(notXml?.message).toBe(NOT_AN_EXPORT)
        expect(failureOf(() => readMalExport("<myanimelist><anime><series_animedb_id>1</series_animedb_id>", "ANIME"))?.message).toBe(BROKEN_EXPORT)
        expect(failureOf(() => readMalExport("<myanimelist><anime><series_animedb_id>1</series_animedb_id></myanimelist>", "ANIME"))?.message).toBe(BROKEN_EXPORT)
    })

    it("refuses a manga file in the anime import", () => {
        expect(failureOf(() => readMalExport(SHIKIMORI_MANGA, "ANIME"))?.message).toBe(WRONG_KIND("MANGA"))
        const untyped = SHIKIMORI_MANGA.replace(/<myinfo>.*<\/myinfo>/, "")
        expect(failureOf(() => readMalExport(untyped, "ANIME"))?.message).toBe(WRONG_KIND("MANGA"))
        expect(failureOf(() => readMalExport(SHIKIMORI_ANIME, "MANGA"))?.message).toBe(WRONG_KIND("ANIME"))
    })

    it("counts entries without a MAL number as skipped", () => {
        const xml = "<myanimelist><anime><series_title>x</series_title></anime><anime><series_animedb_id>1</series_animedb_id></anime></myanimelist>"
        expect(readMalExport(xml, "ANIME")).toMatchObject({ skipped: 1, items: [{ malId: 1 }] })
    })
})

describe("the plan's rules", () => {
    const existing = (entry: Json) => stateOf(entry)

    it("a new title takes the file as it is, the score on the core's 0 to 100", () => {
        expect(fieldsFor(item({ status: "COMPLETED", progress: 26, score: 8, startedAt: { year: 2020 } }), null))
            .toEqual({ status: "COMPLETED", progress: 26, score: 80, startedAt: { year: 2020 } })
    })

    it("Rewatching is REPEATING only when the title is not there yet", () => {
        expect(fieldsFor(item({ status: "CURRENT", rewatching: true, progress: 5 }), null).status).toBe("REPEATING")
        expect(fieldsFor(item({ status: "CURRENT", rewatching: true, progress: 5 }), existing({ status: "COMPLETED", progress: 26 })).status).toBeUndefined()
        expect(fieldsFor(item({ status: "CURRENT", rewatching: true }), existing({ status: "PLANNING" })).status).toBe("CURRENT")
    })

    it("the higher progress wins", () => {
        expect(fieldsFor(item({ progress: 10 }), existing({ status: "CURRENT", progress: 4 })).progress).toBe(10)
        expect(fieldsFor(item({ progress: 3 }), existing({ status: "CURRENT", progress: 4 })).progress).toBeUndefined()
    })

    it("a rewatch keeps its round, and the number of rewatches there stays", () => {
        expect(fieldsFor(item({ status: "COMPLETED", progress: 12 }), existing({ status: "REPEATING", progress: 3 }))).toEqual({})
        expect(fieldsFor(item({ repeat: 5 }), existing({ status: "COMPLETED", repeat: 2 })).repeat).toBeUndefined()
        expect(fieldsFor(item({ repeat: 5 }), existing({ status: "COMPLETED", repeat: 0 })).repeat).toBe(5)
    })

    it("the status only moves forward and a completed title never becomes current", () => {
        expect(fieldsFor(item({ status: "CURRENT" }), existing({ status: "PLANNING" })).status).toBe("CURRENT")
        expect(fieldsFor(item({ status: "DROPPED" }), existing({ status: "PLANNING" })).status).toBe("DROPPED")
        expect(fieldsFor(item({ status: "COMPLETED" }), existing({ status: "CURRENT" })).status).toBe("COMPLETED")
        expect(fieldsFor(item({ status: "CURRENT" }), existing({ status: "COMPLETED" })).status).toBeUndefined()
        expect(fieldsFor(item({ status: "PLANNING" }), existing({ status: "PAUSED" })).status).toBeUndefined()
        expect(fieldsFor(item({ status: "DROPPED" }), existing({ status: "PAUSED" })).status).toBeUndefined()
        expect(fieldsFor(item({ status: "CURRENT" }), existing({ status: "REPEATING" })).status).toBeUndefined()
    })

    it("the user's own score stays; the file's fills an empty one", () => {
        expect(fieldsFor(item({ score: 6 }), existing({ status: "CURRENT", score: 85 })).score).toBeUndefined()
        expect(fieldsFor(item({ score: 6 }), existing({ status: "CURRENT", score: 0 })).score).toBe(60)
        expect(fieldsFor(item({ score: 0 }), existing({ status: "CURRENT" })).score).toBeUndefined()
    })

    it("dates are set only where the entry has none", () => {
        const fields = fieldsFor(item({ startedAt: { year: 2021, month: 2, day: 3 }, completedAt: { year: 2021, month: 4, day: 5 } }),
            existing({ status: "COMPLETED", startedAt: { year: 2019, month: 1, day: 1 }, completedAt: {} }))
        expect(fields).toEqual({ completedAt: { year: 2021, month: 4, day: 5 } })
    })

    it("sorts titles into matched, uncertain, not found and unchanged, with old and new values", () => {
        const plan = planImport("ANIME", [
            { item: item({ malId: 1, progress: 10, status: "CURRENT" }), anilistId: 11, media: { title: { romaji: "Cowboy Bebop" } }, uncertain: false },
            { item: item({ malId: 2, progress: 1, status: "CURRENT" }), anilistId: 12, media: null, uncertain: false },
            { item: item({ malId: 3, title: "Gintama", status: "PLANNING" }), anilistId: 13, media: null, uncertain: true },
            { item: item({ malId: 4, title: "Gone" }), anilistId: null, media: null, uncertain: false },
        ], id => (id === 11 ? { status: "CURRENT", progress: 4, score: 70 } : id === 12 ? { status: "CURRENT", progress: 5 } : null))
        expect(plan.matched).toHaveLength(1)
        expect(plan.matched[0]).toMatchObject({ malId: 1, anilistId: 11, anilistTitle: "Cowboy Bebop", changes: [{ field: "progress", from: 4, to: 10 }], fields: { progress: 10 } })
        expect(plan.unchanged.map(entry => entry.malId)).toEqual([2])
        expect(plan.uncertain.map(entry => entry.malId)).toEqual([3])
        expect(plan.notFound).toEqual([{ malId: 4, title: "Gone" }])
    })
})

describe("matching and applying", () => {
    beforeEach(() => {
        forgetDatabases()
        database = null
        anilistDown = false
        asked.length = 0
    })

    it("a title AniList names otherwise is uncertain", async () => {
        expect(titleMatches("Fullmetal Alchemist: Brotherhood", { title: { romaji: "Hagane no Renkinjutsushi: Fullmetal Alchemist", english: "Fullmetal Alchemist: Brotherhood" } })).toBe(true)
        expect(titleMatches("Kowboj Bibop", { title: { romaji: "Cowboy Bebop" }, synonyms: ["Kowboj Bibop"] })).toBe(true)
        expect(titleMatches("Pokémon", { title: { romaji: "Pokemon" } })).toBe(true)
        const matches = await matchImport(environment, "ANIME", [item({ malId: 777, title: "Naruto" }), item({ malId: 1 }), item({ malId: 404, title: "Unknown" })])
        expect(matches.map(match => [match.anilistId, match.uncertain])).toEqual([[100_777, true], [100_001, false], [null, false]])
        // known now: not asked again
        await matchImport(environment, "ANIME", [item({ malId: 1 })])
        expect(asked).toHaveLength(1)
    })

    it("a list with more titles than AniList answers in a minute is looked up to the end", async () => {
        const start = clock
        let times: number[] = []
        let most = 0
        const limited = {
            ...environment,
            fetch: async (url: string, init: { body?: string }) => {
                times = [...times.filter(time => clock - time < 60_000), clock]
                most = Math.max(most, times.length)
                const answer = await environment.fetch(url, init as never) as unknown as Response
                return new Response(await answer.text(), { status: answer.status, headers: { "x-ratelimit-limit": "30" } })
            },
        } as unknown as CoreEnvironment
        const matches = await matchImport(limited, "ANIME", Array.from({ length: 3_200 }, (_, n) => item({ malId: 200_000 + n })))
        expect(matches).toHaveLength(3_200)
        expect(asked).toHaveLength(64)
        expect(most).toBeLessThanOrEqual(30)
        expect(clock - start).toBeLessThan(180_000)
    })

    it("AniList out of reach stops the import with a clear error", async () => {
        anilistDown = true
        await expect(matchImport(environment, "ANIME", [item({ malId: 1 })])).rejects.toBeInstanceOf(ListImportError)
    })

    it("plans and applies a manga file to the local account, then finds it unchanged", async () => {
        const file = readMalExport(SHIKIMORI_MANGA, "MANGA")
        const plan = await buildImportPlan(environment, "MANGA", file.items)
        expect(plan.matched.map(entry => entry.anilistId)).toEqual([100_002, 100_013])
        const seen: number[] = []
        const result = await applyImport(environment, plan, { onProgress: progress => seen.push(progress.done) })
        expect(result).toEqual({ applied: 2, waiting: 0, failed: [], aborted: false })
        expect(seen).toEqual([1, 2])
        const db = await environment.database()
        expect(await storedEntry(db, "MANGA", 100_002)).toMatchObject({ status: "CURRENT", progress: 90, score: 100, repeat: 2 })
        expect(await storedEntry(db, "MANGA", 100_013)).toMatchObject({ status: "PAUSED", progress: 1000, score: 80 })
        const again = await buildImportPlan(environment, "MANGA", file.items)
        expect(again.matched).toHaveLength(0)
        expect(again.unchanged).toHaveLength(2)
    })

    it("an anime file against entries there keeps the user's score and moves only forward", async () => {
        await applyImport(environment, await buildImportPlan(environment, "ANIME", readMalExport(SHIKIMORI_ANIME, "ANIME").items))
        const db = await environment.database()
        expect(await storedEntry(db, "ANIME", 100_001)).toMatchObject({ status: "REPEATING", progress: 5, score: 90, repeat: 1 })
        const plan = await buildImportPlan(environment, "ANIME", readMalExport(MAL_WITH_DATES, "ANIME").items)
        expect(plan.unchanged.map(entry => entry.malId)).toEqual([1])
        expect(plan.matched[0]).toMatchObject({ malId: 5114, before: null, fields: { status: "COMPLETED", progress: 64, score: 100, startedAt: { year: 2020, month: 1, day: 5 }, completedAt: { year: 2020, month: 3 } } })
    })

    it("an import fills in no dates the file does not have", async () => {
        const items = [item({ malId: 1, status: "COMPLETED", progress: 26 }), item({ malId: 9253, title: "Steins;Gate", status: "CURRENT", progress: 3 })]
        await applyImport(environment, await buildImportPlan(environment, "ANIME", items))
        const db = await environment.database()
        const done = await storedEntry(db, "ANIME", 100_001)
        const watching = await storedEntry(db, "ANIME", 109_253)
        expect(done).toMatchObject({ status: "COMPLETED" })
        expect(watching).toMatchObject({ status: "CURRENT" })
        for (const entry of [done, watching]) {
            expect((entry?.startedAt as { year?: number | null } | undefined)?.year ?? null).toBeNull()
            expect((entry?.completedAt as { year?: number | null } | undefined)?.year ?? null).toBeNull()
        }
    })

    it("stops when aborted and leaves uncertain titles out unless accepted", async () => {
        const items = [item({ malId: 777, title: "Naruto", status: "PLANNING" }), item({ malId: 1, status: "PLANNING" }), item({ malId: 9253, title: "Steins;Gate", status: "PLANNING" })]
        const plan = await buildImportPlan(environment, "ANIME", items)
        expect(plan.uncertain.map(entry => entry.malId)).toEqual([777])
        const controller = new AbortController()
        const result = await applyImport(environment, plan, { signal: controller.signal, onProgress: () => controller.abort() })
        expect(result).toMatchObject({ applied: 1, aborted: true })
        const rest = await applyImport(environment, await buildImportPlan(environment, "ANIME", items), { acceptUncertain: [777] })
        expect(rest).toMatchObject({ applied: 2, aborted: false })
        expect(await storedEntry(await environment.database(), "ANIME", 100_777)).toMatchObject({ status: "PLANNING" })
    })
})
