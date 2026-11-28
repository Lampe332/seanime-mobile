// geschrieben nach: Aniyomi-Plan 10.5 Lauf 0.5 und Abschnitt 355 (Selbsttest: Laden, Quellen, Suche, Proben, Pinning, Zeitlimit, Absturz)
// Test and scratch app only (core link host=selftest). Needs the test server (modules/core-aniyomi/test-server, port 8790)
// reached from the emulator as 10.0.2.2. Every result goes to the log as one "AniyomiSelftest: ..." line.
import * as Crypto from "expo-crypto"
import { File, Paths } from "expo-file-system"

import type { HostClient } from "./client"
import { addressOf, KEY_HEADER, pageKeyOf, type ImageServer } from "./core/manga-provider"
import type { HostResult } from "./types"

const BASE = "http://10.0.2.2:8790"
const SEARCH_MS = 30_000
const TIMEOUT_PROBE_MS = 5_000
const HOLD_MS = 60_000
const MANGA_PKG = "com.seanime.testext.manga"

function log(text: string) {
    console.log(`AniyomiSelftest: ${text}`)
}

function describe(result: HostResult): string {
    return result.ok ? "ok" : `${result.kind} (${result.message.slice(0, 120)})`
}

function pathOf(file: File): string {
    return decodeURIComponent(file.uri.replace(/^file:\/\//, ""))
}

async function download(name: string): Promise<File> {
    const target = new File(Paths.cache, name)
    if (target.exists) target.delete()
    return File.downloadFileAsync(`${BASE}/ext/${name}`, target)
}

let calls = 0
function callId(step: string): string {
    calls += 1
    return `selftest-${step}-${calls}`
}

function parsed<T>(result: HostResult): T {
    if (!result.ok) throw new Error(`call failed: ${describe(result)}`)
    return JSON.parse(result.json) as T
}

type Repo = { pkg: string; fingerprint: string }
type WireSource = { id: string; name: string }
type WirePage = { animes: unknown[] }
type WireProbes = { prefs: string; okhttp: string; quickjs: string }
type WireEpisode = { url: string; name: string; number: number }
type WireVideo = { url: string; title: string; headers: Record<string, string>; subtitles: { url: string; lang: string }[] }
type WireManga = { id: string; title: string }
type WireChapter = { id: string; title: string }
type WirePageItem = { index: number; url: string; imageUrl?: string }

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
    const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(bytes))
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("")
}

/** Phase 1: episodes and videos of the first hit; the protected video must load with the host's headers (cookie included) */
async function animeStep(client: HostClient, sourceId: string, anime: unknown): Promise<void> {
    const failures: string[] = []
    const episodes = parsed<WireEpisode[]>(await client.call(callId("episodes"), sourceId, "episodes", JSON.stringify({ anime }), SEARCH_MS))
    if (episodes.length !== 3) failures.push(`episodes=${episodes.length}`)
    const episode = episodes.find(item => item.number === 1) ?? episodes[0]
    const videos = episode ? parsed<WireVideo[]>(await client.call(callId("videos"), sourceId, "videos", JSON.stringify({ episode }), SEARCH_MS)) : []
    if (videos.length !== 2) failures.push(`videos=${videos.length}`)
    let protectedState = "missing"
    const guarded = videos.find(video => video.url.includes("/video/protected.mp4"))
    if (guarded) {
        const range = { Range: "bytes=0-1023" }
        const bare = await fetch(guarded.url, { headers: range })
        const withHost = await fetch(guarded.url, { headers: { ...guarded.headers, ...range } })
        const body = withHost.ok ? (await withHost.arrayBuffer()).byteLength : 0
        protectedState = bare.status === 403 && (withHost.status === 206 || withHost.status === 200) && body > 0 ? "ok" : `bare=${bare.status},host=${withHost.status},bytes=${body}`
    }
    if (protectedState !== "ok") failures.push(`protected=${protectedState}`)
    const tracks = videos.flatMap(video => video.subtitles)
    let subtitleState = "ok"
    for (const track of tracks) {
        const vtt = await fetch(track.url)
        if (!vtt.ok || !(await vtt.text()).startsWith("WEBVTT")) subtitleState = `status=${vtt.status}`
    }
    if (tracks.length !== 1 || subtitleState !== "ok") failures.push(`subtitles=${tracks.length}/${subtitleState}`)
    const line = `anime episodes=${episodes.length} videos=${videos.length} protected=${protectedState} subtitles=${tracks.length}`
    log(failures.length === 0 ? `PASS ${line}` : `FAIL ${line} failures=${failures.join(",")}`)
}

/** M.2/M.3: search, chapters, pages of both test sources; every image through the image server with the key, same SHA-256 as the server's */
async function mangaStep(client: HostClient, installed: string, fingerprint: string): Promise<void> {
    const failures: string[] = []
    const load = await client.load(installed, `${MANGA_PKG}#manga`, fingerprint)
    if (!load.ok) throw new Error(`manga load: ${describe(load)}`)
    const sources = parsed<WireSource[]>(await client.call(callId("msources"), "", "sources", JSON.stringify({ pkg: MANGA_PKG }), SEARCH_MS))
    if (sources.length !== 2) failures.push(`sources=${sources.length}`)
    const key = Array.from(Crypto.getRandomBytes(32), byte => byte.toString(16).padStart(2, "0")).join("")
    const server = parsed<ImageServer>(await client.call(callId("imgsrv"), "", "imageServer", JSON.stringify({ key }), SEARCH_MS))
    log(`imageServer port=${server.port}`)
    const expected = (await (await fetch(`${BASE}/manga/img/sha`)).json()) as Record<string, string>
    let search = 0
    let chapters = 0
    let pages = 0
    let images = 0
    let coded = "missing"
    let keyState = "untested"
    for (const source of sources) {
        const hits = parsed<WireManga[]>(await client.call(callId("msearch"), source.id, "mangaSearch", JSON.stringify({ query: "", page: 1 }), SEARCH_MS))
        search += hits.length
        if (!hits[0]) {
            failures.push(`search0@${source.name}`)
            continue
        }
        const list = parsed<WireChapter[]>(await client.call(callId("mchapters"), source.id, "mangaChapters", JSON.stringify({ mangaId: hits[0].id }), SEARCH_MS))
        chapters += list.length
        // the middle chapter: on the coded source its pages only have an HTML page (imageUrlParse in the host)
        const chapter = list[1] ?? list[0]
        if (!chapter) {
            failures.push(`chapters0@${source.name}`)
            continue
        }
        const items = parsed<WirePageItem[]>(await client.call(callId("mpages"), source.id, "mangaPages", JSON.stringify({ chapterId: chapter.id }), SEARCH_MS))
        pages += items.length
        let matched = 0
        for (const item of items) {
            const address = addressOf(server, pageKeyOf(source.id, chapter.id, item))
            const answer = await fetch(address, { headers: { [KEY_HEADER]: server.key } })
            if (!answer.ok) {
                failures.push(`img${item.index}@${source.name}=${answer.status}`)
                continue
            }
            if ((await sha256Hex(await answer.arrayBuffer())) === expected[String(item.index)]) matched += 1
            else failures.push(`sha${item.index}@${source.name}`)
            if (keyState === "untested") {
                const none = await fetch(address)
                const wrong = await fetch(address, { headers: { [KEY_HEADER]: "0".repeat(64) } })
                keyState = none.status === 403 && wrong.status === 403 ? "ok" : `none=${none.status},wrong=${wrong.status}`
            }
        }
        images += matched
        if (/coded/i.test(source.name)) coded = matched === items.length && items.length > 0 ? "ok" : `matched=${matched}/${items.length}`
    }
    if (coded !== "ok") failures.push(`coded=${coded}`)
    if (keyState !== "ok") failures.push(`key=${keyState}`)
    if (images === 0 || images !== pages) failures.push(`images=${images}/${pages}`)
    const line = `manga sources=${sources.length} search=${search} chapters=${chapters} pages=${pages} images=${images} coded=${coded} key=${keyState}`
    log(failures.length === 0 ? `PASS ${line}` : `FAIL ${line} failures=${failures.join(",")}`)
}

export async function runAniyomiSelftest(client: HostClient | null): Promise<void> {
    if (!client) {
        log("FAIL host module missing")
        return
    }
    const files: File[] = []
    try {
        const repo = (await (await fetch(`${BASE}/ext/repo.json`)).json()) as Repo
        const apk = await download("test-extension.apk")
        const tampered = await download("test-extension-tampered.apk")
        const mangaApk = await download("test-extension-manga.apk")
        files.push(apk, tampered, mangaApk)

        const failures: string[] = []
        const inspect = await client.inspect(pathOf(apk))
        if (!inspect.ok || parsed<Repo>(inspect).fingerprint !== repo.fingerprint) failures.push(`inspect=${describe(inspect)}`)

        const wrongPin = await client.install(pathOf(apk), repo.pkg, "0".repeat(64))
        log(`pin wrong fingerprint -> ${describe(wrongPin)}`)
        if (wrongPin.ok || wrongPin.kind !== "untrusted") failures.push("wrong-pin")
        const tamperedInstall = await client.install(pathOf(tampered), repo.pkg, repo.fingerprint)
        log(`pin tampered apk -> ${describe(tamperedInstall)}`)
        if (tamperedInstall.ok) failures.push("tampered")
        const install = await client.install(pathOf(apk), repo.pkg, repo.fingerprint)
        log(`pin correct fingerprint -> ${describe(install)}`)
        const installed = parsed<{ path: string }>(install).path

        const hostWrongPin = await client.load(installed, repo.pkg, "0".repeat(64))
        log(`load wrong fingerprint (host) -> ${describe(hostWrongPin)}`)
        if (hostWrongPin.ok || hostWrongPin.kind !== "untrusted") failures.push("host-pin")

        const started = Date.now()
        const load = await client.load(installed, repo.pkg, repo.fingerprint)
        if (!load.ok) throw new Error(`load: ${describe(load)}`)
        const sources = parsed<WireSource[]>(await client.call(callId("sources"), "", "sources", JSON.stringify({ pkg: repo.pkg }), SEARCH_MS))
        const sourceId = sources[0]?.id ?? ""
        const page = parsed<WirePage>(await client.call(callId("search"), sourceId, "search", JSON.stringify({ query: "test", page: 1 }), SEARCH_MS))
        const coldFirstSearchMs = Date.now() - started

        const probes = parsed<WireProbes>(await client.call(callId("probe"), sourceId, "probe", JSON.stringify({ base: BASE }), SEARCH_MS))
        if (sources.length !== 1) failures.push(`sources=${sources.length}`)
        if (page.animes.length === 0) failures.push("search=0")
        for (const [name, value] of Object.entries(probes)) if (value !== "ok") failures.push(`${name}=${value}`)

        const line = `sources=${sources.length} search=${page.animes.length} prefs=${probes.prefs} okhttp=${probes.okhttp} quickjs=${probes.quickjs} coldFirstSearchMs=${coldFirstSearchMs}`
        log(failures.length === 0 ? `PASS ${line}` : `FAIL ${line} failures=${failures.join(",")}`)

        // Time limit: the server never answers "hang"; the main process ends the call and kills the host process
        const timeout = await client.call(callId("timeout"), sourceId, "search", JSON.stringify({ query: "hang", page: 1 }), TIMEOUT_PROBE_MS)
        log(`timeout -> ${describe(timeout)}`)

        // Crash test: a call that waits; killing :aniyomi now must end it with "crashed"
        await client.load(installed, repo.pkg, repo.fingerprint)
        const hold = client.call(callId("hold"), sourceId, "search", JSON.stringify({ query: "hang", page: 1 }), HOLD_MS)
        log("HOLD")
        log(`hold -> ${describe(await hold)}`)

        // Phase 1 and M.2/M.3 after the crash test: the host comes back on load
        const reload = await client.load(installed, `${repo.pkg}#anime`, repo.fingerprint)
        if (!reload.ok) throw new Error(`reload: ${describe(reload)}`)
        const hits = parsed<WirePage>(await client.call(callId("search"), sourceId, "search", JSON.stringify({ query: "test", page: 1 }), SEARCH_MS))
        await animeStep(client, sourceId, hits.animes[0])
        const mangaInstall = await client.install(pathOf(mangaApk), MANGA_PKG, repo.fingerprint)
        await mangaStep(client, parsed<{ path: string }>(mangaInstall).path, repo.fingerprint)
    } catch (error) {
        log(`FAIL ${error instanceof Error ? error.message : String(error)}`)
    } finally {
        for (const file of files) if (file.exists) file.delete()
    }
}
