import { readFileSync } from "node:fs"
import { join } from "node:path"
import { storage } from "@/lib/storage"
import { type MediaCorePreferences, mediaCorePreferencesAtom } from "@/main/_features/media-core/media-core-preferences"
import { playerAutoNextAtom } from "@/main/_features/video-core/video-core.atoms"
import { createStore } from "jotai"
import { describe, expect, it } from "vitest"
import {
    checkColorOn,
    debridProviderPatch,
    debridSwitchPatch,
    formatBytes,
    keyCheckDetail,
    keyRefused,
    limitOptions,
    opacityOptions,
    planRestricted,
    sectionFromTab,
    settingsHref,
    withStoredOption,
} from "./settings-phone"

describe("settings links", () => {
    it("opens the area that holds a desktop tab", () => {
        expect(sectionFromTab("torrentstream")).toBe("torrents")
        expect(sectionFromTab("debrid")).toBe("torrents")
        expect(sectionFromTab("onlinestream")).toBe("onlinestream")
        expect(sectionFromTab("external-player-link")).toBe("playback")
        expect(sectionFromTab("local")).toBe("seanime")
    })

    it("opens the list for desktop-only tabs, nothing and keys of Object", () => {
        expect(sectionFromTab("discord")).toBeNull()
        expect(sectionFromTab("")).toBeNull()
        expect(sectionFromTab(undefined)).toBeNull()
        expect(sectionFromTab("constructor")).toBeNull()
    })

    it("builds the link the anime page uses", () => {
        expect(settingsHref("torrentstream")).toBe("/settings?tab=torrentstream")
    })
})

describe("Play the next episode automatically", () => {
    it("is the player's own Auto next (sea-media-core-preferences), not a server value", () => {
        const store = createStore()
        const stored = () => (JSON.parse(storage.getString("sea-media-core-preferences") ?? "{}") as Partial<MediaCorePreferences>).autoNext
        store.set(playerAutoNextAtom, false)
        expect((store.get(mediaCorePreferencesAtom) as MediaCorePreferences).autoNext).toBe(false)
        expect(stored()).toBe(false)
        store.set(playerAutoNextAtom, true)
        expect(stored()).toBe(true)
    })
})

describe("select values", () => {
    it("keeps a stored opacity between the steps", () => {
        const options = opacityOptions(42)
        expect(options).toHaveLength(21)
        expect(options.find(option => option.value === "42")?.label).toBe("42 %")
        expect(opacityOptions(50)).toHaveLength(20)
    })

    it("names limits in KB/s and whole MB/s and keeps a stored one", () => {
        const options = limitOptions([0, 512, 1024], 300, "Unlimited")
        expect(options.map(option => option.label)).toEqual(["Unlimited", "300 KB/s", "512 KB/s", "1 MB/s"])
    })

    it("shows a stored value the options do not list", () => {
        expect(withStoredOption([{ value: "a", label: "A" }], "b").map(option => option.value)).toEqual(["a", "b"])
        expect(withStoredOption([{ value: "a", label: "A" }], "a")).toHaveLength(1)
    })
})

describe("debrid key check", () => {
    it("tells a plan without API access from a refused key", () => {
        expect(planRestricted("403 PLAN_RESTRICTED_FEATURE")).toBe(true)
        expect(planRestricted("invalid api key")).toBe(false)
    })

    it("never shows the key in the detail", () => {
        const failure = { response: { data: { error: "bad key abcd1234 for user" } } }
        expect(keyCheckDetail(failure, "abcd1234")).toBe("bad key ••• for user")
        expect(keyCheckDetail(null, "abcd1234")).toBe("")
        expect(keyCheckDetail({ response: { data: { error: "x".repeat(300) } } }, "")).toHaveLength(240)
    })

    it("tells a refused key from other failed saves", () => {
        expect(keyRefused({ response: { data: { error: "debrid: Offcloud refused the API key (NOAUTH)" } } })).toBe(true)
        expect(keyRefused({ response: { data: { error: "debrid: Offcloud could not be reached (TypeError)" } } })).toBe(false)
        expect(keyRefused(new Error("network"))).toBe(false)
    })
})

describe("debrid switch and provider", () => {
    it("turns debrid on only with a provider chosen", () => {
        expect(debridSwitchPatch(true, "")).toBeNull()
        expect(debridSwitchPatch(true, "torbox")).toEqual({ enabled: true })
        expect(debridSwitchPatch(false, "")).toEqual({ enabled: false })
        expect(debridSwitchPatch(false, "torbox")).toEqual({ enabled: false })
    })
    it("choosing None turns debrid off", () => {
        expect(debridProviderPatch("-")).toEqual({ provider: "", enabled: false })
        expect(debridProviderPatch("realdebrid")).toEqual({ provider: "realdebrid" })
    })
})

describe("memory", () => {
    it("formats bytes", () => {
        expect(formatBytes(0)).toBe("0 B")
        expect(formatBytes(1536)).toBe("1.5 KB")
        expect(formatBytes(3 * 1024 * 1024)).toBe("3 MB")
    })
})

// 4.2.0 E (Pixel Tablet): in Torrents › Downloads the limits sat square-cornered right under the library folder notice
describe("a notice above a group's rows", () => {
    const read = (file: string) => readFileSync(join(__dirname, "..", file), "utf8")

    it("stands on its own above the rows' rounded block, 8dp apart", () => {
        const kit = read("_components/settings-kit.tsx")
        // notice and rows mount together once the group is let in (GroupGate staggers the page)
        expect(kit).toMatch(/\{ready && notice\}\s*\{ready && <View className="gap-0\.5 overflow-hidden rounded-surface">\{children\}<\/View>\}/)
        expect(kit).toMatch(/<View className="min-w-0 gap-2">/)
    })

    it("is how Downloads shows the missing library folder", () => {
        const downloads = read("_screens/settings-torrents.tsx")
        const group = downloads.slice(downloads.indexOf("function DownloadsGroup"), downloads.indexOf("const DEBRID_PROVIDERS"))
        expect(group).toMatch(/notice=\{noFolder && <Notice /)
        expect(group).not.toMatch(/[^=]\{noFolder && <Notice /)
    })
})

describe("the check on a colour swatch", () => {
    it("is light on dark colours and dark on light ones", () => {
        expect(checkColorOn("#101010")).toBe("#ffffff")
        expect(checkColorOn("#1b2a6b")).toBe("#ffffff")
        expect(checkColorOn("#ffe08a")).toBe("#000000")
        expect(checkColorOn("transparent")).toBeUndefined()
    })
})
