import { Directory, File, Paths } from "expo-file-system"
import { localPath } from "./subtitle-translation"

let folder: Directory | null = null

/** Keeps a playlist as a file mpv opens and gives its path; those of the app's last run go with the first one */
export function keepPlaylist(name: string, text: string): string {
    if (!folder) {
        const streams = new Directory(Paths.cache, "stream-playlists")
        if (streams.exists) streams.delete()
        streams.create({ intermediates: true, idempotent: true })
        folder = streams
    }
    const file = new File(folder, `${name}.m3u8`)
    file.writeSync(text)
    return localPath(file.uri)
}
