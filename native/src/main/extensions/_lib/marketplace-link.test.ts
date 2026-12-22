import type { Extension_Extension } from "@/api/generated/types"
import type { HttpFetch } from "@/core/anilist/client"
import { CoreError } from "@/core/errors"
import { DEFAULT_MARKETPLACE_URL, MARKETPLACE_TIMEOUT_MS, type ManageEnvironment, marketplaceExtensions } from "@/core/extensions/manage/manage"
import { afterEach, describe, expect, it, vi } from "vitest"
import { marketplaceFromAppLink, marketplaceLink, marketplaceLoadFailure, marketplacePreview, RECENT_MARKETPLACES, rememberMarketplace, sameMarketplace, storedMarketplace } from "./marketplace-link"

const ext = (id: string, type: string) => ({ id, name: id, type, manifestURI: `https://x/${id}.json` } as unknown as Extension_Extension)

describe("marketplaceLink", () => {
    it("keeps a direct .json link", () => {
        expect(marketplaceLink("https://example.org/seanime/index.json")).toBe("https://example.org/seanime/index.json")
    })
    it("finds the link in copied text and trims trailing punctuation", () => {
        expect(marketplaceLink("  Repo: https://example.org/a/index.json).\n")).toBe("https://example.org/a/index.json")
    })
    it("turns a GitHub file page into its raw file", () => {
        expect(marketplaceLink("https://github.com/owner/repo/blob/main/dist/index.json"))
            .toBe("https://raw.githubusercontent.com/owner/repo/main/dist/index.json")
        expect(marketplaceLink("https://github.com/owner/repo/raw/master/marketplace.json"))
            .toBe("https://raw.githubusercontent.com/owner/repo/master/marketplace.json")
    })
    it("turns a GitHub repository into its marketplace.json, like the official one", () => {
        expect(marketplaceLink("https://github.com/5rahim/seanime-extensions")).toBe("https://raw.githubusercontent.com/5rahim/seanime-extensions/HEAD/marketplace.json")
        expect(marketplaceLink("https://www.github.com/owner/repo.git/")).toBe("https://raw.githubusercontent.com/owner/repo/HEAD/marketplace.json")
        expect(marketplaceLink("https://github.com/owner/repo/tree/main/lists")).toBe("https://raw.githubusercontent.com/owner/repo/main/lists/marketplace.json")
    })
    it("rejects text without a full link", () => {
        expect(marketplaceLink("")).toBeNull()
        expect(marketplaceLink("example.org/index.json")).toBeNull()
        expect(marketplaceLink("ftp://example.org/index.json")).toBeNull()
    })
})

describe("sameMarketplace", () => {
    it("treats the app's empty default as the official marketplace", () => {
        expect(sameMarketplace("", DEFAULT_MARKETPLACE_URL)).toBe(true)
        expect(sameMarketplace(" ", "https://example.org/index.json")).toBe(false)
    })
    it("ignores scheme, host case, a trailing slash and refs/heads in raw links", () => {
        expect(sameMarketplace("http://Example.org/index.json/", "https://example.org/index.json")).toBe(true)
        expect(sameMarketplace("https://raw.githubusercontent.com/o/r/refs/heads/main/m.json", "https://raw.githubusercontent.com/o/r/main/m.json")).toBe(true)
        expect(sameMarketplace("https://example.org/A.json", "https://example.org/a.json")).toBe(false)
    })
    it("takes a pasted repository link (HEAD, the default branch) as that repository's marketplace on any branch", () => {
        const pasted = marketplaceLink("https://github.com/5rahim/seanime-extensions")!
        expect(pasted).toContain("/HEAD/")
        expect(sameMarketplace(pasted, "")).toBe(true)
        expect(sameMarketplace(pasted, DEFAULT_MARKETPLACE_URL)).toBe(true)
        expect(storedMarketplace(pasted)).toBe("")
        expect(sameMarketplace("https://raw.githubusercontent.com/O/R/HEAD/m.json", "https://raw.githubusercontent.com/o/r/refs/heads/dev/m.json")).toBe(true)
    })
    it("keeps other repositories, other files and two named branches apart", () => {
        expect(sameMarketplace("https://raw.githubusercontent.com/o/r/HEAD/m.json", "https://raw.githubusercontent.com/o/other/main/m.json")).toBe(false)
        expect(sameMarketplace("https://raw.githubusercontent.com/o/r/HEAD/m.json", "https://raw.githubusercontent.com/o/r/main/x.json")).toBe(false)
        expect(sameMarketplace("https://raw.githubusercontent.com/o/r/main/m.json", "https://raw.githubusercontent.com/o/r/dev/m.json")).toBe(false)
    })
})

describe("storedMarketplace", () => {
    it("stores the official marketplace as the empty default", () => {
        expect(storedMarketplace(DEFAULT_MARKETPLACE_URL.replace("/main/", "/refs/heads/main/"))).toBe("")
        expect(storedMarketplace(" https://example.org/index.json ")).toBe("https://example.org/index.json")
    })
})

describe("rememberMarketplace", () => {
    it("puts the used one first without duplicates", () => {
        expect(rememberMarketplace(["https://a.org/i.json", "https://b.org/i.json"], "http://B.org/i.json")).toEqual(["http://B.org/i.json", "https://a.org/i.json"])
    })
    it("never keeps the official one and keeps at most the limit", () => {
        const many = ["https://1.org/i.json", "https://2.org/i.json", "https://3.org/i.json", "https://4.org/i.json"]
        expect(rememberMarketplace(many, "")).toEqual(many)
        expect(rememberMarketplace([DEFAULT_MARKETPLACE_URL, ...many], "https://5.org/i.json")).toHaveLength(RECENT_MARKETPLACES)
        expect(rememberMarketplace([DEFAULT_MARKETPLACE_URL, ...many], "https://5.org/i.json")[0]).toBe("https://5.org/i.json")
    })
})

describe("marketplacePreview", () => {
    it("counts what the phone can use (no plugins), its sources and the installed ones", () => {
        const data = [ext("s1", "onlinestream-provider"), ext("s2", "onlinestream-provider"), ext("m1", "manga-provider"), ext("p1", "plugin"), ext("x", "unknown-type")]
        const preview = marketplacePreview(data, new Set(["s2"]))
        expect(preview.streaming).toBe(2)
        expect(preview.manga).toBe(1)
        expect(preview.installed).toBe(1)
        expect(preview.total).toBe(3)
    })
    it("is empty without data", () => {
        expect(marketplacePreview(undefined, new Set())).toEqual({ total: 0, streaming: 0, manga: 0, installed: 0 })
    })
})

describe("marketplace link from copied text", () => {
    it("finds the link in the clipboard text", () => {
        expect(marketplaceLink("https://example.com/list.json")).toBe("https://example.com/list.json")
        expect(marketplaceLink("  https://example.com/list.json\n")).toBe("https://example.com/list.json")
        expect(marketplaceLink("My list: https://example.com/list.json, have fun")).toBe("https://example.com/list.json")
    })

    it("finds none in text without a link", () => {
        expect(marketplaceLink("")).toBeNull()
        expect(marketplaceLink("just a note I copied")).toBeNull()
        expect(marketplaceLink("example.com/list.json")).toBeNull()
    })
})

describe("marketplaceFromAppLink", () => {
    it("takes one whole http(s) link", () => {
        expect(marketplaceFromAppLink("https://example.org/seanime/index.json")).toBe("https://example.org/seanime/index.json")
        expect(marketplaceFromAppLink("  https://example.org/seanime/index.json\n")).toBe("https://example.org/seanime/index.json")
        const plain = marketplaceFromAppLink("http://example.org/list.json")
        expect(plain).not.toBeNull()
        expect(plain).toBe(marketplaceLink("http://example.org/list.json"))
    })

    it("refuses everything else", () => {
        const refused = [
            null, undefined, "", "   ", "example.org/list.json", "javascript:alert(1)", "file:///sdcard/list.json", "content://downloads/list.json",
            "seanimemobile://add-marketplace", "intent://example.org/list.json", "read this https://example.org/list.json",
            "https://example.org/a.json https://example.org/b.json", `https://example.org/${"a".repeat(2000)}.json`,
        ]
        for (const link of refused) expect(marketplaceFromAppLink(link)).toBeNull()
    })
})

describe("marketplace link with a hidden character in the host", () => {
    const BAS1874 = "https://raw.githubusercontent.com/Bas1874/Seanime-Marketplace/main/Marketplace/Main.json"

    it("is refused", () => {
        const hidden = "https://​raw.githubusercontent.com/a/b/main/Main.json"
        expect(marketplaceLink(hidden)).toBeNull()
        expect(marketplaceFromAppLink(hidden)).toBeNull()
    })

    it("leaves plain links as they were", () => {
        expect(marketplaceLink(BAS1874)).toBe(BAS1874)
        expect(marketplaceFromAppLink(BAS1874)).toBe(BAS1874)
        expect(marketplaceLink("https://github.com/owner/repo/blob/main/dist/index.json")).toBe("https://raw.githubusercontent.com/owner/repo/main/dist/index.json")
    })
})

describe("marketplaceLoadFailure", () => {
    const core = (error: string) => ({ message: "Request failed with status code 500", response: { status: 500, data: { error } } })

    it("says unreachable when the link could not be loaded", () => {
        expect(marketplaceLoadFailure(core("failed to get marketplace extensions, Network request failed"))).toBe("unreachable")
        expect(marketplaceLoadFailure(core("failed to get marketplace extensions, fetch failed: java.net.UnknownHostException"))).toBe("unreachable")
        expect(marketplaceLoadFailure(core("failed to get marketplace extensions, The operation was aborted due to timeout"))).toBe("unreachable")
        expect(marketplaceLoadFailure(core("failed to get marketplace extensions, request failed: Unable to resolve host \"example.com\""))).toBe("unreachable")
        expect(marketplaceLoadFailure(core("failed to get marketplace extensions, failed to connect to /10.0.0.1:443"))).toBe("unreachable")
        expect(marketplaceLoadFailure(new Error("Network Error"))).toBe("unreachable")
        expect(marketplaceLoadFailure(undefined)).toBe("unreachable")
    })

    it("says not found when the address answered without a marketplace", () => {
        expect(marketplaceLoadFailure(core("failed to get marketplace extensions, the marketplace answered 404"))).toBe("notFound")
        expect(marketplaceLoadFailure(core("failed to get marketplace extensions, JSON Parse error: Unexpected character: <"))).toBe("notFound")
        expect(marketplaceLoadFailure(core("failed to get marketplace extensions, the list is not an array"))).toBe("notFound")
    })
})

describe("a marketplace host that does not answer (A-F3)", () => {
    afterEach(() => { vi.useRealTimers() })

    /** What the hook gets: the core's error in the server's form (core-switch.ts asServerError) */
    async function failureOf(fetch: HttpFetch) {
        vi.useFakeTimers()
        const asked = marketplaceExtensions({ fetch } as unknown as ManageEnvironment, { marketplace: "http://10.255.255.1/marketplace.json" })
        const settled = asked.then(() => null, (error: unknown) => error)
        await vi.advanceTimersByTimeAsync(MARKETPLACE_TIMEOUT_MS)
        const error = await settled
        expect(error).toBeInstanceOf(CoreError)
        const message = (error as Error).message
        return { message, kind: marketplaceLoadFailure({ response: { status: 500, data: { error: message } } }) }
    }

    it("ends within 15 s as unreachable when the fetch never settles", async () => {
        expect(MARKETPLACE_TIMEOUT_MS).toBeLessThanOrEqual(15_000)
        const result = await failureOf(() => new Promise(() => undefined))
        expect(result.message).toBe("failed to get marketplace extensions, timed out after 12 s")
        expect(result.kind).toBe("unreachable")
    })

    it("reads RN's aborted fetch (whatwg-fetch: DOMException \"Aborted\") as unreachable", async () => {
        const result = await failureOf((_url, init) => new Promise((_, reject) => {
            init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")))
        }))
        expect(result.kind).toBe("unreachable")
    })
})
