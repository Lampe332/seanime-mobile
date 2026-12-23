import { describe, expect, it } from "vitest"
import type { NativePlayer_PlaybackInfo } from "@/api/generated/types"
import { endedEarlyText, playerErrorText, playingKind } from "./player-error"

const t = (english: string) => english
const LOADING_FAILED = "Playback error: loading failed"

describe("the player's error text", () => {
    it("never shows mpv's own words", () => {
        expect(playerErrorText(LOADING_FAILED, "saved", t)).toContain("download the episode again")
        expect(playerErrorText(LOADING_FAILED, "file", t)).toContain("moved or deleted")
        expect(playerErrorText("Playback error: unrecognized file format", "stream", t)).toContain("Check your connection")
        expect(playerErrorText(LOADING_FAILED, "mediaServer", t)).toContain("media server did not answer")
        expect(playerErrorText("Playback error: unrecognized file format", "mediaServer", t)).not.toContain("Playback error")
    })
    it("keeps the reasons that already say what to do", () => {
        expect(playerErrorText("timeout waiting for torrent info", "stream", t)).toContain("more seeders")
        expect(playerErrorText("The stream stopped early.", "stream", t)).toBe("The stream stopped early.")
    })
    it("without a connection a stream says that, whatever its reason; a saved episode and a file do not", () => {
        const offline = "No internet connection, so the episodes could not be loaded."
        expect(playerErrorText("The source could not load this episode. Try another server or source.", "stream", t, false)).toBe(offline)
        expect(playerErrorText(LOADING_FAILED, "stream", t, false)).toBe(offline)
        expect(playerErrorText(LOADING_FAILED, "saved", t, false)).toContain("download the episode again")
        expect(playerErrorText(LOADING_FAILED, "file", t, false)).toContain("moved or deleted")
    })
    it("a file that breaks off is no stream", () => {
        expect(endedEarlyText("saved", t)).toContain("file may be incomplete")
        expect(endedEarlyText("stream", t)).toBe("The stream stopped early.")
    })
    it("knows what plays", () => {
        const info = (streamType: string, episode = {}) => ({ streamType, episode }) as unknown as NativePlayer_PlaybackInfo
        expect(playingKind(info("localfile"), true, false)).toBe("saved")
        expect(playingKind(info("localfile"), false, false)).toBe("file")
        expect(playingKind(info("localfile", { _isMediaServerEpisode: true }), false, false)).toBe("mediaServer")
        expect(playingKind(info("torrent"), false, false)).toBe("stream")
        expect(playingKind(null, false, false)).toBe("stream")
    })
})
