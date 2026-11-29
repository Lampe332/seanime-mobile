import { mpvShaderPath } from "./player-anime4k"

/*
 * Text subtitles (SRT, WebVTT and the default style of ASS) are drawn with the app's own font. mpv's default
 * "sans-serif" lets fontconfig pick a phone font, and some phones' picks draw a source's no-break spaces with no
 * width ("thatamerehumanlikeyou"). Noto Sans (OFL, assets/fonts/subtitles) has real glyphs for every space;
 * characters it lacks (Japanese, Korean, Chinese, Arabic) still fall back through fontconfig to /system/fonts.
 * An ASS file's own styles name their fonts and stay as they are: sub-font only sets the default style.
 */
export const SUBTITLE_FONT_FAMILY = "Noto Sans"
export const SUBTITLE_FONT_FILE = "NotoSans-Regular.ttf"

/**
 * The mpv options that point libass at the folder holding the bundled font and make it the default subtitle font.
 * Set with the open options, before the file and its subtitle tracks load. Empty when the folder is not a local path:
 * mpv then keeps its default font.
 */
export function subtitleFontOptions(folderUri: string | null | undefined): [string, string][] {
    const path = mpvShaderPath(folderUri)
    if (!path) return []
    return [["sub-fonts-dir", path.replace(/\/+$/, "") || "/"], ["sub-font", SUBTITLE_FONT_FAMILY]]
}
