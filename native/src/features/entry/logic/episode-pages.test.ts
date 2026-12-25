import { describe, expect, it } from "vitest"
import { episodeTitleText, firstOpenPage, pageRange } from "./episode-row"

const de = (_en: string, text: string) => text
const numbers = Array.from({ length: 60 }, (_, i) => i + 1)

describe("the pages of a long episode list", () => {
    it("opens on the page of the next unwatched episode", () => {
        expect(firstOpenPage(numbers, 0, 24)).toBe(1)
        expect(firstOpenPage(numbers, 23, 24)).toBe(1)
        expect(firstOpenPage(numbers, 24, 24)).toBe(2)
        expect(firstOpenPage(numbers, 60, 24)).toBe(1)
    })
    it("names a page by its episodes", () => {
        expect(pageRange(numbers, 2, 24)).toBe("25–48")
        expect(pageRange(numbers, 3, 24)).toBe("49–60")
        expect(pageRange(numbers.slice(0, 25), 2, 24)).toBe("25")
    })
})

describe("episodeTitleText", () => {
    it("says Folge in German and leaves other titles alone", () => {
        expect(episodeTitleText(de, "Episode 8")).toBe("Folge 8")
        expect(episodeTitleText(de, "Episode of Bardock")).toBe("Episode of Bardock")
        expect(episodeTitleText(en => en, "Episode 8")).toBe("Episode 8")
    })
})
