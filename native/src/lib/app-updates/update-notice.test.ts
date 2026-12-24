import { describe, expect, it } from "vitest"
import {
    autoOpensFor, changelogLines, downloadForOffer, downloadPercent, fileOpensFor, installReady, isCriticalUpdate, updateHint, updateNoticeOpens, updateStatusText, withShownFile,
} from "./update-notice"

const t = (en: string) => en
const check = { fetching: false, loading: false, error: false, hasData: true, starting: false }

describe("updateNoticeOpens", () => {
    it("opens by itself only while the app looks for new versions; a manual check always", () => {
        expect(updateNoticeOpens("automatic", false, true)).toBe(true)
        expect(updateNoticeOpens("automatic", true, true)).toBe(false)
        expect(updateNoticeOpens("manual", true, true)).toBe(true)
        expect(updateNoticeOpens("manual", false, false)).toBe(false)
    })
    // merged from native-e2b's settings-phone.test (settings audit 4d1e48a): a missing setting means on, no release never opens
    it("treats a missing setting as on and never opens without a release", () => {
        expect(updateNoticeOpens("automatic", undefined, true)).toBe(true)
        expect(updateNoticeOpens("automatic", false, false)).toBe(false)
    })
    it("opens once per version", () => {
        expect(autoOpensFor("3.0.1", false, null)).toBe(true)
        expect(autoOpensFor("3.0.1", false, JSON.stringify("3.0.1"))).toBe(false)
        expect(autoOpensFor("3.0.2", false, JSON.stringify("3.0.1"))).toBe(true)
        expect(autoOpensFor("3.0.2", true, null)).toBe(false)
        expect(autoOpensFor(undefined, false, null)).toBe(false)
    })
})

describe("status", () => {
    it("shows the download percent", () => {
        expect(downloadPercent({ status: "downloading", bytes: 50, total: 200 })).toBe(25)
        expect(downloadPercent({ status: "downloading" })).toBeUndefined()
        expect(updateStatusText({ status: "downloading", bytes: 1, total: 4 }, check, t)).toBe("Downloading 25%")
    })
    it("puts the install states before the check", () => {
        expect(updateStatusText({ status: "complete" }, { ...check, fetching: true }, t)).toBe("Update checked. Ready to install.")
        expect(updateStatusText({ status: "idle" }, { ...check, version: "3.0.1" }, t)).toBe("New version available")
        expect(updateStatusText({ status: "idle" }, { ...check, error: true }, t)).toContain("Could not check")
        expect(updateStatusText({ status: "idle" }, check, t)).toBe("Up to date")
        expect(updateStatusText({ status: "idle" }, { ...check, hasData: false }, t)).toBe("Update check unavailable")
    })
    it("offers install for a verified file", () => {
        expect(installReady({ status: "complete" })).toBe(true)
        expect(installReady({ status: "failed", verified: true })).toBe(true)
        expect(installReady({ status: "failed" })).toBe(false)
        expect(updateHint({ status: "permission" }, t)).toContain("Allow Seanime Mobile")
        expect(updateHint({ status: "idle" }, t)).toBeUndefined()
    })
})

describe("changelogLines", () => {
    it("takes the bullet lines before the footer", () => {
        const body = "## What's new?\n\n- 🎉 Downloads: Queue\n  - Pause\n- 🚑️ Player: crash\n---\n- footer"
        const lines = changelogLines(body)
        expect(lines).toEqual(["- 🎉 Downloads: Queue", "  - Pause", "- 🚑️ Player: crash"])
        expect(isCriticalUpdate(lines)).toBe(true)
        expect(changelogLines(undefined)).toEqual([])
    })
})

describe("the notice of a corrected file", () => {
    const A = "a".repeat(64)
    const B = "b".repeat(64)
    const offer = { version: "4.6.2", correction: B }
    const check = { fetching: false, loading: false, error: false, hasData: true, starting: false, version: "4.6.2" }
    const en = (text: string) => text

    it("opens by itself once per file and only while the app looks for new versions", () => {
        expect(fileOpensFor(B, false, null)).toBe(true)
        expect(fileOpensFor(B, true, null)).toBe(false)
        expect(fileOpensFor(undefined, false, null)).toBe(false)
        const shown = withShownFile(null, B)
        expect(fileOpensFor(B, false, shown)).toBe(false)
        expect(fileOpensFor(A, false, shown)).toBe(true)
        expect(fileOpensFor(B, false, withShownFile(shown, A))).toBe(false)
        expect(fileOpensFor(B, false, "broken")).toBe(true)
    })
    it("says so instead of a new version", () => {
        expect(updateStatusText({ status: "idle" }, { ...check, correction: B }, en)).toBe("There is a corrected file for version 4.6.2.")
        expect(updateStatusText({ status: "idle" }, check, en)).toBe("New version available")
        expect(updateStatusText({ status: "idle" }, { ...check, version: undefined }, en)).toBe("Up to date")
    })
    it("shows only the download of the file that is offered", () => {
        const done = { status: "complete" as const, version: "4.6.2", verified: true, correction: B }
        expect(downloadForOffer(done, offer)).toBe(done)
        expect(downloadForOffer(done, undefined)).toBe(done)
        expect(downloadForOffer({ ...done, correction: A }, offer)).toEqual({ status: "idle" })
        expect(downloadForOffer({ ...done, correction: A, status: "failed" }, offer)).toEqual({ status: "idle" })
        expect(downloadForOffer({ ...done, status: "error" }, { version: "4.6.3" })).toEqual({ status: "idle" })
        expect(downloadForOffer({ ...done, status: "downloading" }, { version: "4.6.3" }).status).toBe("downloading")
    })
    it("higher versions keep their rule: only a finished download of another version counts as nothing", () => {
        const done = { status: "complete" as const, version: "4.6.3" }
        expect(downloadForOffer(done, { version: "4.6.3" })).toBe(done)
        expect(downloadForOffer(done, { version: "4.6.4" })).toEqual({ status: "idle" })
        const failed = { status: "failed" as const, version: "4.6.3" }
        expect(downloadForOffer(failed, { version: "4.6.4" })).toBe(failed)
    })
})
