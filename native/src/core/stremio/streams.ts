// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/responses/stream.md: url, ytId, infoHash + fileIdx, nzbUrl, externalUrl, name, title, description, subtitles[], sources[], behaviorHints.proxyHeaders/filename) und der Form von sourcesOf in streams/onlinestream.ts; kein Addon-Quelltext

import { isRecord } from "./client"

/*
 * An addon's streams in the form of an online-streaming answer. An http(s) `url` is a video source, a `infoHash` (or a
 * magnet link in `url`) is a torrent, kept apart for debrid or the torrent stream. `ytId`, `externalUrl`, `nzbUrl` and
 * archives are left out. The addon's order stays (it sorts by the user's settings); at most STREAMS_MAX are read.
 * A video source keeps the addon's whole name and description (all lines): the page lists them for the user to choose.
 */

type Json = Record<string, unknown>

export const STREAMS_MAX = 200
const LABEL_MAX_CHARS = 80

export type StremioSubtitle = { url: string, language: string, isDefault: boolean }
export type StremioVideoSource = {
    server: string
    headers: Record<string, string>
    url: string
    label?: string
    quality: string
    type: "m3u8" | "mp4" | "unknown"
    subtitles: StremioSubtitle[]
    /** the addon's full name, every line (quality, source, flags as the addon writes them) */
    streamName: string
    /** the addon's full description (or title), every line: size, release, languages */
    streamDescription: string
}
export type StremioTorrent = { infoHash: string, fileIndex: number | null, name: string, title: string, trackers: string[] }

const text = (value: unknown) => (typeof value === "string" ? value : "")
const firstLine = (value: string) => value.split(/\r?\n/).map(line => line.trim()).find(line => line !== "") ?? ""
/** Every line of an addon text, each trimmed at its end, without empty lines around it */
const allLines = (value: string) => value.split(/\r?\n/).map(line => line.trimEnd()).join("\n").replace(/^\n+|\n+$/g, "")
const isHttp = (url: string) => /^https?:\/\//i.test(url)

function qualityOf(name: string): string {
    return /\b(2160p|1080p|720p|480p)\b/i.exec(name)?.[1].toLowerCase() ?? firstLine(name)
}

function typeOf(url: string, filename: string): StremioVideoSource["type"] {
    const path = url.split(/[?#]/)[0].toLowerCase()
    const name = filename.toLowerCase()
    if (path.endsWith(".m3u8") || name.endsWith(".m3u8")) return "m3u8"
    if (/\.(mp4|mkv|webm)$/.test(path) || /\.(mp4|mkv|webm)$/.test(name)) return "mp4"
    return "unknown"
}

function headersOf(hints: Json): Record<string, string> {
    const proxy = isRecord(hints.proxyHeaders) ? hints.proxyHeaders : {}
    const request = isRecord(proxy.request) ? proxy.request : {}
    return Object.fromEntries(Object.entries(request).filter((entry): entry is [string, string] => typeof entry[1] === "string"))
}

function subtitlesOf(stream: Json): StremioSubtitle[] {
    return (Array.isArray(stream.subtitles) ? stream.subtitles : []).filter(isRecord)
        .filter(subtitle => isHttp(text(subtitle.url)))
        .map(subtitle => ({ url: text(subtitle.url), language: text(subtitle.lang), isDefault: false }))
}

/** The info hash of a magnet link (40 hex or 32 base32 characters), lower case, or "" */
function magnetHashOf(url: string): string {
    const hash = /[?&]xt=urn:btih:([a-z0-9]+)/i.exec(url)?.[1] ?? ""
    return /^[0-9a-f]{40}$/i.test(hash) || /^[a-z2-7]{32}$/i.test(hash) ? hash.toLowerCase() : ""
}

function trackersOf(stream: Json, magnet: string): string[] {
    const fromSources = (Array.isArray(stream.sources) ? stream.sources : [])
        .filter((source): source is string => typeof source === "string" && source.startsWith("tracker:"))
        .map(source => source.slice("tracker:".length))
    const fromMagnet = [...magnet.matchAll(/[?&]tr=([^&]+)/g)].map(match => {
        try {
            return decodeURIComponent(match[1])
        }
        catch {
            return ""
        }
    })
    return [...new Set([...fromSources, ...fromMagnet])].filter(tracker => tracker !== "")
}

/**
 * The page and the player choose a source by its quality, so two streams of one addon with the same quality (an mp4 and
 * an m3u8 in 1080p) would leave the second one unreachable: a repeated quality gets a number ("1080p (2)").
 */
function uniqueQuality(quality: string, taken: Set<string>): string {
    let unique = quality
    for (let n = 2; taken.has(unique); n++) unique = `${quality} (${n})`
    taken.add(unique)
    return unique
}

/** The addon's streams as video sources and torrents */
export function sourcesOfStreams(streams: unknown[], addonName: string): { videoSources: StremioVideoSource[], torrents: StremioTorrent[] } {
    const videoSources: StremioVideoSource[] = []
    const qualities = new Set<string>()
    const torrents: StremioTorrent[] = []
    for (const stream of streams.slice(0, STREAMS_MAX)) {
        if (!isRecord(stream)) continue
        const hints = isRecord(stream.behaviorHints) ? stream.behaviorHints : {}
        const name = text(stream.name)
        const title = text(stream.description) || text(stream.title)
        const url = text(stream.url).trim()
        const magnetHash = url.toLowerCase().startsWith("magnet:") ? magnetHashOf(url) : ""
        const infoHash = text(stream.infoHash).trim().toLowerCase()
        if (/^[0-9a-f]{40}$/.test(infoHash) || magnetHash !== "") {
            const fileIdx = stream.fileIdx
            torrents.push({
                infoHash: magnetHash || infoHash,
                fileIndex: typeof fileIdx === "number" && Number.isInteger(fileIdx) && fileIdx >= 0 ? fileIdx : null,
                name: firstLine(name),
                title,
                trackers: trackersOf(stream, magnetHash !== "" ? url : ""),
            })
            continue
        }
        if (!isHttp(url)) continue
        const label = firstLine(title).slice(0, LABEL_MAX_CHARS)
        videoSources.push({
            server: addonName,
            headers: headersOf(hints),
            url,
            ...(label !== "" ? { label } : {}),
            quality: uniqueQuality(qualityOf(name), qualities),
            type: typeOf(url, text(hints.filename)),
            subtitles: subtitlesOf(stream),
            streamName: allLines(name),
            streamDescription: allLines(title),
        })
    }
    return { videoSources, torrents }
}
