// geschrieben nach: Aniyomi-Plan 10.5 Lauf 0.5 und Abschnitt 355 (Selbsttest: Laden, Quellen, Suche, Proben, Pinning, Zeitlimit, Absturz)
// Test and scratch app only (core link host=selftest). Needs the test server (modules/core-aniyomi/test-server, port 8790)
// reached from the emulator as 10.0.2.2. Every result goes to the log as one "AniyomiSelftest: ..." line.
import { File, Paths } from "expo-file-system"

import type { HostClient } from "./client"
import type { HostResult } from "./types"

const BASE = "http://10.0.2.2:8790"
const SEARCH_MS = 30_000
const TIMEOUT_PROBE_MS = 5_000
const HOLD_MS = 60_000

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
        files.push(apk, tampered)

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
    } catch (error) {
        log(`FAIL ${error instanceof Error ? error.message : String(error)}`)
    } finally {
        for (const file of files) if (file.exists) file.delete()
    }
}
