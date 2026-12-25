import { describe, expect, it } from "vitest"
import { mpvHwdec, VIDEO_DECODINGS, VIDEO_OUTPUT_DEFAULT, VIDEO_OUTPUTS, videoDecodingOf, videoOutputOf } from "./player-decoding"

describe("video decoding", () => {
    it("gives mpv the hwdec of each mode", () => {
        expect(VIDEO_DECODINGS.map(mpvHwdec)).toEqual(["auto", "mediacodec-copy", "no"])
    })

    it("falls back to auto for anything unknown", () => {
        expect([undefined, null, "", "mediacodec", 1].map(videoDecodingOf)).toEqual(Array(5).fill("auto"))
    })
})

describe("video output", () => {
    it("is the standard one unless the user picked another", () => {
        expect(VIDEO_OUTPUT_DEFAULT).toBe("standard")
        expect([undefined, null, "", "gpu-next", 1].map(videoOutputOf)).toEqual(Array(5).fill("standard"))
    })

    it("keeps every stored choice", () => {
        expect(VIDEO_OUTPUTS.map(videoOutputOf)).toEqual(["standard", "simple", "next"])
    })
})
