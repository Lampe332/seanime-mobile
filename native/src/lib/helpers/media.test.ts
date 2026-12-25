import { expect, it } from "vitest"
import type { AL_BaseAnime } from "@/api/generated/types"
import { normalizeDate } from "./date"
import { anilist_getCurrentEpisodes, anilist_getUnwatchedCount } from "./media"

const anime = (episodes?: number, next?: number) => ({ id: 1, episodes, nextAiringEpisode: next === undefined ? undefined : { episode: next } }) as AL_BaseAnime

it("counts the episodes that are out", () => {
    expect([null, anime(12, 5), anime(12, 1), anime(12, 0), anime(12), anime()].map(anilist_getCurrentEpisodes)).toEqual([-1, 4, 0, 12, 12, 0])
})

it("counts what is left to watch", () => {
    expect(anilist_getUnwatchedCount(null, 3)).toBe(false)
    expect(anilist_getUnwatchedCount(anime(12), null)).toBe(12)
    expect(anilist_getUnwatchedCount(anime(12, 5), 6)).toBe(-2)
})

it("normalizeDate keeps the calendar day only", () => {
    const day = new Date(2024, 2, 5)
    expect(normalizeDate("2024-03-05T23:00:00Z")).toEqual(day)
    expect(normalizeDate("2024-3-5")).toEqual(day)
    expect(normalizeDate("soon").getTime()).toBeNaN()
})
