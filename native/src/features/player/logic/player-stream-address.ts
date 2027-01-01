import { attributesOf, isMasterPlaylist, resolveAddress } from "@/core/offline/hls"

type Variant = { line: string, address: string, attributes: Record<string, string> }

/** The tracks of these groups, as the player names them: the same track of two groups is one and the same here */
const trackNames = (media: Record<string, string>[]) => new Set(media.map(track => `${track.TYPE}|${track.LANGUAGE ?? ""}|${track.NAME ?? ""}`))

/**
 * The master playlist with only the stream mpv plays of it: the one with the highest BANDWIDTH (mpv's hls-bitrate=max),
 * the first among equals, and the tracks of its groups. ffmpeg opens every stream and track a master names, one after
 * the other, before mpv picks. All addresses become absolute, so the text can be opened from anywhere. null: not a
 * master, or another stream brings a sound or subtitle track of its own, which the player's menus would lose.
 */
export function playedPlaylist(text: string, base: string): string | null {
    if (!/^\uFEFF?#EXTM3U/.test(text) || !isMasterPlaylist(text)) return null
    const absolute = (line: string) => line.replace(/([:,]URI=")([^"]*)"/, (_, name: string, address: string) => `${name}${resolveAddress(base, address)}"`)
    const head: string[] = []
    const media: { line: string, attributes: Record<string, string> }[] = []
    const variants: Variant[] = []
    let pending: string | null = null
    for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/).map(each => each.trim())) {
        if (line.startsWith("#EXT-X-STREAM-INF:")) pending = line
        else if (line.startsWith("#EXT-X-MEDIA:")) media.push({ line: absolute(line), attributes: attributesOf(line.slice("#EXT-X-MEDIA:".length)) })
        else if (line.startsWith("#EXT-X-I-FRAME-STREAM-INF:")) continue
        else if (line.startsWith("#")) head.push(absolute(line))
        else if (line && pending) {
            variants.push({ line: pending, address: resolveAddress(base, line), attributes: attributesOf(pending.slice("#EXT-X-STREAM-INF:".length)) })
            pending = null
        }
    }
    const rate = ({ attributes }: Variant) => Number(attributes.BANDWIDTH) || 0
    const played = variants.reduce<Variant | null>((best, variant) => best && rate(best) >= rate(variant) ? best : variant, null)
    if (!played) return null
    const tracks = media.filter(({ attributes }) => attributes.TYPE !== "CLOSED-CAPTIONS")
    const kept = tracks.filter(({ attributes }) => !!attributes["GROUP-ID"] && played.attributes[attributes.TYPE ?? ""] === attributes["GROUP-ID"])
    const keptNames = trackNames(kept.map(track => track.attributes))
    if ([...trackNames(tracks.map(track => track.attributes))].some(name => !keptNames.has(name))) return null
    return [...head, ...kept.map(track => track.line), played.line, played.address, ""].join("\n")
}

/**
 * A playlist as an address mpv opens without asking anyone. ffmpeg reads the text only as Base64 and stops at its "=",
 * so there has to be one; mpv takes a playlist only by the ending of its address.
 */
export function playlistAddress(text: string): string {
    const bytes = new TextEncoder().encode(text)
    if (bytes.length % 3 === 0) return playlistAddress(`${text}\n`)
    return `data:application/vnd.apple.mpegurl;base64,${btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""))}.m3u8`
}

const KEPT_MS = 5 * 60_000
const GIVE_UP_MS = 8000

/** The address of each stream asked for lately; signed ones run out, so none is kept for long */
const openings = new Map<string, { at: number, address: Promise<string> }>()
/** Hosts whose streams open as they are: their playlists name no other streams, or a shortened one did not play */
const asWritten = new Set<string>()

const hostOf = (url: string) => /^https?:\/\/([^/?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? ""

/** From now on the streams of this host open as they are */
export const openAsWritten = (url: string) => void asWritten.add(hostOf(url))

/** The address mpv opens for a stream: its master playlist shortened (playedPlaylist), else the stream's own. Never fails */
export function streamAddress(url: string, headers: Record<string, string> | undefined, now = Date.now()): Promise<string> {
    if (!/^https?:.*\.m3u8/i.test(url) || asWritten.has(hostOf(url))) return Promise.resolve(url)
    for (const [key, { at }] of openings) if (now - at > KEPT_MS) openings.delete(key)
    const known = openings.get(url)
    if (known) return known.address
    const address = shortened(url, headers).catch(() => url)
    openings.set(url, { at: now, address })
    return address
}

async function shortened(url: string, headers: Record<string, string> | undefined): Promise<string> {
    const patience = new AbortController()
    const timer = setTimeout(() => patience.abort(), GIVE_UP_MS)
    try {
        const answer = await fetch(url, { headers, credentials: "omit", signal: patience.signal })
        // a cookie of the master counts for its streams too, only ffmpeg's own request can hand it on
        if (!answer.ok || answer.headers.has("set-cookie")) return url
        const text = await answer.text()
        if (!isMasterPlaylist(text)) openAsWritten(url)
        const played = playedPlaylist(text, answer.url || url)
        return played ? playlistAddress(played) : url
    } finally {
        clearTimeout(timer)
    }
}
