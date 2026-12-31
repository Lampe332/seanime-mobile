import { describe, expect, it, vi } from "vitest"
import { startTimesAfter, startTimesLine } from "./player-start-times"

vi.mock("@/lib/helpers/debug", () => ({ logger: () => ({ info: () => {} }) }))

const waiting = { id: "a", address: true, handed: false, opened: false, picture: false }

describe("player start times", () => {
    it("counts from the address, each step at the moment it was first seen", () => {
        let times = startTimesAfter(null, { ...waiting, address: false }, 50)
        expect(times).toBeNull()
        times = startTimesAfter(times, waiting, 100)
        times = startTimesAfter(times, { ...waiting, handed: true }, 130)
        times = startTimesAfter(times, { ...waiting, handed: true, opened: true }, 900)
        times = startTimesAfter(times, { ...waiting, handed: true, opened: true, picture: true }, 1200)
        expect(startTimesLine(times!, 1200)).toBe("ms since the address: handed to mpv 30, file opened 800, first picture 1100")
    })

    it("starts over with the next playback", () => {
        const first = startTimesAfter(null, { ...waiting, handed: true, opened: true }, 100)
        expect(startTimesAfter(first, { ...waiting, id: "b" }, 500)).toEqual({ id: "b", address: 500 })
        expect(startTimesAfter(first, { ...waiting, id: undefined }, 500)).toBeNull()
    })

    it("never writes the playback id, which holds the address", () => {
        const id = "https://host.example/file.m3u8?token=secret#0"
        expect(startTimesLine(startTimesAfter(null, { ...waiting, id }, 0)!, 10)).not.toContain("secret")
    })
})
