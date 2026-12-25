import { expect, it } from "vitest"
import { resumePosition } from "./continuity.hooks"

it("goes on where the episode stopped, unless it is another one, over or past the file's end", () => {
    const at = (currentTime: number) => ({ mediaId: 7, episodeNumber: 3, currentTime, duration: 1200 }) as any
    expect(resumePosition(at(600), 3, 1200)).toBe(600)
    expect(resumePosition(at(1080), 3, 1200)).toBe(1080)
    expect(resumePosition(at(1100), 3, 1200)).toBe(0)
    expect(resumePosition(at(600), 4, 1200)).toBe(0)
    expect(resumePosition(at(600), 3, 500)).toBe(0)
    expect(resumePosition(at(600), 3, undefined)).toBe(0)
    expect(resumePosition(undefined, 3, 1200)).toBe(0)
})
