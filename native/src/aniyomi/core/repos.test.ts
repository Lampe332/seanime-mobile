import { gzipSync } from "fflate"
import { describe, expect, it } from "vitest"

import { CoreError } from "@/core/errors"

import data from "./repos.invented.json"
import keiyoushi from "./repos.keiyoushi.json"
import {
    type AniyomiRepo,
    SUPPORTED_LIB_VERSIONS,
    bytesToBase64,
    isLocalHost,
    normalizeRepoUrl,
    pinCheck,
    readListings,
    readRepoMeta,
    repoAddresses,
    repoCandidates,
    sniff,
} from "./repos"

const bytes = (value: unknown) => new TextEncoder().encode(typeof value === "string" ? value : JSON.stringify(value))
const noDecoder = async (): Promise<string> => {
    throw new Error("decodeStore must not be called for JSON")
}
const FP = "aabbccddeeff00112233445566778899aabbccddeeff00112233445566778899"
const STORE_FP = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"
const LEGACY_URL = "https://repo.test/repo/index.min.json"
const STORE_URL = "https://repo.test/store/index.json"

describe("normalizeRepoUrl", () => {
    it("normalizes host, default port, fragment, trailing slash and repo.json", () => {
        expect(normalizeRepoUrl("  HTTPS://Repo.TEST:443/repo/repo.json#x ", false)).toBe(LEGACY_URL)
        expect(normalizeRepoUrl("https://repo.test//store//index.json/", false)).toBe(STORE_URL)
        expect(normalizeRepoUrl("https://repo.test:8443/s.pb?k=1", false)).toBe("https://repo.test:8443/s.pb?k=1")
    })

    it("refuses http without permission, http to a public host, other schemes and odd addresses", () => {
        for (const bad of [
            "http://192.168.1.5/index.min.json",
            "ftp://repo.test/x",
            "file:///sdcard/index.min.json",
            "javascript:alert(1)",
            "https://user@repo.test/x",
            "https://repo.test/a/../b",
            "repo.test/index.min.json",
            "",
            "https://repo .test/x",
        ]) {
            expect(() => normalizeRepoUrl(bad, false), bad).toThrow(CoreError)
        }
        expect(() => normalizeRepoUrl("http://repo.test/index.min.json", true)).toThrow(/https/)
    })

    it("allows http with permission on home-network hosts only", () => {
        expect(normalizeRepoUrl("http://10.0.2.2:8080/index.min.json", true)).toBe("http://10.0.2.2:8080/index.min.json")
        expect(normalizeRepoUrl("http://localhost:80/repo.json", true)).toBe("http://localhost/index.min.json")
        for (const host of ["10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.10", "127.0.0.1", "localhost"]) expect(isLocalHost(host), host).toBe(true)
        for (const host of ["172.15.0.1", "172.32.0.1", "192.169.0.1", "8.8.8.8", "999.1.1.1", "repo.test"]) expect(isLocalHost(host), host).toBe(false)
    })
})

describe("repoCandidates", () => {
    it("tries a bare directory as a legacy repo, then as itself", () => {
        expect(repoCandidates("http://10.0.2.2:8790/repo/test")).toEqual(["http://10.0.2.2:8790/repo/test/index.min.json", "http://10.0.2.2:8790/repo/test"])
        expect(repoCandidates("https://repo.test")).toEqual(["https://repo.test/index.min.json", "https://repo.test"])
    })

    it("keeps addresses that name a file or carry a query", () => {
        for (const url of [LEGACY_URL, STORE_URL, "https://repo.test/flip/store.pb.gz", "https://repo.test/store?k=1"]) expect(repoCandidates(url)).toEqual([url])
    })
})

describe("repoAddresses", () => {
    it("builds the legacy addresses next to index.min.json", () => {
        expect(repoAddresses(LEGACY_URL)).toEqual({
            format: "legacy",
            baseUrl: "https://repo.test/repo",
            metaUrl: "https://repo.test/repo/repo.json",
            listUrl: LEGACY_URL,
        })
    })

    it("uses a store address as it is", () => {
        expect(repoAddresses(STORE_URL)).toEqual({ baseUrl: STORE_URL, metaUrl: STORE_URL, listUrl: STORE_URL })
    })
})

describe("sniff", () => {
    it("tells the format by the first byte", () => {
        expect(sniff(bytes("[]"))).toBe("legacy-list")
        expect(sniff(bytes("{}"))).toBe("json")
        expect(sniff(new Uint8Array([0x0a, 0x01, 0x41]))).toBe("protobuf")
        expect(() => sniff(new Uint8Array())).toThrow(CoreError)
    })
})

describe("readRepoMeta", () => {
    it("reads the legacy repo.json and normalizes the fingerprint", async () => {
        expect(await readRepoMeta(bytes(data.legacyRepo), noDecoder)).toEqual({
            format: "legacy",
            name: "Invented Repo",
            website: "https://repo.test/about",
            fingerprint: FP,
        })
    })

    it("reads the store object as JSON", async () => {
        expect(await readRepoMeta(bytes(data.store), noDecoder)).toEqual({
            format: "store",
            name: "Invented Store",
            website: "https://repo.test",
            fingerprint: STORE_FP,
        })
    })

    it("reads gzip-packed bodies", async () => {
        expect((await readRepoMeta(gzipSync(bytes(data.store)), noDecoder)).fingerprint).toBe(STORE_FP)
        expect((await readRepoMeta(gzipSync(bytes(data.legacyRepo)), noDecoder)).format).toBe("legacy")
    })

    it("hands protobuf bodies to decodeStore as base64 and keeps a separate list address", async () => {
        const proto = new Uint8Array([0x0a, 0x02, 0x49, 0x53, 0xff])
        const seen: string[] = []
        const meta = await readRepoMeta(gzipSync(proto), async (b64) => {
            seen.push(b64)
            return JSON.stringify({ ...data.store, extensionList: null, extensionListUrl: "https://repo.test/store/list.pb" })
        })
        expect(seen).toEqual([bytesToBase64(proto)])
        expect(Buffer.from(seen[0], "base64")).toEqual(Buffer.from(proto))
        expect(meta.listUrl).toBe("https://repo.test/store/list.pb")
    })

    it("refuses a repo without a valid fingerprint", async () => {
        const noFp = { meta: { ...data.legacyRepo.meta, signingKeyFingerprint: undefined } }
        await expect(readRepoMeta(bytes(noFp), noDecoder)).rejects.toThrow(/fingerprint/)
        await expect(readRepoMeta(bytes({ ...data.store, signingKey: "NO_SIGNING_KEY" }), noDecoder)).rejects.toThrow(/fingerprint/)
        await expect(readRepoMeta(bytes({ ...data.store, signingKey: "" }), noDecoder)).rejects.toThrow(/fingerprint/)
    })

    it("refuses a legacy list in place of the metadata, and broken bodies", async () => {
        await expect(readRepoMeta(bytes(data.legacyIndex), noDecoder)).rejects.toThrow(/legacy list/)
        await expect(readRepoMeta(bytes("{not json"), noDecoder)).rejects.toThrow(CoreError)
        await expect(readRepoMeta(new Uint8Array([0x1f, 0x8b, 1, 2, 3]), noDecoder)).rejects.toThrow(/gzip/)
    })
})

describe("readListings", () => {
    it("reads the legacy list with apk and icon next to the base", async () => {
        const list = await readListings("legacy", bytes(data.legacyIndex), LEGACY_URL, noDecoder)
        expect(list.map((e) => e.pkg)).toEqual(["test.invented.one", "test.invented.two"])
        expect(list[0]).toEqual({
            pkg: "test.invented.one",
            name: "Invented One",
            lang: "en",
            versionCode: 3,
            versionName: "14.3",
            libVersion: 14,
            nsfw: false,
            torrent: false,
            apkUrl: "https://repo.test/repo/apk/invented-one-v14.3.apk",
            iconUrl: "https://repo.test/repo/icon/test.invented.one.png",
            sources: [{ id: "101", name: "Invented One", lang: "en" }],
            compatible: true,
            kind: "anime",
        })
        expect(list[1]).toMatchObject({ libVersion: 15, nsfw: true, compatible: false, sources: [{ id: "0", name: "Invented Two", lang: "de" }] })
    })

    it("keeps 64-bit source ids exact", async () => {
        const text = `[{"name":"X","pkg":"test.x.y","apk":"x.apk","lang":"en","code":1,"version":"14.1","nsfw":0,"sources":[{"id":9007199254740993123,"lang":"en","name":"X","baseUrl":""}]}]`
        const list = await readListings("legacy", bytes(text), LEGACY_URL, noDecoder)
        expect(list[0].sources[0].id).toBe("9007199254740993123")
    })

    it("allows http apk addresses on the repo's own home-network host", async () => {
        const base = normalizeRepoUrl("http://192.168.1.5:8080/index.min.json", true)
        const list = await readListings("legacy", gzipSync(bytes(data.legacyIndex)), base, noDecoder)
        expect(list[0].apkUrl).toBe("http://192.168.1.5:8080/apk/invented-one-v14.3.apk")
    })

    it("reads the store list as JSON, refuses http on a foreign host and other schemes, marks torrent", async () => {
        const list = await readListings("store", bytes(data.store), STORE_URL, noDecoder)
        expect(list.map((e) => e.pkg)).toEqual(["test.store.one", "test.store.torrent"])
        expect(list[0]).toEqual({
            pkg: "test.store.one",
            name: "Store One",
            lang: "all",
            versionCode: 7,
            versionName: "16.7",
            libVersion: 16,
            nsfw: false,
            torrent: false,
            apkUrl: "https://cdn.example.invalid/one.apk",
            iconUrl: "https://repo.test/store/icons/one.png",
            sources: [
                { id: "102", name: "Store One EN", lang: "en" },
                { id: "42", name: "Store One JA", lang: "ja" },
            ],
            compatible: true,
            kind: "anime",
        })
        expect(list[1]).toMatchObject({ torrent: true, nsfw: true, compatible: false, lang: "en" })
    })

    it("marks unsupported lib versions as not compatible", async () => {
        const [one] = data.store.extensionList.extensions
        const store = { extensionList: { extensions: [13, 14, 15, 16, 17, 18].map((lib) => ({ ...one, extensionLib: String(lib) })) } }
        const list = await readListings("store", bytes(store), STORE_URL, noDecoder)
        expect(list.map((e) => [e.libVersion, e.compatible])).toEqual([13, 14, 15, 16, 17, 18].map((lib) => [lib, SUPPORTED_LIB_VERSIONS.includes(lib)]))
    })

    it("reads manga extensions by their lib version and installs the supported ones", async () => {
        const [one] = data.store.extensionList.extensions
        const store = { extensionList: { extensions: ["1.3", "1.4", "1.5", "1.6", "1.7"].map((lib) => ({ ...one, extensionLib: lib })) } }
        const list = await readListings("store", bytes(store), STORE_URL, noDecoder)
        expect(list.map((e) => [e.libVersion, e.kind, e.compatible])).toEqual([[1.3, "manga", false], [1.4, "manga", true], [1.5, "manga", true], [1.6, "manga", true], [1.7, "manga", false]])
    })

    it("reads a separate extension list and protobuf via decodeStore, gzip-packed", async () => {
        const proto = new Uint8Array([0x0a, 0x10, 0x00, 0x7b])
        const list = await readListings("store", gzipSync(proto), STORE_URL, async (b64) => {
            expect(b64).toBe(bytesToBase64(proto))
            return JSON.stringify(data.store.extensionList)
        })
        expect(list).toHaveLength(2)
    })

    it("refuses a wrong shape for the format", async () => {
        await expect(readListings("legacy", bytes(data.store), LEGACY_URL, noDecoder)).rejects.toThrow(/array/)
        await expect(readListings("store", bytes(data.legacyIndex), STORE_URL, noDecoder)).rejects.toThrow(/legacy list/)
        await expect(readListings("store", bytes({ name: "x" }), STORE_URL, noDecoder)).rejects.toThrow(/extension list/)
    })
})

describe("pinCheck", () => {
    const saved: AniyomiRepo = { id: "r1", baseUrl: LEGACY_URL, format: "legacy", name: "Invented Repo", fingerprint: FP }

    it("is same for the same fingerprint in any spelling", () => {
        expect(pinCheck(saved, { fingerprint: FP })).toBe("same")
        expect(pinCheck(saved, { fingerprint: data.legacyRepo.meta.signingKeyFingerprint })).toBe("same")
    })

    it("is changed for another, a missing or an invalid fingerprint", () => {
        expect(pinCheck(saved, { fingerprint: STORE_FP })).toBe("changed")
        expect(pinCheck(saved, { fingerprint: "" })).toBe("changed")
        expect(pinCheck({ ...saved, fingerprint: "" }, { fingerprint: "" })).toBe("changed")
    })
})

describe("protobuf store index", () => {
    const KEIYOUSHI_URL = "https://github.com/keiyoushi/extensions/raw/repo/index.pb"
    const pb = new Uint8Array(Buffer.from(keiyoushi.base64, "base64"))

    const varint = (n: bigint): number[] => {
        const out: number[] = []
        let v = BigInt.asUintN(64, n)
        do {
            const b = Number(v & BigInt(0x7f))
            v >>= BigInt(7)
            out.push(v ? b | 0x80 : b)
        } while (v)
        return out
    }
    const len = (no: number, body: number[]) => [...varint(BigInt((no << 3) | 2)), ...varint(BigInt(body.length)), ...body]
    const text = (no: number, s: string) => len(no, [...new TextEncoder().encode(s)])
    const num = (no: number, n: number) => [...varint(BigInt(no << 3)), ...varint(BigInt(n))]

    it("reads the real keiyoushi index.pb without the host: name, key and website", async () => {
        expect(await readRepoMeta(pb, noDecoder)).toEqual({
            format: "store",
            name: "Keiyoushi",
            website: "https://keiyoushi.github.io",
            fingerprint: "9add655a78e96c4ec7a53ef89dccb557cb5d767489fac5e785d671a5a75d4da2",
        })
    })

    it("reads the real keiyoushi extensions (lib 1.6, sources in field 8), gzip or not", async () => {
        for (const body of [pb, gzipSync(pb)]) {
            const list = await readListings("store", body, KEIYOUSHI_URL, noDecoder)
            expect(list.map((e) => [e.pkg.replace("eu.kanade.tachiyomi.extension.all.", ""), e.nsfw, e.sources.length])).toEqual([
                ["achymanga", true, 2],
                ["ahrigallery", true, 16],
                ["airibox", true, 1],
                ["bookorbit", false, 1],
                ["comicklive", true, 1],
            ])
            expect(list.map((e) => [e.libVersion, e.kind, e.compatible, e.torrent])).toEqual(list.map(() => [1.6, "manga", true, false]))
            expect(list[0]).toMatchObject({
                pkg: "eu.kanade.tachiyomi.extension.all.achymanga",
                name: "AchyManga",
                lang: "all",
                versionCode: 106001,
                versionName: "1.6.1",
                apkUrl: "https://github.com/keiyoushi/extensions/releases/download/b4f9106-0/tachiyomi-all.achymanga-v1.6.1.apk",
                iconUrl: "https://cdn.jsdelivr.net/gh/keiyoushi/extensions-source@main/src/all/achymanga/res/mipmap-xhdpi/ic_launcher.png",
                sources: [{ id: "9124545289113350724", lang: "es" }, { id: "2311891545723109443", lang: "en" }],
            })
            expect(list[4]).toMatchObject({ name: "Comick (Unoriginal)", versionCode: 106009, versionName: "1.6.9", lang: "all", sources: [{ id: "4972933717624256217" }] })
        }
    })

    it("reads Aniyomi's layout too: isTorrent in field 8, sources in field 9, signed ids", async () => {
        const one = [
            ...text(1, "Ani"),
            ...text(2, "test.ani.one"),
            ...len(3, text(1, "https://repo.test/a.apk")),
            ...text(4, "16"),
            ...num(5, 7),
            ...text(6, "16.7"),
            ...num(7, 1),
            ...num(8, 1),
            ...len(9, [...num(1, -5), ...text(2, "S"), ...text(3, "en")]),
        ]
        const list = await readListings("store", new Uint8Array(len(1, one)), STORE_URL, noDecoder)
        expect(list).toMatchObject([{ pkg: "test.ani.one", versionCode: 7, libVersion: 16, kind: "anime", torrent: true, compatible: false, nsfw: false, sources: [{ id: "-5", name: "S", lang: "en" }] }])
    })

    it("names the store index of a legacy repo.json (index_v2)", async () => {
        const meta = await readRepoMeta(bytes({ meta: { name: "L", signingKeyFingerprint: FP }, index_v2: "https://repo.test/store/index.pb" }), noDecoder)
        expect(meta).toEqual({ format: "legacy", name: "L", fingerprint: FP, indexV2: "https://repo.test/store/index.pb" })
    })
})
