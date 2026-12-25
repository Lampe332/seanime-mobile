import { expect, it } from "vitest"
import { retryWaitMs, searchedProviders } from "./handle-torrent-search"

it("asks the chosen source first, then the installed extras, each once", () => {
    const installed = ["a", "b", "c"]
    expect(searchedProviders({ selected: undefined, extras: ["b"], installed })).toBe("")
    expect(searchedProviders({ selected: "a", extras: [], installed })).toBe("a")
    expect(searchedProviders({ selected: "a", extras: ["c", "gone", "a", "b", "c"], installed })).toBe("a,c,b")
})

it("waits longer after each empty search, up to five minutes", () => {
    expect([0, 1, 2, 3, 9].map(retryWaitMs)).toEqual([60_000, 120_000, 300_000, 300_000, 300_000])
})
