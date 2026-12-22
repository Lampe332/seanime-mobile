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

/**
 * How the built-in player draws the decoded picture (ExpoMpvView "videoOutput", patches/expo-mpv VideoOutput.kt).
 * "standard" is mpv's vo=gpu. The others are for phones whose picture stays black with every kind of decoding (reported
 * on a Redmi Note 8 Pro, Mali-G76): "simple" draws straight to the screen, without the framebuffer passes in between, so
 * Anime4K has no effect; "next" is mpv's newer renderer (vo=gpu-next).
 */
export type VideoOutput = "standard" | "simple" | "next"

export const VIDEO_OUTPUTS: readonly VideoOutput[] = ["standard", "simple", "next"]
export const VIDEO_OUTPUT_DEFAULT: VideoOutput = "standard"

export function videoOutputOf(value: unknown): VideoOutput {
    return VIDEO_OUTPUTS.includes(value as VideoOutput) ? value as VideoOutput : VIDEO_OUTPUT_DEFAULT
}
