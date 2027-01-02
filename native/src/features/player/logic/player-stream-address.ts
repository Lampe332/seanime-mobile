import { attributesOf, chooseVariant, isMasterPlaylist, readMaster, resolveAddress } from "@/core/offline/hls"
import { keepPlaylist, keepStart } from "./player-stream-files"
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

type HlsVariant = ReturnType<typeof readMaster>["variants"][number]

/** The streams of a master as a download reads them; none for one that a download refuses but mpv may still play */
function variantsOf(text: string, base: string): HlsVariant[] {
    try {
        return readMaster(text, base).variants
    } catch {
        return []
    }
}

/** The stream for the wanted height by the rules of a download; without a wish (0) the one with the highest BANDWIDTH, as mpv's hls-bitrate=max */
const variantFor = (variants: HlsVariant[], height: number): HlsVariant | null => height ? chooseVariant(variants, `${height}p`)
    : variants.reduce<HlsVariant | null>((best, variant) => best && best.bandwidth >= variant.bandwidth ? best : variant, null)

/**
 * The master playlist with only the stream that plays of it: the one for the wanted height (variantFor), the first among
 * equals, and the tracks of its groups. ffmpeg opens every stream and track a master names, one after the other, before
 * mpv picks. All addresses become absolute, so the text can be opened from anywhere. null: not a master, or another
 * stream brings a sound or subtitle track of its own, which the player's menus would lose (see hlsBitrate).
 */
export function playedPlaylist(text: string, base: string, height = 0): string | null {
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
    const wanted = variantFor(variantsOf(text, base), height)
    const played = variants.find(variant => wanted?.url === variant.address && wanted.bandwidth === rate(variant))
        ?? variants.reduce<Variant | null>((best, variant) => best && rate(best) >= rate(variant) ? best : variant, null)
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

const FILE_TYPES = /\.(ts|aac|ac3|ec3|mp3|m4a|m4s|m4v|mp4|cmfa|cmfv|vtt|webvtt)(?:[?#]|$)/i

/**
 * What ffmpeg reads of a finished playlist (wholePlaylist) before it hands out anything: the start section and the first
 * segment. `segment` is false where that one is left out. Each address comes with the file name ffmpeg accepts it by.
 * Nothing for an encrypted stream or one cut out of a single file: there the address alone does not say what is read.
 */
export function startFiles(playlist: string, segment: boolean): { address: string, file: string }[] {
    const lines = playlist.split("\n")
    const first = lines.findIndex(line => line && !line.startsWith("#"))
    const head = lines.slice(0, first + 1)
    if (first < 0 || !lines.slice(first + 1).some(line => line && !line.startsWith("#"))
        || head.some(line => /^#EXT-X-KEY:(?!.*METHOD=NONE)|^#EXT-X-BYTERANGE|^#EXT-X-MAP:.*BYTERANGE=/.test(line))) return []
    const section = head.map(line => /^#EXT-X-MAP:.*URI="(https?:[^"]+)"/i.exec(line)?.[1]).find(Boolean)
    const files = section ? [{ address: section, file: "start.mp4" }] : []
    const type = section ? "m4s" : FILE_TYPES.exec(lines[first]!)?.[1]?.toLowerCase() ?? "ts"
    return segment && /^https?:/i.test(lines[first]!) ? [...files, { address: lines[first]!, file: `first.${type}` }] : files
}

/** The playlist with these start files read from the device */
export function withStartFiles(playlist: string, files: Map<string, string>): string {
    const open = new Map(files)
    const taken = (address: string) => {
        const path = open.get(address)
        // only where it starts: a stream that comes back to the same section later reads it from the web as before
        open.delete(address)
        return path ?? address
    }
    return playlist.split("\n").map(line => !line.startsWith("#") ? taken(line)
        : line.startsWith("#EXT-X-MAP:") ? line.replace(ADDRESS_ATTRIBUTE, (_, name: string, address: string) => `${name}${taken(address)}"`) : line).join("\n")
}

/** ffmpeg opens every playlist over a connection of its own, one after the other; of more than this the rest stays at its address */
const MOST_PLAYLISTS = 20

/** A shortened master with the playlists it names kept as files too; one that can't be kept stays at its address */
async function withPlaylistsKept(master: string, keep: (address: string, index: number, track: boolean) => Promise<string>): Promise<string> {
    const named = [...master.matchAll(/^#EXT-X-MEDIA:.*[:,]URI="([^"]+)"|^([^#\s]\S*)/gm)].map(([, track, stream]) => track ?? stream!)
    const tracks = new Set([...master.matchAll(/^#EXT-X-MEDIA:.*[:,]URI="([^"]+)"/gm)].map(([, track]) => track!))
    const files = new Map(await Promise.all([...new Set(named)].slice(0, MOST_PLAYLISTS)
        .map(async (address, index): Promise<[string, string]> => [address, await keep(address, index, tracks.has(address)).catch(() => address)])))
    return master.split("\n").map(line => {
        if (line.startsWith("#EXT-X-MEDIA:")) return line.replace(ADDRESS_ATTRIBUTE, (_, name: string, address: string) => `${name}${files.get(address) ?? address}"`)
        return files.get(line) ?? line
    }).join("\n")
}

/** As long as the core keeps a source (SOURCES_KEEP_MS): the next episode's is read up to nine minutes before its start */
const KEPT_MS = 10 * 60_000
const GIVE_UP_MS = 8000

/** The address of each stream asked for lately, by the wanted height; signed ones run out, so none is kept for long */
const openings = new Map<string, { at: number, address: Promise<string>, hurry: () => void }>()
const openingKey = (url: string, height: number) => `${height}|${url}`
/** Hosts whose streams open as they are: a kept playlist did not play (true), or they are live and have no master to read (false) */
const asWritten = new Map<string, boolean>()

/** The master playlists read so far. Their heights stay known, an episode plays longer than its address is kept */
const masters = new Map<string, { at: number, text: string, base: string, variants: HlsVariant[], heights: number[] }>()
const heightWatchers = new Set<() => void>()

/** The heights a stream really has, the highest first; undefined until its master playlist was read or when it names none */
export const streamHeights = (url: string): number[] | undefined => masters.get(url)?.heights

/** Tells when the heights of another stream are known */
export function watchStreamHeights(listener: () => void): () => void {
    heightWatchers.add(listener)
    return () => void heightWatchers.delete(listener)
}

/** mpv's hls-bitrate for a stream it opens at its own address: there mpv picks, so the wanted height reaches it as a data rate */
export const hlsBitrate = (url: string, height: number): string =>
    String((height && variantFor(masters.get(url)?.variants ?? [], height)?.bandwidth) || "max")

const hostOf = (url: string) => /^https?:\/\/([^/?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? ""

/** From now on the streams of this host open as they are */
export const openAsWritten = (url: string) => void asWritten.set(hostOf(url), true)

/** The player waits for this stream: what it starts with is loaded no further, mpv reads the rest itself */
export const hurryStream = (url: string, height = 0) => openings.get(openingKey(url, height))?.hurry()

/**
 * What mpv opens for a stream: its playlists, read ahead and kept as files, the master shortened to what plays
 * (playedPlaylist), with what every track starts with (startFiles): ffmpeg gets those one after the other, each over a
 * new connection. Else the stream's own address. Never fails.
 * `type`: what the source says it is, for an address that does not show it; the player asks for it after the page did.
 * `height`: the wanted one, 0 without a wish. `picture`: also the first segment of the picture, a few MB, for a stream
 * that is sure to play next
 */
export function streamAddress(url: string, headers: Record<string, string> | undefined, type?: string, height = 0, now = Date.now(), picture = false): Promise<string> {
    const written = asWritten.get(hostOf(url))
    if (!/^https?:/i.test(url) || written === false || (written && !height)) return Promise.resolve(url)
    for (const [key, { at }] of openings) if (now - at > KEPT_MS) openings.delete(key)
    const known = openings.get(openingKey(url, height))
    if (known) return written ? known.address.then(() => url) : known.address
    if (type !== "m3u8" && !/\.m3u8/i.test(url) && !masters.has(url)) return Promise.resolve(url)
    // the height it turned out to have is asked for next, by its name in the list of qualities
    const rush = new AbortController()
    const hurry = () => rush.abort()
    const address = keptAsFiles(url, headers, height, now, picture, rush, real => {
        const key = openingKey(url, real)
        if (!openings.has(key)) openings.set(key, { at: now, address, hurry })
    }).catch(() => url)
    openings.set(openingKey(url, height), { at: now, address, hurry })
    return written ? address.then(() => url) : address
}

async function keptAsFiles(url: string, headers: Record<string, string> | undefined, height: number, now: number, picture: boolean, rush: AbortController, onHeight: (real: number) => void): Promise<string> {
    const patience = new AbortController()
    const timer = setTimeout(() => {
        patience.abort()
        rush.abort()
    }, GIVE_UP_MS)
    const name = hashText(openingKey(url, height))
    const read = async (address: string) => {
        const answer = await fetch(address, { headers, credentials: "omit", signal: patience.signal })
        if (!answer.ok) throw new Error(`playlist not kept: ${answer.status}`)
        // a cookie counts for the segments too, only ffmpeg's own request can hand it on
        return { text: await answer.text(), base: answer.url || address, cookie: answer.headers.has("set-cookie") }
    }
    const rushed = new Promise<void>(resolve => rush.signal.addEventListener("abort", () => resolve()))
    const keep = async (file: string, whole: string, segment: boolean) => {
        const files = new Map<string, string>()
        const loads = rush.signal.aborted ? [] : startFiles(whole, segment).map(start =>
            keepStart(name, `${file}-${start.file}`, start.address, headers, rush.signal).then(path => void files.set(start.address, path), () => {}))
        if (loads.length) await Promise.race([Promise.all(loads), rushed])
        return keepPlaylist(file, files.size ? withStartFiles(whole, files) : whole)
    }
    try {
        // another height of a stream read a moment ago needs its master no second time
        const last = masters.get(url)
        const { text, base, cookie } = await (last && now - last.at <= KEPT_MS ? { ...last, cookie: false } : read(url))
        if (!isMasterPlaylist(text)) {
            if (cookie) return url
            const whole = wholePlaylist(text, base)
            if (!whole) asWritten.set(hostOf(url), false)
            return whole ? await keep(name, whole, picture) : url
        }
        const variants = variantsOf(text, base)
        const heights = [...new Set(variants.map(variant => variant.height).filter(each => each > 0))].sort((a, b) => b - a)
        onHeight(variantFor(variants, height)?.height ?? 0)
        // one that set a cookie is asked for again, so that is seen each time
        masters.set(url, { at: cookie ? -Infinity : last?.text === text ? last.at : now, text, base, variants, heights })
        if (heights.length && !last) heightWatchers.forEach(listener => listener())
        const played = cookie || asWritten.has(hostOf(url)) ? null : playedPlaylist(text, base, height)
        if (!played) return url
        return keepPlaylist(name, await withPlaylistsKept(played, async (address, index, track) => {
            const part = await read(address)
            const whole = part.cookie ? null : wholePlaylist(part.text, part.base)
            return whole ? keep(`${name}-${index}`, whole, track || picture) : address
        }))
    } finally {
        clearTimeout(timer)
    }
}
