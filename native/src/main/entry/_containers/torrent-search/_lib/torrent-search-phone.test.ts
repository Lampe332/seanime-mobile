import { localSize } from "@/lib/i18n/format"
import type { HibikeTorrent_AnimeTorrent } from "@/api/generated/types"
import { readStoredJSON } from "@/lib/storage"
import { createStore } from "jotai"
import { describe, expect, it } from "vitest"
import {
    __torrentSearchPhone_filtersOpenAtom,
    activeFilterLabels,
    filtersLine,
    ago,
    canSmartSelect,
    decodeEntities,
    downloadError,
    episodeList,
    getDefaultDestination,
    initialTorrentLanguages,
    ROW_TAP_SETTLE_MS,
    rowTapSettling,
    sanitizeDirectoryName,
    shouldLookForBatches,
    sizeLabel,
    streamKind,
    toggled,
    torrentMeta,
} from "./torrent-search-phone"

const en = (a: string) => a
const de = (_: string, b: string) => b
const NOW = Date.parse("2026-11-05T12:00:00Z")

function torrent(over: Partial<HibikeTorrent_AnimeTorrent> = {}): HibikeTorrent_AnimeTorrent {
    return {
        provider: "p", name: "[Group] Show - 01 [1080p]", date: "2026-11-02T12:00:00Z", size: 1_000_000_000, formattedSize: "1 GiB", seeders: 12,
        leechers: 0, downloadCount: 0, link: "l", downloadUrl: "", magnetLink: "", infoHash: "h", resolution: "1080p", isBatch: false,
        episodeNumber: 1, releaseGroup: "Group", isBestRelease: false, confirmed: false, ...over,
    } as HibikeTorrent_AnimeTorrent
}

describe("initialTorrentLanguages", () => {
    it("migrates the old German switch to the German language", () => {
        expect(initialTorrentLanguages("true", undefined)).toEqual(["de"])
        expect(initialTorrentLanguages("false", undefined)).toEqual([])
        expect(initialTorrentLanguages(undefined, undefined)).toEqual([])
    })
    it("keeps languages chosen since", () => {
        expect(initialTorrentLanguages("true", [])).toEqual([])
        expect(initialTorrentLanguages("true", ["en", "multi"])).toEqual(["en", "multi"])
    })
})

describe("streamKind", () => {
    it("maps the selection types to the sheet's purpose", () => {
        expect(streamKind("torrentstream-select")).toBe("torrent")
        expect(streamKind("torrentstream-select-file")).toBe("torrent")
        expect(streamKind("debridstream-select")).toBe("debrid")
        expect(streamKind("debridstream-select-file")).toBe("debrid")
        expect(streamKind("download")).toBe("download")
        expect(streamKind(undefined)).toBeUndefined()
    })
})

describe("shouldLookForBatches", () => {
    const now = new Date("2026-11-05T12:00:00Z")
    const info = { canBatch: true, episodesToDownload: [{ episodeNumber: 7 }] } as never
    it("downloads look for seasons that ended at least 6 days ago", () => {
        expect(shouldLookForBatches("download", info, { year: 2026, month: 10, day: 1 }, now)).toBe(true)
        expect(shouldLookForBatches("download", info, { year: 2026, month: 11, day: 2 }, now)).toBe(false)
        expect(shouldLookForBatches("download", { canBatch: true, episodesToDownload: [] } as never, { year: 2020 }, now)).toBe(false)
    })
    it("streams look for seasons that ended at least a month ago", () => {
        expect(shouldLookForBatches("torrent", info, { year: 2026, month: 10, day: 20 }, now)).toBe(false)
        expect(shouldLookForBatches("debrid", info, { year: 2026, month: 9, day: 1 }, now)).toBe(true)
        expect(shouldLookForBatches("torrent", { canBatch: false } as never, { year: 2020 }, now)).toBe(false)
    })
})

describe("torrentMeta", () => {
    it("joins the facts and shows unknown seeders (-1)", () => {
        expect(torrentMeta(torrent({ seeders: -1, isBatch: true }), en, "en", false, "", NOW)).toBe("Batch · Group · 1080p · 1 GiB · Seeders unknown · 3 days ago")
        expect(torrentMeta(torrent({ seeders: 0 }), de, "de", false, "", NOW)).toBe("Group · 1080p · 1 GiB · Keine Seeder · vor 3 Tagen")
    })
    it("names the provider, the best release and the debrid cache first", () => {
        expect(torrentMeta(torrent({ isBestRelease: true }), en, "en", true, "Prov", NOW)).toBe("Prov · Best release · Cached · Group · 1080p · 1 GiB · 12 seeders · 3 days ago")
    })
    it("says 1 seeder, not 1 seeders", () => {
        expect(torrentMeta(torrent({ seeders: 1 }), en, "en", false, "", NOW)).toBe("Group · 1080p · 1 GiB · 1 seeder · 3 days ago")
        expect(torrentMeta(torrent({ seeders: 1 }), de, "de", false, "", NOW)).toBe("Group · 1080p · 1 GiB · 1 Seeder · vor 3 Tagen")
    })
    it("does not call a single ~150 MiB episode a batch, even when the provider does (Internet Archive \"Dr. Stone Sub 2\")", () => {
        const single = torrent({ name: "Dr. Stone Sub 2", isBatch: true, size: 159_100_000, formattedSize: "151.7 MiB", releaseGroup: "", resolution: "", seeders: 1 })
        expect(torrentMeta(single, en, "en", false, "Internet Archive", NOW)).toBe("Internet Archive · 151.7 MiB · 1 seeder · 3 days ago")
        const pack = torrent({ name: "Dr. Stone En latino", isBatch: true, size: 9_340_000_000, formattedSize: "8.7 GiB", releaseGroup: "", resolution: "", seeders: 1 })
        expect(torrentMeta(pack, en, "en", false, "Internet Archive", NOW)).toBe("Internet Archive · Batch · 8.7 GiB · 1 seeder · 3 days ago")
    })

    it("writes the provider's size in the app's number format", () => {
        expect(torrentMeta(torrent({ formattedSize: "151.7 MiB" }), de, "de", false, "", NOW)).toBe("Group · 1080p · 151,7 MiB · 12 Seeder · vor 3 Tagen")
        expect(localSize("6.2 GiB", "ru")).toBe("6,2 GiB")
        expect(localSize("6.2 GiB", "en")).toBe("6.2 GiB")
        expect(localSize("1.4 MB/s", "de")).toBe("1,4 MB/s")
        // not a plain number and unit: as the provider wrote it
        expect(localSize("1,024.5 MiB", "de")).toBe("1,024.5 MiB")
        expect(localSize("", "de")).toBe("")
    })
})

describe("ago", () => {
    it("rounds to hours, days, months and years", () => {
        expect(ago("2026-11-05T09:00:00Z", "en", NOW)).toBe("3 hours ago")
        expect(ago("2026-09-05T12:00:00Z", "en", NOW)).toBe("2 months ago")
        expect(ago("2023-11-05T12:00:00Z", "en", NOW)).toBe("3 years ago")
        expect(ago("", "en", NOW)).toBe("")
    })
})

describe("episodeList", () => {
    it("writes runs as ranges", () => {
        expect(episodeList([7, 8, 9, 10, 11, 12])).toBe("7–12")
        expect(episodeList([1, 2, 3, 5, 7, 8])).toBe("1–3, 5, 7–8")
        expect(episodeList([])).toBe("")
    })
})

describe("small helpers", () => {
    it("toggles a value in a list", () => {
        expect(toggled(["de"], "en")).toEqual(["de", "en"])
        expect(toggled(["de", "en"], "de")).toEqual(["en"])
    })
    it("labels the largest sizes", () => {
        expect(sizeLabel(500_000_000)).toBe("≤ 500 MB")
        expect(sizeLabel(2_000_000_000)).toBe("≤ 2 GB")
    })
    it("decodes the entities providers leave in names", () => {
        expect(decodeEntities("A Returner&#39;s Magic &amp; More &quot;S1&quot; &#x41;")).toBe("A Returner's Magic & More \"S1\" A")
        expect(decodeEntities("Plain & simple")).toBe("Plain & simple")
    })
    it("explains the smart select errors of the server", () => {
        expect(downloadError("could not find the right season files", en)).toContain("Everything in the torrent")
        expect(downloadError("torrent can't tell seasons apart", de)).toContain("mischt Staffeln")
        expect(downloadError("other", en)).toBe("other")
    })
})

describe("canSmartSelect", () => {
    const media = { format: "TV", status: "FINISHED", episodes: 12 } as never
    it("needs one batch of a finished series with some episodes missing", () => {
        expect(canSmartSelect([{ isBatch: true }], media, [7, 8])).toBe(true)
        expect(canSmartSelect([{ isBatch: true }, { isBatch: true }], media, [7])).toBe(false)
        expect(canSmartSelect([{ isBatch: false }], media, [7])).toBe(false)
        expect(canSmartSelect([{ isBatch: true }], media, Array.from({ length: 12 }, (_, i) => i + 1))).toBe(false)
        expect(canSmartSelect([{ isBatch: true }], { format: "MOVIE", status: "FINISHED", episodes: 2 } as never, [1])).toBe(false)
    })
})

describe("getDefaultDestination", () => {
    it("saves next to the anime's files, else in a folder named after it", () => {
        expect(getDefaultDestination({ localFiles: [{ path: "/lib/Show/a.mkv" }, { path: "/lib/Show/b.mkv" }] as never, media: undefined }, "/lib")).toBe("/lib/Show")
        expect(getDefaultDestination({ localFiles: [], media: { title: { romaji: "Re:Zero / Season: 2" } } as never }, "/lib")).toBe("/lib/Re Zero Season 2")
        expect(getDefaultDestination({ localFiles: [], media: undefined }, "")).toBe("")
        // a file in the folder of another torrent: beside that folder, not in it; a season's folder is kept
        const at = (path: string) => getDefaultDestination({ localFiles: [{ path }] as never, media: { title: { romaji: "Show" } } as never }, "/lib")
        expect(at("/lib/Show/[Group] Show (01-12)/01.mkv")).toBe("/lib/Show")
        expect(at("/lib/Show/[Group] A/[Group] B/01.mkv")).toBe("/lib/Show")
        expect(at("/lib/Show/Season 2/01.mkv")).toBe("/lib/Show/Season 2")
        expect(at("/lib/Other/01.mkv")).toBe("/lib/Other")
    })
    it("cleans folder names", () => {
        expect(sanitizeDirectoryName("..a<b>c..")).toBe("a b c")
        expect(sanitizeDirectoryName("   ")).toBe("Untitled")
    })
})

// 4.2.0 (A2): the filters fold away; their head counts what is on, the closed line names it
describe("the folded filters", () => {
    const none = { resolution: "", flags: [], languages: [], codecs: [], sources: [], maxSize: 0 }
    const label = (kind: string, value: string) => `${kind}:${value}`

    it("counts nothing when no filter is on, and says what is searched", () => {
        expect(activeFilterLabels(none, label)).toEqual([])
        expect(filtersLine("", [])).toBe("")
        expect(filtersLine("Episode 5", [])).toBe("Episode 5")
    })

    it("counts each chosen value, in the order the open filters show them", () => {
        const on = { resolution: "1080", flags: ["batch", "dual"], languages: ["de"], codecs: ["hevc"], sources: ["bluray"], maxSize: 2_000_000_000 }
        const labels = activeFilterLabels(on, label)
        expect(labels).toEqual(["resolution:1080", "flags:batch", "flags:dual", "languages:de", "codecs:hevc", "sources:bluray", "maxSize:2000000000"])
        expect(labels.length).toBe(7)
        expect(filtersLine('Title "Sousou no Frieren"', ["1080p", "Whole season", "German"])).toBe('Title "Sousou no Frieren" · 1080p · Whole season · German')
    })

    it("starts closed and keeps the choice for the next search", () => {
        const store = createStore()
        expect(store.get(__torrentSearchPhone_filtersOpenAtom)).toBe(false)
        store.set(__torrentSearchPhone_filtersOpenAtom, true)
        expect(store.get(__torrentSearchPhone_filtersOpenAtom)).toBe(true)
        expect(readStoredJSON("sea-torrent-search-phone-filters-open", false)).toBe(true)
        store.set(__torrentSearchPhone_filtersOpenAtom, false)
        expect(readStoredJSON("sea-torrent-search-phone-filters-open", true)).toBe(false)
    })
})

describe("rowTapSettling", () => {
    it("drops a row tap right after the search field took focus or the list moved (C-F4)", () => {
        expect(rowTapSettling(10_000, 10_000)).toBe(true)
        expect(rowTapSettling(10_000, 10_000 + ROW_TAP_SETTLE_MS - 1)).toBe(true)
    })
    it("lets a tap on resting rows through at once", () => {
        expect(rowTapSettling(10_000, 10_000 + ROW_TAP_SETTLE_MS)).toBe(false)
        expect(rowTapSettling(0, 5_000)).toBe(false)
    })
    it("does not lock the rows when the clock went back", () => {
        expect(rowTapSettling(10_000, 9_000)).toBe(false)
    })
})
