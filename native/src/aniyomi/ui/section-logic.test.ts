import { describe, expect, it } from "vitest"

import { HostExtensionsSection } from "../absent"
import { confirmBody, formatFingerprint, hostOf, previewProblem, repoActions, repoAddress, saveBody, sectionShown, switchStep } from "./section-logic"

const t = (en: string) => en

describe("the switch", () => {
    it("warns on the first turn-on only", () => {
        expect(switchStep(true, false)).toEqual({ kind: "warn" })
        expect(confirmBody()).toEqual({ enabled: true, acknowledged: true })
        expect(switchStep(true, true)).toEqual({ kind: "set", body: { enabled: true, acknowledged: true } })
    })

    it("turns off without a warning", () => {
        expect(switchStep(false, false)).toEqual({ kind: "set", body: { enabled: false } })
        expect(switchStep(false, true)).toEqual({ kind: "set", body: { enabled: false } })
    })
})

describe("adding a repo", () => {
    it("saves with the fingerprint the preview showed", () => {
        const preview = { id: "r1", url: "https://repo.test/index.min.json", format: "legacy" as const, name: "Repo", fingerprint: "ab12cd34", count: 3 }
        expect(saveBody(preview)).toEqual({ url: "https://repo.test/index.min.json", fingerprint: "ab12cd34" })
    })

    it("names the answers it knows and leaves the rest to the toast", () => {
        expect(previewProblem(409, t)).toMatch(/already/)
        expect(previewProblem(422, t)).toMatch(/No repo/)
        expect(previewProblem(500, t)).toBeUndefined()
        expect(previewProblem(undefined, t)).toBeUndefined()
    })

    it("shows the key in groups and the address by its host", () => {
        expect(formatFingerprint("ab:12:cd:34:ef")).toBe("AB12 CD34 EF")
        expect(hostOf("https://repo.test/path/index.min.json")).toBe("repo.test")
        expect(hostOf("not an address")).toBe("not an address")
    })
})

describe("the repo list", () => {
    it("gives a blocked repo both buttons, any other only remove", () => {
        expect(repoActions({ blocked: true })).toEqual(["retrust", "remove"])
        expect(repoActions({ blocked: false })).toEqual(["remove"])
    })

    it("trusts again at the address the repo was added with", () => {
        expect(repoAddress({ baseUrl: "https://repo.test", format: "legacy" })).toBe("https://repo.test/index.min.json")
    })
})

describe("without a host", () => {
    it("shows no section", () => {
        expect(sectionShown(undefined)).toBe(false)
        expect(sectionShown({ available: false, enabled: false, acknowledged: false })).toBe(false)
        expect(sectionShown({ available: true, enabled: false, acknowledged: false })).toBe(true)
        expect(HostExtensionsSection({ className: "w-full" })).toBeNull()
    })
})
