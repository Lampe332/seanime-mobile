import { describe, expect, it } from "vitest"
import { matchedTitleOf, withMatchedTitle } from "./manga-mapping-title"

describe("title of a manual match", () => {
    const id = "eyJ1IjoiL21hbmdhL3Rlc3QifQ=="
    const titles = withMatchedTitle({}, "apk-source", 30, id, "Test Manga")

    it("is the title kept when the match was made", () => {
        expect(matchedTitleOf(titles, "apk-source", 30, id)).toBe("Test Manga")
    })

    it("is null, never the raw id, when no title was kept or the match changed", () => {
        expect(matchedTitleOf({}, "apk-source", 30, id)).toBeNull()
        expect(matchedTitleOf(titles, "apk-source", 30, "other-id")).toBeNull()
        expect(matchedTitleOf(titles, "other-source", 30, id)).toBeNull()
        expect(matchedTitleOf(withMatchedTitle({}, "apk-source", 30, id, "  "), "apk-source", 30, id)).toBeNull()
        expect(matchedTitleOf(titles, null, 30, id)).toBeNull()
    })
})
