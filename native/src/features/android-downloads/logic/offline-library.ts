import { trackLanguageName } from "@/features/player/logic/track-names"
import { inAudio } from "./offline-playback"
import type { OfflineBatchInput } from "@/api/types/variables"
import type { AnilistAnime, OfflineChoice, OfflinePreview, SavedMediaItem, SavedMediaOverview, OnlineEpisode } from "@/api/types"
import type { Translate } from "@/lib/language/app-language"
import { heightOf } from "@/core/offline/quality"
import { formatNumber, numberRun } from "@/lib/i18n/format"

/*
 * Rules of the Downloads tab, on the Go
 * server's items (backend/internal/mobileoffline). Pure functions, tested in offline-library.test.ts.
 */

export type OfflineItem = SavedMediaItem & {
    /** when the episode was watched to the end (or the player's 80 %) */
    watchedAt?: number
    /** when `position` was saved last; missing on rows saved before it was kept */
    positionAt?: number
    /** when a waiting download tries again; only while it waits */
    retryAt?: number
}
export type OfflineGroup = { key: string, items: OfflineItem[] }

/** One anime: by AniList id, by title when the id is missing. */
export const animeKey = (item: OfflineItem) => item.mediaId ? `media-${item.mediaId}` : `title-${item.title ?? ""}`

const episodeNumber = (item: OfflineItem) => Number(item.episode) || 0

/** Anime sorted by title, their episodes by number. A row without a title must not take the whole page down. */
export function groupItems(items: OfflineItem[]): OfflineGroup[] {
    const groups = new Map<string, OfflineItem[]>()
    for (const item of items) {
        const key = animeKey(item)
        const group = groups.get(key)
        if (group) group.push(item)
        else groups.set(key, [item])
    }
    return [...groups.entries()]
        .sort((a, b) => (a[1][0].title ?? "").localeCompare(b[1][0].title ?? ""))
        .map(([key, values]) => ({ key, items: values.slice().sort((a, b) => episodeNumber(a) - episodeNumber(b)) }))
}

/** Anything the server still works on: queued, preparing, loading, paused or failed. */
export const isActive = (item: OfflineItem) => !item.ready
export const canResume = (item: OfflineItem) => item.status === "paused" || item.status === "failed"
/** A failed download is retried (fresh source), a paused one resumed (the partial file continues). */
export const resumeAction = (item: OfflineItem) => item.status === "failed" ? "retry" : "resume"
/** A download that loaded part of the file keeps showing how far it got, also while paused or failed. */
export const showsProgress = (item: OfflineItem) => !item.ready && item.progress > 0

/** Everything that moves or stopped and the next few of those that wait (the queue loads in this order); the rest folds away */
export function splitWaiting(items: OfflineItem[], limit = 3): { shown: OfflineItem[], hidden: OfflineItem[] } {
    const hidden = items.filter(item => item.status === "queued").slice(limit)
    const folded = new Set(hidden)
    return { shown: items.filter(item => !folded.has(item)), hidden }
}

/** One anime's episodes: on the phone, still to come (also loading and paused), failed */
export function episodeCounts(items: OfflineItem[]): { saved: number, pending: number, failed: number } {
    const saved = items.filter(item => item.ready).length
    const failed = items.filter(item => item.status === "failed").length
    return { saved, pending: items.length - saved - failed, failed }
}

/** How far the bar of a download got. When the whole turns out larger than the source said, it waits instead of going back */
const reached = new Map<string, { percent: number, bytes: number }>()

/** The core counts a download from 0 to 1 (core/offline/offline.ts), the screens show percent */
export function downloadPercent(item: Pick<OfflineItem, "progress" | "bytes" | "size"> & { id?: string }) {
    // the loader's share counts the playing time; beside "262 of 652 MB" the bar says the same as the text
    const percent = Math.round((item.size && item.bytes > 0 && !(item.progress >= 1) ? item.bytes / wholeBytes(item, item.size) : item.progress) * 100)
    if (!item.id) return percent
    const before = reached.get(item.id)
    // back at 0 or far fewer bytes than before: it was started over. A few less are a part that broke off and comes again
    const held = before && item.progress > 0 && item.bytes >= before.bytes / 2 ? before : undefined
    const now = { percent: Math.max(percent, held?.percent ?? 0), bytes: Math.max(item.bytes, held?.bytes ?? 0) }
    if (item.progress >= 1) reached.delete(item.id)
    else reached.set(item.id, now)
    return now.percent
}

/**
 * The whole episode. The source's number is right to a few percent and stays as long as what came does not speak against
 * it; then what came counts, and the source only for the part that is still to come.
 */
function wholeBytes(item: Pick<OfflineItem, "progress" | "bytes">, size: number): number {
    const projected = item.bytes + size * (1 - Math.min(1, item.progress))
    return Math.abs(projected - size) <= size * 0.15 ? Math.max(size, item.bytes) : projected
}

export function stateLabel(item: OfflineItem, t: Translate, now = Date.now()): string {
    switch (item.status) {
        case "ready": return t("Available offline", "Offline verfügbar")
        case "paused": return t("Paused", "Pausiert")
        case "failed": return t("Failed", "Fehlgeschlagen")
        case "downloading": return t("Downloading", "Wird heruntergeladen")
        case "queued":
            if (item.retryAt && item.retryAt > now) {
                if (item.retryAt - now < 60000) return t("Next try soon", "Neuer Versuch gleich")
                const minutes = Math.ceil((item.retryAt - now) / 60000)
                return t(`Next try in ${minutes} min`, `Neuer Versuch in ${minutes} Min.`)
            }
            return t("Queued", "In der Warteschlange")
        case "resolving": return t("Preparing source", "Quelle wird vorbereitet")
        default: return item.status
    }
}

/** Under this position an episode was only opened by accident, not started. */
const STARTED_MS = 10000
/** Started and not yet watched: a watched episode keeps its last position, which is no place to resume from. */
export const isStarted = (item: OfflineItem) => item.ready && !item.watchedAt && item.position >= STARTED_MS

/** The episode the detail page offers to play: the first one already started, else the first unwatched, else the first saved one. */
export function nextEpisode(items: OfflineItem[]): OfflineItem | undefined {
    return items.find(isStarted) ?? items.find(item => item.ready && !item.watchedAt) ?? items.find(item => item.ready)
}

/** A long list cut to `limit` episodes, from the next one to watch on ("Show all" brings the rest). */
export function collapsedEpisodes(items: OfflineItem[], limit: number): OfflineItem[] {
    const next = nextEpisode(items)
    const from = next ? items.indexOf(next) : 0
    const start = Math.max(0, Math.min(from, items.length - limit))
    return items.slice(start, start + limit)
}

/** "Dub" or "Sub": both can be saved of the same episode. A dub whose language is known says that instead */
export const audioLabel = (item: OfflineItem, t: Translate) => item.dubbed ? (item.audioLanguage !== "ja" && trackLanguageName(item.audioLanguage, t)) || t("Dub", "Dub") : t("Sub", "Sub")

const KNOWN_QUALITY = /^\d{3,4}p$/

/**
 * "37 of 306 MB": loaded and about the whole episode, in the unit of the whole. The whole is what the source says, and
 * what came counts as it is. Never the bytes over the share: the parts of a stream are not alike, the picture comes
 * before its small sound and an opening is large, so the first percents promised three times the real size.
 */
function loadedOfAll(item: OfflineItem, t: Translate, language: string): string {
    if (item.bytes <= 0) return ""
    if (!item.size) return formatSize(item.bytes, language)
    const all = wholeBytes(item, item.size)
    const loaded = numberRun(all >= 1024 ** 3 ? formatNumber(item.bytes / 1024 ** 3, language, 1) : formatNumber(item.bytes / 1024 ** 2, language), language)
    return t(`${loaded} of ${formatSize(all, language)}`, `${loaded} von ${formatSize(all, language)}`)
}

/**
 * The line under a download that is not finished. A moving one says how much of how much is there and in which quality:
 * its bar shows the share, which is said in numbers only as long as no size is known. There only a dub is named, for one
 * line on a phone.
 */
export function pendingMeta(item: OfflineItem, t: Translate, language: string): string {
    const moving = item.status === "downloading"
    if (moving && KNOWN_QUALITY.test(item.quality)) {
        return [loadedOfAll(item, t, language) || t(`${downloadPercent(item)}%`, `${downloadPercent(item)} %`), item.quality, item.dubbed ? audioLabel(item, t) : ""].filter(Boolean).join(" · ")
    }
    const percent = moving || showsProgress(item) ? t(`${downloadPercent(item)}%`, `${downloadPercent(item)} %`) : ""
    return [moving ? "" : stateLabel(item, t), percent, audioLabel(item, t)].filter(Boolean).join(" · ")
}

/** Saved episodes with a stored position, for the "Continue offline" row. */
export const startedItems = (items: OfflineItem[]) => items.filter(isStarted)

/** Share of the episode watched (0-1) when its runtime (minutes) is known. */
export function watchedShare(item: OfflineItem): number | undefined {
    if (!item.duration || item.duration <= 0) return undefined
    return Math.min(1, Math.max(0, item.position / (item.duration * 60000)))
}

/** The next saved episode after this one in the same anime (auto next in the offline player). */
export function followingEpisode(items: OfflineItem[], current: OfflineItem): OfflineItem | undefined {
    const number = episodeNumber(current)
    return items
        .filter(item => item.ready && item.id !== current.id && animeKey(item) === animeKey(current) && episodeNumber(item) > number)
        .sort((a, b) => episodeNumber(a) - episodeNumber(b))[0]
}

// No-break space: a narrow card must not leave the unit alone on the next line ("1.4" / "GB")
export function formatSize(bytes: number, language: string): string {
    return numberRun(bytes >= 1024 ** 3
        ? `${formatNumber(bytes / 1024 ** 3, language, bytes >= 100 * 1024 ** 3 ? 0 : 1)} GB`
        : `${formatNumber(bytes / 1024 ** 2, language)} MB`, language)
}

export const clock = (positionMs: number) =>
    `${Math.floor(positionMs / 60000).toString().padStart(2, "0")}:${Math.floor(positionMs / 1000 % 60).toString().padStart(2, "0")}`

/** AniList descriptions carry HTML; the detail shows plain text. */
export const plainText = (value?: string) => (value ?? "").replace(/<br\s*\/?\s*>/gi, " ").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").trim()

export const totalBytes = (items: OfflineItem[]) => items.reduce((sum, item) => sum + item.bytes, 0)

/** What is really on the phone; an episode still loading is not saved yet */
export function savedSummary(items: OfflineItem[]): { anime: number, episodes: number, bytes: number } {
    const saved = items.filter(item => item.ready)
    return { anime: new Set(saved.map(animeKey)).size, episodes: saved.length, bytes: totalBytes(saved) }
}

/** Bytes in folders (expo-file-system's Directory.size, the saved manga chapters); a missing or unreadable folder counts 0 */
export function folderBytes(folders: { readonly size: number | null }[]): number {
    return folders.reduce((sum, folder) => {
        try {
            const size = folder.size ?? 0
            return Number.isFinite(size) && size > 0 ? sum + size : sum
        } catch {
            return sum
        }
    }, 0)
}

/** Columns of the saved episodes: one on phones, a grid of 320dp cells from 600dp. */
export function offlineColumns(widthDp: number): number {
    if (widthDp < 600) return 1
    return Math.min(4, Math.max(2, Math.floor(widthDp / 320)))
}

/** A list cut into the rows of a grid; the page's list draws a row at a time */
export function inRows<T>(items: T[], columns: number): T[][] {
    const wide = Math.max(1, columns)
    return Array.from({ length: Math.ceil(items.length / wide) }, (_, row) => items.slice(row * wide, (row + 1) * wide))
}

export type DownloadFilter = "all" | "ready" | "active"

export function filterGroups(groups: OfflineGroup[], filter: DownloadFilter): OfflineGroup[] {
    if (filter === "all") return groups
    return groups.filter(group => group.items.some(item => filter === "ready" ? item.ready : isActive(item)))
}

/**
 * Episode numbers of an anime the queue already holds in that audio (episode-download-picker.tsx): saved or on their
 * way, failed ones may be queued again. Old rows without an audio language compare by the dub flag.
 */
export function storedEpisodes(items: OfflineItem[] | undefined, mediaId: number, dubbed: boolean): Set<number> {
    return new Set((items ?? [])
        .filter(item => item.mediaId === mediaId && item.status !== "failed"
            && inAudio(item, dubbed))
        .map(episodeNumber))
}

/** What the picker says of an episode it does not offer: saved, or how its download stands. One dub of it can be there, so in which language that is */
export function savedText(items: OfflineItem[] | undefined, mediaId: number, number: number, dubbed: boolean, t: Translate): string {
    const entries = (items ?? []).filter(other => other.mediaId === mediaId && episodeNumber(other) === number && inAudio(other, dubbed))
    const item = entries.find(other => other.status !== "failed") ?? entries[0]
    return [!item || item.ready ? t("Saved", "Gespeichert") : stateLabel(item, t), dubbed && item?.audioLanguage ? audioLabel(item, t) : ""].filter(Boolean).join(" · ")
}

/** The episodes the queue takes (core/offline/offline.ts): a 12.5 is skipped there, so it is neither offered nor counted */
export const loadableEpisodes = <T extends { number: number }>(episodes: T[]): T[] => episodes.filter(episode => Number.isInteger(episode.number) && episode.number >= 0)

/**
 * What of the picked episodes is still to load in this language. `wanted` itself stays as it was picked, so it is back
 * with the language it was picked in. When all of them are there already, `fallback` is chosen in their place.
 */
export function pickedBeside(wanted: Set<number>, stored: Set<number>, fallback: number | null): Set<number> {
    const free = [...wanted].filter(number => !stored.has(number))
    return new Set(free.length || !wanted.size || fallback === null ? free : [fallback])
}

/** How many episodes "Next 5" takes */
const NEXT_EPISODES = 5

/** The episode a download starts with: the one on the page, else the next one to watch, else the first that is not saved */
export const downloadStart = (available: number[], current: number | null, progress: number): number | null =>
    (current !== null && available.includes(current) ? current : available.find(number => number > progress) ?? available[0]) ?? null

/** The sheet's quick selections. Two that hold the same episodes are one: "next" and "all" are empty when they add nothing. */
export function downloadPresets(available: number[], start: number | null) {
    const next = start === null ? [] : available.filter(number => number >= start).slice(0, NEXT_EPISODES)
    return {
        one: start === null ? [] : [start],
        next: next.length > 1 && next.length < available.length ? next : [],
        all: available.length > 1 ? available : [],
    }
}

/**
 * The available episodes between two numbers, in whichever order they were typed; without the second only the first.
 * Without the first it is `start`, the one its empty field shows; only forward from there, or the "6" of a "653" would
 * pick hundreds.
 */
export function episodeRange(available: number[], from: string, to: string, start = 1): number[] {
    const typedFrom = Number.parseInt(from, 10)
    const typedTo = Number.parseInt(to, 10)
    if (!Number.isFinite(typedFrom) && !(typedTo >= start)) return []
    const first = Number.isFinite(typedFrom) ? typedFrom : start
    const last = Number.isFinite(typedTo) ? typedTo : first
    return available.filter(number => number >= Math.min(first, last) && number <= Math.max(first, last))
}

/** The picked episode that stands for all of them: the middle one, as a show's first one is often a special version */
export function typicalEpisode(selected: Set<number>): number | null {
    const sorted = [...selected].sort((a, b) => a - b)
    return sorted[Math.floor((sorted.length - 1) / 2)] ?? null
}

/** "Episode 651", "Episodes 651 to 656" or "3 episodes" */
export function selectionName(selected: Set<number>, t: Translate): string {
    const sorted = [...selected].sort((a, b) => a - b)
    const [first] = sorted, last = sorted.at(-1)
    if (first === undefined || last === undefined) return t("No episode picked", "Keine Folge gewählt")
    if (sorted.length === 1) return t(`Episode ${first}`, `Folge ${first}`)
    return last - first === sorted.length - 1 ? t(`Episodes ${first} to ${last}`, `Folgen ${first} bis ${last}`) : t(`${sorted.length} episodes`, `${sorted.length} Folgen`)
}

/**
 * POST /mobile-offline/batch for the picked episodes of an online stream (episode-download-picker.tsx submit): the
 * provider, server, quality ("Auto" when none) and audio the stream page plays with, the anime's title and artwork, each
 * episode's title, picture and a short description (400 characters, as before). The server resolves each source only
 * once a download slot is free.
 */
export function batchRequest(media: AnilistAnime, episodes: OnlineEpisode[], picked: Set<number>,
    source: { provider: string, server: string | null, quality: string | null, dubbed: boolean }): OfflineBatchInput {
    return {
        mediaId: media.id,
        provider: source.provider,
        server: source.server ?? "",
        quality: source.quality || "Auto",
        dubbed: source.dubbed,
        title: media.title?.userPreferred || media.title?.romaji || "Anime",
        coverUrl: media.coverImage?.extraLarge || media.coverImage?.large || "",
        bannerUrl: media.bannerImage ?? "",
        episodes: episodes.filter(episode => picked.has(episode.number)).sort((a, b) => a.number - b.number).map(episode => ({
            number: episode.number,
            title: episode.title || episode.metadata?.episodeTitle || "",
            image: episode.image || episode.metadata?.episodeMetadata?.image || "",
            description: (episode.description || episode.metadata?.episodeMetadata?.summary || "").slice(0, 400),
        })),
    }
}

/** The height a saved episode was loaded in ("1080p"); null when the core does not know it ("Auto") */
export function savedQuality(item: OfflineItem): string | null {
    return item.ready && KNOWN_QUALITY.test(item.quality) ? item.quality : null
}

/** What the sheet offers while nobody knows what the source has; each means "up to" */
const USUAL_HEIGHTS = [1080, 720, 480, 360]

/** The same step of the ladder: many videos are some lines off (1072 for 1080) */
const isSameStep = (one: number, other: number) => Math.abs(one - other) <= Math.max(one, other) * 0.05

/** The qualities to choose from: what the source really has, else (`preview` missing) the usual ones without a size */
export const qualityChoices = (preview: OfflinePreview | undefined): OfflineChoice[] =>
    preview?.choices.length ? preview.choices : USUAL_HEIGHTS.map(height => ({ height, bytes: null, subtitled: true }))

const smallest = (choices: OfflineChoice[]) => choices.filter(choice => choice.bytes).sort((a, b) => a.bytes! - b.bytes!)[0]

/**
 * The quality that is on: the wanted one (the last pick in the sheet, else the player's, else up to 1080p) or the best
 * below it. Is everything higher, the smallest file: who asks for 360p wants to save data, and 720p can be larger than 1080p.
 */
export function markedChoice(choices: OfflineChoice[], wish: string | null): OfflineChoice {
    const wanted = heightOf(wish ?? "") || USUAL_HEIGHTS[0]!
    return choices.find(choice => isSameStep(choice.height, wanted)) ?? choices.find(choice => choice.height < wanted) ?? smallest(choices) ?? choices.at(-1)!
}

/**
 * What sets one quality apart from the others; "" for those in between and where there is nothing to choose. That a dub
 * lacks the subtitles the others have is said too; the original sound may have them in its picture, nobody knows there.
 */
export function choiceNote(choice: OfflineChoice, choices: OfflineChoice[], dubbed: boolean, t: Translate): string {
    if (choices.length < 2) return ""
    const measured = choices.every(other => other.bytes)
    const best = measured && choice === choices[0], small = measured && choice === smallest(choices)
    return [
        best && small ? t("Best picture and smallest file", "Bestes Bild und kleinste Datei") : best ? t("Best picture", "Bestes Bild") : small ? t("Smallest file", "Kleinste Datei") : "",
        dubbed && !choice.subtitled && choices.some(other => other.subtitled) ? t("No subtitles", "Ohne Untertitel") : "",
    ].filter(Boolean).join(" · ")
}

/** The download button: what a tap does and about how much it loads. On a narrow phone the size takes the next line as a whole */
export function downloadLabel(episodes: number, bytes: number | null, t: Translate, language: string): string {
    if (episodes === 0) return t("Pick an episode", "Wähle eine Folge")
    const size = bytes ? formatSize(bytes * episodes, language) : ""
    if (!size) return episodes === 1 ? t("Download", "Herunterladen") : t(`Download ${episodes} episodes`, `${episodes} Folgen laden`)
    const label = episodes === 1 ? t(`Download · about ${size}`, `Herunterladen · etwa ${size}`) : t(`Download ${episodes} episodes · about ${size}`, `${episodes} Folgen laden · etwa ${size}`)
    const at = label.lastIndexOf(" · ") + 3
    return at < 3 ? label : label.slice(0, at) + label.slice(at).replace(/ /g, "\u00A0")
}

/** Below this much free storage a download stops and waits for "Retry" */
export const MIN_FREE = 256 * 1024 ** 2

/** Said before the tap when the chosen episodes do not fit on the phone; "" when they do or when one of the numbers is not known */
export function spaceNote(episodes: number, bytes: number | null, free: number | null, t: Translate, language: string): string {
    if (!episodes || !bytes || free === null || episodes * bytes <= free - MIN_FREE) return ""
    return t(`Not enough space: ${formatSize(free, language)} free`, `Nicht genug Platz: ${formatSize(free, language)} frei`)
}

export type OfflineNotice =
    | { kind: "finished", item: OfflineItem }
    | { kind: "failed", item: OfflineItem }
    | { kind: "waiting-wifi" }
    | { kind: "waiting-wifi-over" }

/**
 * What the download notices announce between two snapshots:
 * an episode that became ready, one that failed (once per failure), and the start and end of "waiting for Wi-Fi".
 * The first snapshot after the app starts only sets the baseline, so old results are not announced again.
 */
export function offlineNotices(previous: SavedMediaOverview | undefined, next: SavedMediaOverview): OfflineNotice[] {
    if (!previous) return []
    const before = new Map((previous.items ?? []).map(item => [item.id, item]))
    const notices: OfflineNotice[] = []
    for (const item of next.items ?? []) {
        // an episode queued and finished between two snapshots counts as new
        const old = before.get(item.id)
        if (item.ready && !old?.ready) notices.push({ kind: "finished", item })
        else if (item.status === "failed" && old?.status !== "failed") notices.push({ kind: "failed", item })
    }
    const wasWaiting = previous.waiting === "wifi"
    const waiting = next.waiting === "wifi"
    if (waiting && !wasWaiting) notices.push({ kind: "waiting-wifi" })
    if (!waiting && wasWaiting) notices.push({ kind: "waiting-wifi-over" })
    return notices
}

/** "Title · Episode 3" of a notice; "Anime episode" without a saved title. */
export function noticeName(item: OfflineItem, t: Translate): string {
    return [item.title || t("Anime episode", "Anime-Folge"), item.episode ? t(`Episode ${item.episode}`, `Folge ${item.episode}`) : null]
        .filter(Boolean).join(" · ")
}

/** An episode in the download sheet: its title, or only its number while the title is hidden as a spoiler (as in the episode list) */
export function pickerEpisodeTitle(episode: OnlineEpisode, hidden: boolean, t: Translate): string {
    return (!hidden && (episode.title || episode.metadata?.episodeTitle)) || t(`Episode ${episode.number}`, `Folge ${episode.number}`)
}
