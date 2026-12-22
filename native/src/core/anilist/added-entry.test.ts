import { describe, expect, it } from "vitest"
import { addsToPlanning } from "./added-entry"

const lists = (...ids: number[]) => ({ MediaListCollection: { lists: [{ entries: ids.map(id => ({ media: { id } })) }] } })

describe("addsToPlanning", () => {
    it("is an add when the loaded lists or the title's page do not have it", () => {
        expect(addsToPlanning("PLANNING", 5, undefined, [lists(1, 2), undefined])).toBe(true)
        expect(addsToPlanning("PLANNING", 5, {}, [undefined])).toBe(true)
        expect(addsToPlanning("PLANNING", 5, undefined, [{ lists: [{ entries: [{ mediaId: 5, libraryData: {} }] }] }] as never)).toBe(true)
    })
    it("is an update for a title on a list, another status, or with nothing loaded", () => {
        expect(addsToPlanning("PLANNING", 5, undefined, [lists(1, 5)])).toBe(false)
        expect(addsToPlanning("PLANNING", 5, { listData: { status: "CURRENT" } }, [lists(1)])).toBe(false)
        expect(addsToPlanning("PLANNING", 5, undefined, [{ lists: [{ entries: [{ mediaId: 5 }] }] }])).toBe(false)
        expect(addsToPlanning("CURRENT", 5, undefined, [lists(1)])).toBe(false)
        expect(addsToPlanning("PLANNING", 5, undefined, [undefined])).toBe(false)
    })
})
