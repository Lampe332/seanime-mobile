/**
 * How the built-in player decodes video (mpv "hwdec", handed to ExpoMpvView).
 * "auto" lets expo-mpv pick (patches/expo-mpv: MediaTek phones get the copying path, others the direct one).
 * "compatible" copies each decoded picture into memory before drawing it: fixes a black or garbled picture on GPUs whose
 * direct path breaks (reported on a MediaTek/Mali phone), at a little more battery. "software" skips the hardware decoder.
 */
export type VideoDecoding = "auto" | "compatible" | "software"

export const VIDEO_DECODINGS: readonly VideoDecoding[] = ["auto", "compatible", "software"]
export const VIDEO_DECODING_DEFAULT: VideoDecoding = "auto"

export function videoDecodingOf(value: unknown): VideoDecoding {
    return VIDEO_DECODINGS.includes(value as VideoDecoding) ? value as VideoDecoding : VIDEO_DECODING_DEFAULT
}

/** The mpv hwdec value for a mode */
export function mpvHwdec(mode: VideoDecoding): string {
    if (mode === "compatible") return "mediacodec-copy"
    if (mode === "software") return "no"
    return "auto"
}
