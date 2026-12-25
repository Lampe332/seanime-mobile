import { describe, expect, it } from "vitest"
import { afterTabChange } from "./list-import-stage"

describe("the list import's tab change", () => {
    it("lets the read file go while its list could not be loaded", () => {
        expect(afterTabChange("list-not-read")).toEqual({ stage: "choose", dropFile: true })
    })

    it("only switches the kind before a file is read, and stays while reading", () => {
        expect(afterTabChange("choose")).toEqual({ stage: "choose", dropFile: false })
        expect(afterTabChange("reading")).toBeNull()
    })
})
