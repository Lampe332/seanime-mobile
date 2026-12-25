import { beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { openCoreDatabase } from "@/core/database/database"
import { anilistMedia } from "@/core/database/schema"
import { onCoreEvent } from "@/core/events"
import { coreAnswerFor } from "@/core/index"
import { chooseDebridFile, debridTiming, forgetDebridStream } from "@/core/debrid/debrid"
import { episodeFilesOf, episodeOfName, fileChoiceOf } from "@/core/torrent/files"
import { numberingOf } from "@/core/torrent/torrent"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"

const two = (n: number) => String(n).padStart(2, "0")
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
const device = (paths: string[]) => paths.map((path, index) => ({ index, path, size: 900_000_000 + index, pieceStart: 0, pieceEnd: 0 }))
const KEY = "synthetic-key"

/** Show Season 2: 24 episodes, counted on from 24 */
const NUMBERED_ON = range(1, 48).map(n => `[Group] Show (01-48)/[Group] Show - ${two(n)}.mkv`)
const TWO_SEASONS = [1, 2].flatMap(s => range(1, 24).map(n => `Show S01+S02/Season ${s}/Show S${two(s)}E${two(n)}.mkv`))
const media = { id: 202, idMal: 1, type: "ANIME", format: "TV", status: "FINISHED", episodes: 24, title: { romaji: "Show 2nd Season", english: "Show Season 2", userPreferred: "Show 2nd Season" }, synonyms: [], startDate: { year: 2022, month: 1, day: 1 }, coverImage: {}, isAdult: false }
const mapping = { titles: { en: "Show Season 2" }, episodeCount: 24, specialCount: 0, images: [], mappings: { anilist_id: 202 },
    episodes: Object.fromEntries(range(1, 24).map(n => [String(n), { episode: String(n), episodeNumber: n, seasonNumber: 2, absoluteEpisodeNumber: 24 + n, title: { en: `T${n}` }, airdate: "2022-01-01", runtime: 24 }])) }

function world(paths: string[]) {
    let database: any = null
    const secrets = new Map<string, string>()
    const asked: string[] = []
    const environment: any = {
        fetch: async (url: string, init: any) => {
            asked.push(url)
            const at = new URL(url)
            const say = (body: unknown, status = 200) => ({ status, ok: status < 400, headers: { get: () => "application/json" }, text: async () => JSON.stringify(body), json: async () => body })
            if (at.host.includes("ani.zip")) return say(mapping)
            if (at.host.includes("anilist")) return say({ data: { Media: media, Page: { media: [media] } } })
            if (at.pathname === "/api/cloud" && init.method === "POST") return say({ requestId: "OC1", fileName: "Show", status: "created", url: "https://oc.example/cloud/OC1", originalLink: "" })
            if (at.pathname === "/api/cloud/history") return say([{ requestId: "OC1", fileName: "Show", status: "downloaded", createdOn: "2026-11-14T10:00:00.000Z" }])
            if (at.pathname === "/api/cloud/explore/OC1") return say({ files: paths.map((path, i) => ({ id: `f${i}`, name: path.split("/").at(-1), size: 900_000_000 + i, path, url: `https://oc.example/dl/${encodeURIComponent(path.split("/").at(-1)!)}` })) })
            return say({}, 404)
        },
        secret: async (name: string) => secrets.get(name) ?? null,
        keepSecret: async (name: string, value: string | null) => { if (value === null) secrets.delete(name); else secrets.set(name, value) },
        server: async () => true,
        database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => 1_700_000_000_000),
        now: () => 1_700_000_000_000,
        pause: async () => undefined,
    }
    return { environment, asked }
}
async function debridPlays(paths: string[], torrentName: string, episodeNumber: number) {
    const { environment } = world(paths)
    await (await environment.database()).insert(anilistMedia).values({ anilistId: 202, kind: "ANIME", content: media, changedAt: 1_700_000_000_000 })
    const ask = (method: string, endpoint: string, body: unknown) => coreAnswerFor(method, endpoint)!({ query: undefined, body } as never, environment)
    await ask("PATCH", "/api/v1/debrid/settings", { settings: { enabled: true, provider: "offcloud", apiKey: KEY, includeDebridStreamInLibrary: false, streamAutoSelect: false, streamPreferredResolution: "1080p" } })
    const events: any[] = []
    const stop = onCoreEvent(event => void events.push(event))
    const failed = await ask("POST", "/api/v1/debrid/stream/start", { mediaId: 202, episodeNumber, aniDBEpisode: String(episodeNumber), autoSelect: false, torrent: { name: torrentName, infoHash: "ab".repeat(20) }, fileId: "", playbackType: "nativeplayer", clientId: "" }).then(() => null, (e: any) => `${e.status} ${e.message}`)
    await new Promise(r => setTimeout(r, 30))
    stop()
    const watch = events.find(e => e.type === "native-player" && e.payload.type === "watch")
    return { failed, url: decodeURIComponent(String(watch?.payload.payload.streamUrl ?? watch?.payload.payload.playbackInfo?.streamUrl ?? "")), numbering: await numberingOf(environment, 202) }
}

beforeEach(() => { forgetDatabases(); forgetDebridStream(); debridTiming.wait = async () => undefined; debridTiming.stepMs = 1000; debridTiming.filesPatienceMs = 5000; debridTiming.readyPatienceMs = 10_000 })

// 4.6.1: a torrent of several seasons or with extras plays the episode that was asked for, over torrent and debrid alike
describe("the right episode: season 2, episode 3", () => {
    it("torrent, numbered on 01-48", () => {
        expect(fileChoiceOf(device(NUMBERED_ON), { episodeNumber: 3, episodeCount: 24, absoluteOffset: 24 })?.file.path).toContain("- 27.mkv")
    })
    it("debrid, whole start, numbered on 01-48", async () => {
        const played = await debridPlays(NUMBERED_ON, "[Group] Show (01-48)", 3)
        expect(played.numbering).toMatchObject({ episodeCount: 24, absoluteOffset: 24 })
        expect(played.url).toContain("- 27.mkv")
    })
    it("torrent, S01 and S02 in one torrent", () => {
        const chosen = fileChoiceOf(device(TWO_SEASONS), { episodeNumber: 3, episodeCount: 24, absoluteOffset: 24, entrySeason: 2 })
        expect(chosen?.file.path).toContain("S02E03")
    })
    it("debrid, whole start, S01 and S02 in one torrent", async () => {
        const played = await debridPlays(TWO_SEASONS, "Show S01+S02", 3)
        expect(played.url).toContain("S02E03")
    })
    it("debrid, torrent of season 2 only", async () => {
        const played = await debridPlays(TWO_SEASONS.slice(24), "Show S02", 3)
        expect(played.url).toContain("S02E03")
    })
})

describe("the right episode: names", () => {
    const cases: [string, string[], number, string][] = [
        ["root folder with Specials", range(1, 12).map(n => `[Group] Show (Season 1 + Specials)/[Group] Show - S01E${two(n)}.mkv`), 3, "S01E03"],
        ["root folder with OVA", range(1, 12).map(n => `[G] Show (01-12 + OVA) [BD]/[G] Show - ${two(n)}.mkv`), 3, "- 03"],
        ["episode title with Special", range(1, 12).map(n => `Show S01/Show.S01E${two(n)}-${n === 10 ? "Special Training" : "Title"}.mkv`), 10, "S01E10"],
        ["episode title with Preview", range(1, 12).map(n => `Show S01/Show S01E${two(n)} ${n === 4 ? "Preview of Spring" : "Title"}.mkv`), 4, "S01E04"],
        ["signs in the folder", range(1, 12).map(n => `Re：Show? "Ä" #1 100% [x265] 日本/Re Show - ${two(n)} [1080p][ABCD12EF].mkv`), 7, "- 07"],
        ["extras in their own folder", [...range(1, 12).map(n => `Show/Show - ${two(n)}.mkv`), "Show/Specials/Show - 03.mkv", "Show/NC/Show - NCOP1.mkv"], 3, "Show/Show - 03"],
        ["v2 and version", [...range(1, 12).map(n => `Show/Show - ${two(n)}${n === 5 ? "v2" : ""}.mkv`)], 5, "- 05v2"],
        ["title with a number", range(1, 12).map(n => `86 S01/86 - ${two(n)} [1080p].mkv`), 8, "- 08"],
        ["special of season 0 is larger", [...range(1, 12).map(n => `Show/Show S01E${two(n)}.mkv`), "Show/Show S00E03.mkv"], 3, "S01E03"],
        ["nothing but specials", range(1, 5).map(n => `Show Zero/Show S00E${two(n)}.mkv`), 3, "S00E03"],
        ["opening with a number", [...range(1, 12).map(n => `Show/Show S01E${two(n)}.mkv`), "Show/Show S01E03 NCOP.mkv", "Show/Show S01E03.5 Recap.mkv", "Show/Show S01E03 OVA.mkv"], 3, "S01E03.mkv"],
        ["episode 0", ["Show/Show - 00.mkv", ...range(1, 12).map(n => `Show/Show - ${two(n)}.mkv`)], 0, "- 00"],
    ]
    it.each(cases)("%s", (name, paths, episode, wanted) => {
        const files = device(paths)
        const chosen = fileChoiceOf(files, { episodeNumber: episode, episodeCount: 12, absoluteOffset: 0 })
        const debrid = chooseDebridFile(paths.map((path, index) => ({ id: `f${index}`, index, path, size: 900_000_000 + index })) as never, { episodeNumber: episode })
        const missing = episodeFilesOf(files.map(file => ({ ...file, ...episodeOfName(file.path) })), [episode], { episodeCount: 12, absoluteOffset: 0 })
        expect(chosen?.file.path ?? "NONE").toContain(wanted)
        expect(debrid?.path ?? "NONE").toContain(wanted)
        if (episode > 0) expect(missing.map(one => one.path)).toEqual([chosen?.file.path])
    })
})
