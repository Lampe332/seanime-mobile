// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/responses/manifest.md: Felder und Ressourcen-Formen); alle Werte erfunden, kein Netz

import { describe, expect, it } from "vitest"
import type { HttpFetch } from "../anilist/client"
import { CoreError } from "../errors"
import { ADDON_NOT_JSON, ADDON_TIMEOUT } from "./client"
import { ADDON_NEEDS_SETUP, INVALID_ADDON_URL, NO_STREAM_RESOURCE, PLAIN_HTTP_ADDON_URL, fetchManifest, hostOf, manifestOf, normalizeAddonUrl, streamResourceOf } from "./manifest"

const BASE = "https://addon.test/secret-config"

function answering(status: number, body: string, seen: string[] = []): HttpFetch {
    return async url => {
        seen.push(url)
        return { status, headers: { get: () => "application/json" }, text: async () => body }
    }
}

/** A double that never answers and gives up only when the signal aborts */
const hanging: HttpFetch = (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(new Error("aborted")))
})

async function failureOf(promise: Promise<unknown>): Promise<CoreError> {
    try {
        await promise
    }
    catch (error) {
        if (error instanceof CoreError) return error
        throw error
    }
    throw new Error("did not fail")
}

const manifest = (extra: Record<string, unknown>) => JSON.stringify({ id: "test.addon", name: "Test Addon", version: "1.0.0", types: ["series", "movie"], catalogs: [], ...extra })
const parsed = (extra: Record<string, unknown>) => JSON.parse(manifest(extra)) as Record<string, unknown>

describe("normalizeAddonUrl", () => {
    it("turns stremio:// into https:// and cuts /manifest.json", () => {
        expect(normalizeAddonUrl("  stremio://addon.test/secret-config/manifest.json \n")).toBe(BASE)
        expect(normalizeAddonUrl("https://addon.test/secret-config/manifest.json")).toBe(BASE)
        expect(normalizeAddonUrl("https://addon.test/secret-config/")).toBe(BASE)
    })

    it("takes http only in the home network", () => {
        expect(normalizeAddonUrl("http://10.0.2.2:7071/abc/manifest.json")).toBe("http://10.0.2.2:7071/abc")
        expect(normalizeAddonUrl("http://192.168.1.20/abc")).toBe("http://192.168.1.20/abc")
        expect(normalizeAddonUrl("http://172.20.0.5/abc")).toBe("http://172.20.0.5/abc")
        expect(normalizeAddonUrl("http://localhost:7000/abc")).toBe("http://localhost:7000/abc")
        for (const url of ["http://addon.test/abc", "http://172.32.0.1/abc", "http://8.8.8.8/abc", "http://10.0.0.1@addon.test/abc"]) {
            expect(() => normalizeAddonUrl(url)).toThrow(PLAIN_HTTP_ADDON_URL)
        }
    })

    it("takes the address of the addon's settings page", () => {
        expect(normalizeAddonUrl("https://addon.test/abc/configure")).toBe("https://addon.test/abc")
        expect(normalizeAddonUrl("https://addon.test/configure/")).toBe("https://addon.test")
        expect(normalizeAddonUrl("https://configure")).toBe("https://configure")
    })

    it("takes http from loopback, link-local, private IPv6 and .local hosts too", () => {
        for (const url of ["http://127.0.0.1:7000/abc", "http://127.1.2.3/abc", "http://169.254.10.20/abc", "http://[::1]:7000/abc",
            "http://[0:0:0:0:0:0:0:1]/abc", "http://[fd12:3456::7]:7000/abc", "http://[fc00::1]/abc", "http://nas.local:7000/abc", "http://aio.home.local/abc"]) {
            expect(normalizeAddonUrl(url)).toBe(url)
        }
        expect(normalizeAddonUrl("https://8.8.8.8/abc")).toBe("https://8.8.8.8/abc")
        for (const url of ["http://128.0.0.1/abc", "http://169.255.0.1/abc", "http://[2001:db8::1]/abc", "http://[::2]/abc",
            "http://local/abc", "http://addon.local.test/abc", "http://192.169.0.1/abc", "http://127.0.0.256/abc"]) {
            expect(() => normalizeAddonUrl(url)).toThrow(PLAIN_HTTP_ADDON_URL)
        }
    })

    it("refuses what is no addon link", () => {
        for (const url of ["", "addon.test/manifest.json", "ftp://addon.test/x", "https://", "https://addon.test/" + "a".repeat(4100), "https://addon .test/x"]) {
            const error = (() => {
                try {
                    normalizeAddonUrl(url)
                }
                catch (thrown) {
                    return thrown
                }
            })()
            expect(error).toBeInstanceOf(CoreError)
            expect((error as CoreError).status).toBe(400)
            expect((error as CoreError).message).toBe(INVALID_ADDON_URL)
        }
    })

    it("shows only the host", () => {
        expect(hostOf("https://user:pw@addon.test:8443/secret/x")).toBe("addon.test")
    })
})

describe("streamResourceOf", () => {
    it("reads a text resource with the manifest's types and prefixes", () => {
        const raw = manifestOf(parsed({ resources: ["catalog", "stream"], idPrefixes: ["tt", "kitsu"] }))
        expect(streamResourceOf(raw)).toEqual({ types: ["series", "movie"], idPrefixes: ["tt", "kitsu"] })
    })

    it("reads an object resource with its own types and prefixes", () => {
        const raw = manifestOf(parsed({ resources: ["meta", { name: "stream", types: ["anime"], idPrefixes: ["anilist:"] }] }))
        expect(streamResourceOf(raw)).toEqual({ types: ["anime"], idPrefixes: ["anilist:"] })
    })

    it("takes any id without prefixes", () => {
        const raw = manifestOf(parsed({ resources: [{ name: "stream" }] }))
        expect(streamResourceOf(raw)).toEqual({ types: ["series", "movie"], idPrefixes: null })
    })

    it("is null without a stream resource", () => {
        expect(streamResourceOf(manifestOf(parsed({ resources: ["catalog", { name: "meta", types: ["series"] }] })))).toBeNull()
    })
})

describe("fetchManifest", () => {
    it("refuses an addon that has to be set up first", async () => {
        const raw = manifest({ resources: ["stream"], behaviorHints: { configurable: true, configurationRequired: true } })
        const error = await failureOf(fetchManifest(answering(200, raw), BASE, 1000))
        expect(error.message).toBe(ADDON_NEEDS_SETUP)
    })

    it("asks <base>/manifest.json", async () => {
        const seen: string[] = []
        const result = await fetchManifest(answering(200, manifest({ resources: ["stream"] }), seen), BASE, 1000)
        expect(seen).toEqual([`${BASE}/manifest.json`])
        expect(result.name).toBe("Test Addon")
    })

    it("refuses an addon without streams with 400", async () => {
        const error = await failureOf(fetchManifest(answering(200, manifest({ resources: ["catalog"] })), BASE, 1000))
        expect(error.status).toBe(400)
        expect(error.message).toBe(NO_STREAM_RESOURCE)
    })

    it("gives up after the timeout", async () => {
        const error = await failureOf(fetchManifest(hanging, BASE, 20))
        expect(error.message).toBe(ADDON_TIMEOUT)
        expect(error.message).not.toContain("addon.test")
    })

    it("refuses broken JSON without the address in the text", async () => {
        const error = await failureOf(fetchManifest(answering(200, "{ not json"), BASE, 1000))
        expect(error.message).toBe(ADDON_NOT_JSON)
        expect(error.message).not.toContain("addon.test")
        expect(error.message).not.toContain("secret-config")
    })
})
