import { Directory, File, Paths } from "expo-file-system"
import { localPath } from "./subtitle-translation"

let folder: Directory | null = null

function streamFolder(): Directory {
    if (!folder) {
        const streams = new Directory(Paths.cache, "stream-playlists")
        if (streams.exists) streams.delete()
        streams.create({ intermediates: true, idempotent: true })
        folder = streams
    }
    return folder
}

/** So many streams keep the files they start with; a running one still needs them when the viewer jumps to its start */
const MOST_STARTS = 12
const starts = new Map<string, Directory>()

/** Loads a file a stream starts with, so that mpv reads it from the device, and gives its path */
export async function keepStart(stream: string, name: string, address: string, headers: Record<string, string> | undefined, signal: AbortSignal): Promise<string> {
    const own = starts.get(stream) ?? new Directory(streamFolder(), stream)
    own.create({ intermediates: true, idempotent: true })
    starts.delete(stream)
    starts.set(stream, own)
    for (const [oldest, files] of starts) {
        if (starts.size <= MOST_STARTS) break
        starts.delete(oldest)
        if (files.exists) files.delete()
    }
    const file = await File.downloadFileAsync(address, new File(own, name), { headers, idempotent: true, signal })
    return localPath(file.uri)
}

/** Keeps a playlist as a file mpv opens and gives its path; those of the app's last run go with the first one */
export function keepPlaylist(name: string, text: string): string {
    const file = new File(streamFolder(), `${name}.m3u8`)
    file.writeSync(text)
    return localPath(file.uri)
}
