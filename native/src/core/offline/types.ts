// geschrieben nach: native/src/api/types MobileOffline_* (Form von Snapshot, Item und Ereignis) und docs/EIGENER-KERN.md §4o; kein Server-Quelltext

import type { LoaderEvent, NativeLoader } from "../download/loader"
import type { CoreEnvironment } from "../registry"
import type { OldChapterFolder } from "../manga/legacy"
import type { Json } from "../values"

export const OFFLINE_EVENT = "mobile-offline-updated"

export const OFFLINE_FAILURES = ["SOURCE_REFUSED", "CONNECTION", "STORAGE_FULL", "SOURCE_UNAVAILABLE", "UNKNOWN"] as const
export type OfflineFailure = typeof OFFLINE_FAILURES[number]

export type OfflineStatus = "queued" | "resolving" | "downloading" | "paused" | "failed" | "ready"

export type OfflineNetwork = { known: boolean, connected: boolean, metered: boolean }

export type OfflineSubtitle = { file: string, language: string, label: string, default: boolean, mime: string }

export type OfflineItem = {
    id: string
    key: string
    status: OfflineStatus
    ready: boolean
    mediaId: number
    provider: string
    /** The episode's number as text */
    episode: string
    dubbed: boolean
    quality: string
    server: string
    audioLanguage: string
    /** 0 to 1 */
    progress: number
    bytes: number
    /** About how many bytes the whole episode has, measured when its download starts; missing when its source does not say */
    size?: number
    /** Where the user stopped watching, in milliseconds */
    position: number
    failure?: OfflineFailure
    error?: string
    /** The names of the files in the episode's folder */
    files: { video?: string, audio?: string, subtitles?: OfflineSubtitle[] }
    order: number
    title?: string
    /** What the kept lists knew about the anime when the episode was queued; missing when they did not */
    description?: string
    genres?: string[]
    year?: number
    format?: string
    totalEpisodes?: number
    /** Minutes of one episode */
    duration?: number
    score?: number
    coverUrl?: string
    bannerUrl?: string
    episodeTitle?: string
    episodeImageUrl?: string
    episodeDescription?: string
    airDate?: string
    /** The names of the saved pictures in `artwork/`, once they are on the device */
    coverAsset?: string
    bannerAsset?: string
    episodeImageAsset?: string
    /** Every picture the episode names is saved on the device */
    metadataSaved: boolean
    /** When `position` was saved last: the player takes the newer of this and the stream's watch position */
    positionAt?: number
    /** When the episode was last watched to its 80 % or end (position with `watched`); "Delete watched episodes" reads it */
    watchedAt?: number
    /** When a waiting episode tries again after a failure; only in the snapshot, the row itself keeps it (Row) */
    retryAt?: number
    /** Loads on Wi-Fi only, whatever the "Wi-Fi only" setting says (an episode queued ahead, prefetch.ts) */
    wifiOnly?: boolean
}

export type OfflineSnapshot = { items: OfflineItem[], wifiOnly: boolean, network: OfflineNetwork, waiting: "" | "wifi" | "internet" }

/** What the device gives the downloads: its loader, the folder of the files and the state of the network */
export type OfflineDevice = {
    loader: NativeLoader
    /** The folder of the offline files as a file address, without a slash at its end */
    root: string
    /** The folder of the saved manga chapters as a file address, without a slash at its end; missing: none */
    mangaRoot?: string
    /** Removes a folder with everything in it; a folder that is not there is fine */
    removeFolder: (address: string) => Promise<void>
    network: () => Promise<OfflineNetwork>
    /** Hears every change of the network from now on. The returned function ends that. */
    onNetwork: (listener: (network: OfflineNetwork) => void) => () => void
    /** Whether a file is there, asked off the app's thread; missing: the device cannot say, no picture counts as saved */
    has?: (address: string) => Promise<boolean>
    /**
     * Shows the notice at the end of an episode ("finished", or "failed" once no try is left). The device does it by
     * itself, the timers of the app stand still while it is not in front. Missing: no notice (the tests).
     */
    notify?: (item: OfflineItem, outcome: "finished" | "failed") => void
    /**
     * Asks the device to call the listener of `onWake` after about so many milliseconds, also when the app sleeps by
     * then (no download runs, the system has put the process to rest); null: not needed any more.
     */
    wakeIn?: (ms: number | null) => void
    onWake?: (listener: () => void) => () => void
    /** The server's folder of saved episodes as a file address, without a slash at its end; missing: none */
    oldRoot?: string
    /** The text of the server's list of saved episodes, read only; null: there is none */
    oldQueue?: () => Promise<string | null>
    /** The server's folder of saved manga chapters as a file address, without a slash at its end; missing: none */
    oldMangaRoot?: string
    /** The folders in the server's manga folder, read only: name, file names, text of `registry.json` (null: none) */
    oldManga?: () => Promise<OldChapterFolder[]>
    /** Writes one line to the app's log (the take-over at the start says what it did) */
    told?: (line: string) => void
    /** The free bytes of the storage the files go to; null or missing: the device cannot say */
    freeBytes?: () => Promise<number | null>
}

type SourceRequest = { mediaId: number, provider: string, episodeNumber: number, dubbed: boolean, server: string, quality: string, refresh: boolean }

export type OfflineEnvironment = {
    core: Pick<CoreEnvironment, "fetch" | "now" | "pause" | "database" | "unasked">
    device: OfflineDevice
    /** The sources of an episode from its provider, in the form of POST /onlinestream/episode-source */
    sources: (request: SourceRequest) => Promise<unknown>
    /**
     * An anime and its main episodes as the core builds them (library.ts animeWithEpisodes): how many are out, and the
     * episodes' titles and pictures. Missing: nothing is queued ahead ("Download next episodes automatically").
     */
    episodes?: (mediaId: number) => Promise<{ media: Json, episodes: Json[], out: number }>
    /** An episode was watched to its end: its progress goes to the lists as for the others (playback.ts offlineWatched) */
    watched?: (episode: { mediaId: number, episodeNumber: number, totalEpisodes: number }) => Promise<unknown>
}

export type Subtitle = { url: string, language: string, isDefault: boolean }

/** An address with what it needs to be loaded */
export type Direct = { url: string, type: string, headers: Record<string, string>, subtitles: Subtitle[] }

/**
 * How the files of an episode are found: `direct` is the address the player had open; without it the provider is asked.
 * `wanted`: the quality the user asked for, noted once the item names the one that is loaded.
 * `spare`: how many of the provider's sources refused before the one to take now; `others`: how many are left after it.
 * `kept`: what the parts on disk belong to (`markOf`); missing before the first run.
 */
/** `watched`: seen to its 80 % while the player still ran; gone once the player stopped */
export type Source = { direct?: Direct, old?: true, wanted?: string, spare?: number, others?: number, kept?: string, watched?: true }

/**
 * Not written down: `run` is where the loader's present run began (its first message), `handed` that the loader has the
 * request, `early` the end it reported before the queue had noted the start,
 * `host` whose source the run loads.
 */
export type Row = { item: OfflineItem, source: Source, tries: number, retryAt: number, run?: { since: number, bytes: number }, handed?: boolean, early?: LoaderEvent, host?: string, ending?: boolean, shown?: { of: OfflineItem, quality: string, retryAt: number | undefined, item: OfflineItem } }

export type Service = {
    environment: OfflineEnvironment
    rows: Map<string, Row>
    wifiOnly: boolean
    network: OfflineNetwork
    /** The episodes that hold a place: their source is being found or their files load */
    active: Set<string>
    /** The hosts that asked for a long wait, and until when: no episode takes a source there while it has another one */
    resting: Map<string, number>
    /** The episodes whose source could not be reached, one after the other without any data in between */
    broken: Set<string>
    /** Too many of them: no episode starts before this time; 0: nothing holds the queue */
    holdUntil: number
    /** The waits of the whole queue so far, each one longer than the last */
    holds: number
    /** The storage is full: nothing starts until the user goes on or removes something, or the app starts anew */
    full: boolean
    /** The latest start of each episode: an earlier one that is still on its way has nothing to say any more */
    turns: Map<string, number>
    /** The removals whose files are still being deleted: the same episode queued anew waits for them */
    leaving: Map<string, Promise<void>>
    ends: (() => void)[]
    retryTimer: ReturnType<typeof setTimeout> | null
    progressTimer: ReturnType<typeof setTimeout> | null
    /** The time the device was asked to come back at (the next try of an episode); 0: not asked */
    wakeAt: number
}
