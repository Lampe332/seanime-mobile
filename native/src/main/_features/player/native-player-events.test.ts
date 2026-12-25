import type { NativePlayer_PlaybackInfo } from "@/api/types"
import { nativePlayer_initialState, type NativePlayerState } from "@/main/_features/native-player/native-player.atoms"
import { errorReason, startsFresh, stateAfter } from "@/main/_features/player/native-player-events"
import { describe, expect, it } from "vitest"

const info = { id: "1", streamType: "torrent" } as NativePlayer_PlaybackInfo
const playing: NativePlayerState = { active: true, playbackInfo: info, playbackError: null, loadingState: null }

describe("stateAfter", () => {
    it("waits for an announced stream without the old one", () => {
        expect(stateAfter({ ...playing, playbackError: "old" }, { type: "open-and-await", payload: "Loading" }))
            .toMatchObject({ active: true, playbackInfo: null, playbackError: null, loadingState: expect.any(String) })
    })
    it("goes away when the stream was called off", () => {
        expect(stateAfter(playing, { type: "abort-open", payload: "" })).toBeNull()
        expect(stateAfter(playing, { type: "abort-open" })).toBeNull()
    })
    it("shows why a stream did not come, but only in an open player", () => {
        expect(stateAfter(playing, { type: "abort-open", payload: "no peers" }))
            .toEqual({ active: true, playbackInfo: null, playbackError: "no peers", loadingState: null })
        expect(stateAfter(nativePlayer_initialState, { type: "abort-open", payload: "no peers" })).toBe(nativePlayer_initialState)
    })
    it("plays what the core sends", () => {
        expect(stateAfter({ ...nativePlayer_initialState, loadingState: "Loading" }, { type: "watch", payload: info })).toEqual(playing)
    })
    it("keeps the picture under an error", () => {
        expect(stateAfter(playing, { type: "error", payload: { error: "broken" } })).toEqual({ ...playing, playbackError: "broken" })
    })
})

describe("startsFresh", () => {
    it("is fresh when closed or failed, else goes on", () => {
        expect(startsFresh(nativePlayer_initialState)).toBe(true)
        expect(startsFresh({ ...playing, playbackError: "broken" })).toBe(true)
        expect(startsFresh(playing)).toBe(false)
    })
})

describe("errorReason", () => {
    it("is always a text", () => {
        expect(errorReason({ error: "broken" })).toBe("broken")
        expect(errorReason(null)).toBe("")
    })
})
