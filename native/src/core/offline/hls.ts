// geschrieben nach: RFC 8216 (HTTP Live Streaming: §4.2 Attribut-Listen, §4.3.2.2 EXT-X-BYTERANGE, §4.3.2.4 EXT-X-KEY, §4.3.2.5 EXT-X-MAP, §4.3.3.2 EXT-X-MEDIA-SEQUENCE, §4.3.4.1 EXT-X-MEDIA, §4.3.4.2 EXT-X-STREAM-INF, §5.2 IV aus der Sequenznummer), RFC 3986 §5.2 (Adresse gegen eine Basis auflösen), docs/NATIVE-UMBAU.md (Verhalten der Downloads: beste Variante bis zur gewählten Höhe, eigene Tonspur, getarnte Segmente) und docs/EIGENER-KERN.md §4o; kein Server-Quelltext

import type { LoaderPart } from "../download/loader"
import { heightOf } from "./quality"

/*
 * Reading HLS playlists for a download: which stream of a master playlist to take, and the parts a media playlist is
 * made of, in the order they are joined to one file. The parts go to the device's loader (download/loader.ts), which
 * loads, decrypts (AES-128) and joins them; nothing here touches the network or a file.
 *
 * A segment is taken by its place in the playlist, never by the ending of its address: some sources name their
 * MPEG-TS segments ".jpg".
 */

/** The playlist cannot be saved as a file: protected by a DRM system or by SAMPLE-AES, still running, or empty */
export class HlsUnavailable extends Error {
    constructor(message: string) {
        super(message)
        this.name = "HlsUnavailable"
    }
}

/** average: the data rate of the whole stream with its sound, where the playlist names it; `bandwidth` is its peak */
export type HlsVariant = { url: string, height: number, bandwidth: number, average?: number, audio: string }
type HlsRendition = { group: string, url: string, name: string, language: string, isDefault: boolean }
type HlsMaster = { variants: HlsVariant[], audio: HlsRendition[] }
/** hasMap: the parts start with an initialization section (fragmented MP4), the joined file is an MP4 then */
export type HlsMedia = { parts: LoaderPart[], hasMap: boolean }

/** `reference` as an absolute address, seen from `base` (RFC 3986 §5.2); only http and https matter here */
export function resolveAddress(base: string, reference: string): string {
    const given = reference.trim()
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(given)) return given
    const match = /^([a-zA-Z][a-zA-Z0-9+.-]*:)\/\/([^/?#]*)([^?#]*)/.exec(base)
    if (!match) return given
    const [, scheme, host, path] = match
    if (given.startsWith("//")) return `${scheme}${given}`
    const cut = given.search(/[?#]/)
    const ownPath = cut < 0 ? given : given.slice(0, cut)
    const rest = cut < 0 ? "" : given.slice(cut)
    if (ownPath === "") return `${scheme}//${host}${path || "/"}${rest}`
    const joined = ownPath.startsWith("/") ? ownPath : `${path.slice(0, path.lastIndexOf("/") + 1) || "/"}${ownPath}`
    const kept: string[] = []
    for (const piece of joined.split("/")) {
        if (piece === "..") {
            if (kept.length > 1) kept.pop()
        }
        else if (piece !== ".") {
            kept.push(piece)
        }
    }
    const last = joined.split("/").pop()
    if (last === "." || last === "..") kept.push("")
    return `${scheme}//${host}${kept.join("/") || "/"}${rest}`
}

/** An attribute list (RFC 8216 §4.2): names in upper case, quoted values without their quotes */
export function attributesOf(list: string): Record<string, string> {
    const found: Record<string, string> = {}
    for (const match of list.matchAll(/([A-Z0-9-]+)=("([^"]*)"|[^,]*)/g)) found[match[1]!] = match[3] ?? match[2]!.trim()
    return found
}

function linesOf(text: string): string[] {
    return text.split(/\r?\n/).map(line => line.trim()).filter(line => line !== "")
}

const tagValue = (line: string, tag: string): string | null => line.startsWith(`${tag}:`) ? line.slice(tag.length + 1) : null

/** A method the loader cannot undo: everything but no encryption and whole-segment AES-128 with a plain key */
function refuseProtection(attributes: Record<string, string>): void {
    const method = attributes.METHOD ?? "NONE"
    if (method !== "NONE" && method !== "AES-128") throw new HlsUnavailable(`the stream is protected (${method})`)
    if (method === "AES-128" && attributes.KEYFORMAT && attributes.KEYFORMAT !== "identity") throw new HlsUnavailable("the stream is protected (key of a DRM system)")
}

export function isMasterPlaylist(text: string): boolean {
    return /^#EXT-X-STREAM-INF:/m.test(text)
}

/** The heights a bare number in an address may stand for; any other number is the show's or the episode's */
const HEIGHTS = [144, 240, 360, 480, 540, 576, 720, 1080, 1440, 2160]

/** The height a stream's address names in one of its pieces ("480/index.m3u8", "ep-480p.m3u8"), the last one first; 0: none */
function heightInAddress(line: string): number {
    const pieces = line.replace(/%2F/gi, "/").split(/[/?&=#]/).reverse()
    return pieces.map(piece => heightOf(piece.replace(/\.[a-z0-9]{2,4}$/i, ""))).find(height => HEIGHTS.includes(height)) ?? 0
}

/** Sound without a picture: the codecs are named and none of them is a video codec */
const isSoundOnly = (attributes: Record<string, string>): boolean =>
    !attributes.RESOLUTION && !!attributes.CODECS && attributes.CODECS.split(",").every(codec => /^(?:mp4a|ac-3|ec-3|ac-4|opus|vorbis|flac|mp3)/i.test(codec.trim()))

export function readMaster(text: string, base: string): HlsMaster {
    const streams: { variant: HlsVariant, guess: number, soundOnly: boolean }[] = []
    const audio: HlsRendition[] = []
    let pending: Record<string, string> | null = null
    for (const line of linesOf(text)) {
        const stream = tagValue(line, "#EXT-X-STREAM-INF")
        const media = tagValue(line, "#EXT-X-MEDIA")
        const sessionKey = tagValue(line, "#EXT-X-SESSION-KEY")
        if (stream !== null) {
            pending = attributesOf(stream)
        }
        else if (media !== null) {
            const attributes = attributesOf(media)
            if (attributes.TYPE !== "AUDIO") continue
            audio.push({
                group: attributes["GROUP-ID"] ?? "",
                url: attributes.URI ? resolveAddress(base, attributes.URI) : "",
                name: attributes.NAME ?? "",
                language: (attributes.LANGUAGE ?? "").toLowerCase(),
                isDefault: attributes.DEFAULT === "YES",
            })
        }
        else if (sessionKey !== null) {
            refuseProtection(attributesOf(sessionKey))
        }
        else if (!line.startsWith("#") && pending) {
            const height = Number(/^\d+x(\d+)$/i.exec(pending.RESOLUTION ?? "")?.[1] ?? 0)
            const average = Number(pending["AVERAGE-BANDWIDTH"]) || 0
            streams.push({
                variant: { url: resolveAddress(base, line), height, bandwidth: Number(pending.BANDWIDTH) || 0, ...(average > 0 ? { average } : {}), audio: pending.AUDIO ?? "" },
                guess: height || heightOf(pending.NAME ?? "") || heightInAddress(line),
                soundOnly: isSoundOnly(pending),
            })
            pending = null
        }
    }
    const pictures = streams.filter(stream => !stream.soundOnly)
    const kept = pictures.length > 0 ? pictures : streams
    // one number in every address tells the streams not apart: it is not their height
    const telling = kept.length === 1 || new Set(kept.map(stream => stream.guess)).size > 1
    return { variants: kept.map(({ variant, guess }) => ({ ...variant, height: variant.height || (telling ? guess : 0) })), audio }
}

/** The height a quality stands for ("1080p", "720"); anything without a number is "Auto" */
const AUTO_HEIGHT = 1080

export function wantedHeight(quality: string): number {
    const number = heightOf(quality) || Number(/(\d{3,4})/.exec(quality)?.[1] ?? 0)
    return number > 0 ? number : AUTO_HEIGHT
}

/** Up to this many bits per second a stream of unknown height passes for the height; common ladders stay below */
const RATES: [height: number, rate: number][] = [[240, 600_000], [360, 1_200_000], [480, 2_000_000], [720, 4_000_000], [1080, 10_000_000]]

/**
 * The best stream up to the wanted height: the highest one that is not higher, among equal heights the one with the
 * most data. Is every stream higher, the lowest one is taken. A stream of unknown height counts only when all are; the
 * data rate decides then. A height may be a little over its name (1088 lines are coded for 1080).
 */
export function chooseVariant(variants: HlsVariant[], quality: string): HlsVariant | null {
    const wanted = wantedHeight(quality)
    const best = (a: HlsVariant, b: HlsVariant) => b.height - a.height || b.bandwidth - a.bandwidth
    const known = variants.filter(variant => variant.height > 0)
    if (known.length === 0) {
        const limit = RATES.find(([height]) => wanted <= height)?.[1] ?? Infinity
        const rated = variants.filter(variant => variant.bandwidth > 0).sort((a, b) => b.bandwidth - a.bandwidth)
        return rated.find(variant => variant.bandwidth <= limit) ?? rated.at(-1) ?? variants[0] ?? null
    }
    const within = known.filter(variant => variant.height <= wanted * 1.05).sort(best)
    if (within[0]) return within[0]
    return known.sort((a, b) => a.height - b.height || b.bandwidth - a.bandwidth)[0] ?? null
}

/** The three-letter codes (ISO 639-2) whose first two letters are not the two-letter one */
const SHORT_CODES: Record<string, string> = { ger: "de", deu: "de", jpn: "ja", spa: "es", chi: "zh", zho: "zh", por: "pt", pol: "pl", ind: "id", tur: "tr", swe: "sv", cze: "cs", ces: "cs", gre: "el", ell: "el", dut: "nl", nld: "nl", per: "fa", fas: "fa", may: "ms", msa: "ms", fil: "tl" }

/** "deu", "ger" and "de-DE" are one language */
export function isSameLanguage(one: string, other: string): boolean {
    const short = (code: string) => {
        const base = code.toLowerCase().split(/[-_]/)[0]!
        return SHORT_CODES[base] ?? (base.length === 3 ? base.slice(0, 2) : base)
    }
    return one !== "" && short(one) === short(other)
}

/**
 * The stream's own audio playlist, when its sound is not inside its segments: of the stream's audio group the track in
 * the language the provider names for this source (`spoken`), else the wanted one, for a dub else one that is not Japanese, else the default one, else the first. null: the sound is in the stream itself.
 */
export function chooseAudio(master: HlsMaster, variant: HlsVariant, dubbed: boolean, spoken: string[] = []): HlsRendition | null {
    if (variant.audio === "") return null
    const group = master.audio.filter(rendition => rendition.group === variant.audio)
    const languages = dubbed ? ["de", "ger", "deu"] : ["ja", "jp"]
    // a dub is any language but Japanese; a track that does not name its language counts only when it is the default one
    const foreign = group.filter(rendition => !/^(ja|jp)/.test(rendition.language) && (rendition.language !== "" || rendition.isDefault))
    const chosen = group.find(rendition => spoken.some(language => isSameLanguage(rendition.language, language)))
        ?? group.find(rendition => languages.some(language => rendition.language.startsWith(language)))
        ?? (dubbed ? foreign.find(rendition => rendition.isDefault) ?? foreign.find(rendition => rendition.language.startsWith("en")) ?? foreign[0] : undefined)
        ?? group.find(rendition => rendition.isDefault)
        ?? group[0]
    return chosen && chosen.url !== "" ? chosen : null
}

/** How long a media playlist plays, in seconds: the sum of its segments (RFC 8216 §4.3.2.1); 0: it does not say */
export function secondsOf(text: string): number {
    return linesOf(text).reduce((sum, line) => sum + (Number.parseFloat(tagValue(line, "#EXTINF") ?? "") || 0), 0)
}

/** The IV of a segment without one in its key tag: its sequence number as a 128-bit number (RFC 8216 §5.2) */
export function sequenceIv(sequence: number): string {
    return Math.max(0, Math.floor(sequence)).toString(16).padStart(32, "0")
}

function ivOf(attribute: string | undefined): string | null {
    if (!attribute) return null
    const hex = attribute.replace(/^0x/i, "").toLowerCase()
    if (!/^[0-9a-f]{1,32}$/.test(hex)) throw new HlsUnavailable("the key's IV cannot be read")
    return hex.padStart(32, "0")
}

function rangeOf(value: string, after: number): { from: number, length: number } {
    const [length, from] = value.replace(/"/g, "").split("@").map(Number)
    if (!Number.isFinite(length) || length! <= 0) throw new HlsUnavailable("a byte range of the playlist cannot be read")
    return { from: from !== undefined && Number.isFinite(from) ? from : after, length: length! }
}

/**
 * The parts of a media playlist in the order they are joined: the initialization section first when there is one,
 * then every segment. A part under an AES-128 key carries the key's address and its IV: the one of the key tag, else
 * the segment's sequence number.
 */
export function readMedia(text: string, base: string): HlsMedia {
    const lines = linesOf(text)
    if (lines[0] !== "#EXTM3U") throw new HlsUnavailable("the source did not send a playlist")
    const parts: LoaderPart[] = []
    let key: { url: string, iv: string | null } | null = null
    let sequence = 0
    let ended = false
    let hasMap = false
    let range: { from: number, length: number } | null = null
    /** Where the last byte range of an address ended: a range without a start goes on from there */
    const rangeEnds = new Map<string, number>()
    for (const line of lines) {
        const keyTag = tagValue(line, "#EXT-X-KEY")
        const mapTag = tagValue(line, "#EXT-X-MAP")
        const rangeTag = tagValue(line, "#EXT-X-BYTERANGE")
        const sequenceTag = tagValue(line, "#EXT-X-MEDIA-SEQUENCE")
        if (keyTag !== null) {
            const attributes = attributesOf(keyTag)
            refuseProtection(attributes)
            if ((attributes.METHOD ?? "NONE") === "NONE") {
                key = null
            }
            else {
                if (!attributes.URI) throw new HlsUnavailable("the key has no address")
                key = { url: resolveAddress(base, attributes.URI), iv: ivOf(attributes.IV) }
            }
        }
        else if (mapTag !== null) {
            const attributes = attributesOf(mapTag)
            if (!attributes.URI) throw new HlsUnavailable("the initialization section has no address")
            const url = resolveAddress(base, attributes.URI)
            const part: LoaderPart = { url }
            if (attributes.BYTERANGE) part.range = rangeOf(attributes.BYTERANGE, 0)
            // encrypted only under a key with an IV of its own (RFC 8216 §4.3.2.5)
            if (key?.iv) part.key = { url: key.url, iv: key.iv }
            parts.push(part)
            hasMap = true
        }
        else if (sequenceTag !== null) {
            sequence = Number(sequenceTag) || 0
        }
        else if (rangeTag !== null) {
            range = rangeOf(rangeTag, -1)
        }
        else if (line === "#EXT-X-ENDLIST") {
            ended = true
        }
        else if (!line.startsWith("#")) {
            const url = resolveAddress(base, line)
            const part: LoaderPart = { url }
            if (range) {
                const from = range.from >= 0 ? range.from : rangeEnds.get(url) ?? 0
                part.range = { from, length: range.length }
                rangeEnds.set(url, from + range.length)
                range = null
            }
            if (key) part.key = { url: key.url, iv: key.iv ?? sequenceIv(sequence) }
            parts.push(part)
            sequence += 1
        }
    }
    if (parts.length === (hasMap ? 1 : 0)) throw new HlsUnavailable("the playlist has no segments")
    // a finished recording (VOD) never grows, some sources leave its end tag out
    if (!ended && !/^#EXT-X-PLAYLIST-TYPE:\s*VOD\s*$/m.test(text)) throw new HlsUnavailable("the stream is still running, it has no end yet")
    return { parts, hasMap }
}
