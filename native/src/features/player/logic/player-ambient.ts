/**
 * Ambient light (4.6.2): the black bars around the picture glow in its colours. "soft" is a calm, dim glow, "vivid" a strong
 * and quick one; how each looks is native (modules/ambient-light AmbientStyle.kt).
 */
export type AmbientLightMode = "off" | "soft" | "vivid"

export const AMBIENT_LIGHTS: readonly AmbientLightMode[] = ["off", "soft", "vivid"]
export const AMBIENT_LIGHT_DEFAULT: AmbientLightMode = "off"

export function ambientLightOf(value: unknown): AmbientLightMode {
    return AMBIENT_LIGHTS.includes(value as AmbientLightMode) ? value as AmbientLightMode : AMBIENT_LIGHT_DEFAULT
}

export type PictureSize = { width: number, height: number }

const int = Math.trunc
const float = Math.fround

/**
 * Where mpv draws a whole picture on its surface: left, top, right, bottom in px. The same steps in the same precision as
 * mpv's video/out/aspect.c (panscan 0), so the light never covers a line of the picture. `alignY` is `video-align-y`.
 */
export function pictureRect(surface: PictureSize, video: PictureSize, alignY: number): [number, number, number, number] {
    let width = surface.width
    let height = int(float(float(float(surface.width) / float(video.width)) * float(video.height)))
    if (height > surface.height || height < video.height) {
        const fitted = int(float(float(float(surface.height) / float(video.height)) * float(video.width)))
        if (fitted <= surface.width) {
            width = fitted
            height = surface.height
        }
    }
    const left = int((surface.width - width) / 2)
    const top = int(float(float((surface.height - height) * float(float(alignY) + 1)) / 2))
    return [left, top, left + width, top + height]
}
