import { describe, expect, it } from "vitest"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { SUBTITLE_FONT_FAMILY, SUBTITLE_FONT_FILE, subtitleFontOptions } from "./player-subtitle-font"

describe("subtitleFontOptions", () => {
    it("points libass at the font folder and makes the bundled font the default", () => {
        expect(subtitleFontOptions("file:///data/user/0/app/files/subtitle-fonts/")).toEqual([
            ["sub-fonts-dir", "/data/user/0/app/files/subtitle-fonts"],
            ["sub-font", "Noto Sans"],
        ])
    })

    it("decodes an escaped path", () => {
        expect(subtitleFontOptions("file:///data/my%20app/subtitle-fonts")[0]).toEqual(["sub-fonts-dir", "/data/my app/subtitle-fonts"])
    })

    it("keeps mpv's default font when there is no local folder", () => {
        expect(subtitleFontOptions(null)).toEqual([])
        expect(subtitleFontOptions("")).toEqual([])
        expect(subtitleFontOptions("https://example.com/fonts/")).toEqual([])
        expect(subtitleFontOptions("file://relative/fonts")).toEqual([])
    })

    it("ships the font file and its licence", () => {
        const folder = join(__dirname, "../../../../assets/fonts/subtitles")
        expect(existsSync(join(folder, SUBTITLE_FONT_FILE))).toBe(true)
        expect(existsSync(join(folder, "OFL.txt"))).toBe(true)
        expect(SUBTITLE_FONT_FAMILY).toBe("Noto Sans")
    })
})
