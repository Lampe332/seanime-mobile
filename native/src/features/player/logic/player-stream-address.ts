import { attributesOf, isMasterPlaylist, resolveAddress } from "@/core/offline/hls"
import { keepPlaylist } from "./player-stream-files"
import { hashText } from "./subtitle-translation"

type Variant = { line: string, address: string, attributes: Record<string, string> }

/** A whole address of the web; a playlist that names anything else (a file of the device) is not kept */
function webAddress(base: string, reference: string): string {
    const address = resolveAddress(base, reference)
    if (!/^(https?|data):/i.test(address)) throw new Error("the playlist names no address of the web")
    return address
}

const ADDRESS_ATTRIBUTE = /([:,]URI=")([^"]*)"/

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
    const absolute = (line: string) => line.replace(ADDRESS_ATTRIBUTE, (_, name: string, address: string) => `${name}${webAddress(base, address)}"`)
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
            variants.push({ line: pending, address: webAddress(base, line), attributes: attributesOf(pending.slice("#EXT-X-STREAM-INF:".length)) })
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

/** A finished playlist of segments with every address whole, so it can be opened from a file; null for a live one */
export function wholePlaylist(text: string, base: string): string | null {
    if (!/^\uFEFF?#EXTM3U/.test(text) || isMasterPlaylist(text) || !/^#EXT-X-ENDLIST/m.test(text)) return null
    return text.replace(/^\uFEFF/, "").split(/\r?\n/).map(line => {
        if (line.startsWith("#")) return line.replace(ADDRESS_ATTRIBUTE, (_, name: string, address: string) => `${name}${webAddress(base, address)}"`)
        return line.trim() && webAddress(base, line.trim())
    }).join("\n")
}

/** ffmpeg opens every playlist over a connection of its own; of more than this the rest stays at its address */
const MOST_PLAYLISTS = 6

/** A shortened master with the playlists it names kept as files too; one that can't be kept stays at its address */
async function withPlaylistsKept(master: string, keep: (address: string, index: number) => Promise<string>): Promise<string> {
    const named = [...master.matchAll(/^#EXT-X-MEDIA:.*[:,]URI="([^"]+)"|^([^#\s]\S*)/gm)].map(([, track, stream]) => track ?? stream!)
    const files = new Map(await Promise.all([...new Set(named)].slice(0, MOST_PLAYLISTS)
        .map(async (address, index): Promise<[string, string]> => [address, await keep(address, index).catch(() => address)])))
    return master.split("\n").map(line => {
        if (line.startsWith("#EXT-X-MEDIA:")) return line.replace(ADDRESS_ATTRIBUTE, (_, name: string, address: string) => `${name}${files.get(address) ?? address}"`)
        return files.get(line) ?? line
    }).join("\n")
}

/** As long as the core keeps a source (SOURCES_KEEP_MS): the next episode's is read up to nine minutes before its start */
const KEPT_MS = 10 * 60_000
const GIVE_UP_MS = 8000

/** The address of each stream asked for lately; signed ones run out, so none is kept for long */
const openings = new Map<string, { at: number, address: Promise<string> }>()
/** Hosts whose streams open as they are: live ones, or a kept playlist did not play */
const asWritten = new Set<string>()

const hostOf = (url: string) => /^https?:\/\/([^/?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? ""

/** From now on the streams of this host open as they are */
export const openAsWritten = (url: string) => void asWritten.add(hostOf(url))

/**
 * What mpv opens for a stream: its playlists, read ahead and kept as files, the master shortened to what plays
 * (playedPlaylist). So mpv's first request is the first segment; else the stream's own address. Never fails.
 * `type`: what the source says it is, for an address that does not show it; the player asks for it after the page did
 */
export function streamAddress(url: string, headers: Record<string, string> | undefined, type?: string, now = Date.now()): Promise<string> {
    if (!/^https?:/i.test(url) || asWritten.has(hostOf(url))) return Promise.resolve(url)
    for (const [key, { at }] of openings) if (now - at > KEPT_MS) openings.delete(key)
    const known = openings.get(url)
    if (known) return known.address
    if (type !== "m3u8" && !/\.m3u8/i.test(url)) return Promise.resolve(url)
    const address = keptAsFiles(url, headers).catch(() => url)
    openings.set(url, { at: now, address })
    return address
}

async function keptAsFiles(url: string, headers: Record<string, string> | undefined): Promise<string> {
    const patience = new AbortController()
    const timer = setTimeout(() => patience.abort(), GIVE_UP_MS)
    const name = hashText(url)
    const read = async (address: string) => {
        const answer = await fetch(address, { headers, credentials: "omit", signal: patience.signal })
        // a cookie counts for the segments too, only ffmpeg's own request can hand it on
        if (!answer.ok || answer.headers.has("set-cookie")) throw new Error(`playlist not kept: ${answer.status}`)
        return { text: await answer.text(), base: answer.url || address }
    }
    try {
        const { text, base } = await read(url)
        if (!isMasterPlaylist(text)) {
            const whole = wholePlaylist(text, base)
            if (!whole) openAsWritten(url)
            return whole ? keepPlaylist(name, whole) : url
        }
        const played = playedPlaylist(text, base)
        if (!played) return url
        return keepPlaylist(name, await withPlaylistsKept(played, async (address, index) => {
            const part = await read(address)
            const whole = wholePlaylist(part.text, part.base)
            return whole ? keepPlaylist(`${name}-${index}`, whole) : address
        }))
    } finally {
        clearTimeout(timer)
    }
}
