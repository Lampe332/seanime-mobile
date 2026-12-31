import { Asset } from "expo-asset"
import { Directory, File, Paths } from "expo-file-system"
import { SUBTITLE_FONT_FILE, subtitleFontOptions } from "./player-subtitle-font"

/*
 * The bundled subtitle font (Metro asset). expo-asset copies it into the cache folder's root, which holds every other
 * cached file too, so it is copied once more into a folder of its own: sub-fonts-dir makes libass scan the whole folder.
 */
const FONT_MODULE: number = require("../../../../assets/fonts/subtitles/NotoSans-Regular.ttf")

async function subtitleFontFolder(): Promise<string> {
    const asset = await Asset.fromModule(FONT_MODULE).downloadAsync()
    if (!asset.localUri) throw new Error("subtitle font not available")
    const source = new File(asset.localUri)
    const folder = new Directory(Paths.document, "subtitle-fonts")
    folder.create({ intermediates: true, idempotent: true })
    const target = new File(folder, SUBTITLE_FONT_FILE)
    if (!target.exists || target.size !== source.size) await source.copy(target, { overwrite: true })
    return folder.uri
}

// asked for by the app's idle preparation and by a player at the same time: one copy, never two into the same file
let running: Promise<string> | null = null

/** The open options for the bundled subtitle font. Never rejects: without the font mpv keeps its default one. */
export async function subtitleFontOpenOptions(): Promise<[string, string][]> {
    try {
        running ??= subtitleFontFolder().finally(() => {
            running = null
        })
        return subtitleFontOptions(await running)
    } catch {
        return []
    }
}
