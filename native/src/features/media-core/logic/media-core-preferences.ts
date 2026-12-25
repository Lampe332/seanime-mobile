import { followStore, localStore } from "@/lib/storage"
import { atomWithStorage } from "jotai/utils"

export interface MediaCorePreferences {
    version: number
    autoPlay: boolean
    autoNext: boolean
    volume: number
    /** 1 = off, 3 = 300% */
    volumeBoost: number
    muted: boolean
    playbackRate: number
    autoSkip: boolean
    /** comma separated, see media-core-chapters.ts */
    skipPatterns: string
    timestampMode: "elapsed" | "remaining"
}

const KEY = "sea-media-core-preferences"
const VERSION = 3

const DEFAULTS: MediaCorePreferences = {
    version: VERSION,
    // an episode opened on a page waits for Play; "Continue" and the next episode start anyway
    autoPlay: false,
    autoNext: true,
    volume: 1,
    volumeBoost: 1,
    muted: false,
    playbackRate: 1,
    autoSkip: false,
    skipPatterns: "",
    timestampMode: "elapsed",
}

/** Where each value lived before the players shared one object; the first key that is there counts */
const FORMER_KEYS: Partial<Record<keyof MediaCorePreferences, string[]>> = {
    autoPlay: ["sea-video-core-auto-play", "sea-mpv-core-auto-play"],
    autoNext: ["sea-video-core-auto-next", "sea-mpv-core-auto-next"],
    volume: ["sea-video-core-volume", "sea-mpv-core-volume"],
    muted: ["sea-video-core-muted", "sea-mpv-core-muted"],
    playbackRate: ["sea-video-core-playback-rate", "sea-mpv-core-playback-rate"],
    autoSkip: ["sea-video-core-auto-skip-op-ed", "sea-mpv-core-auto-skip"],
    timestampMode: ["sea-video-core-timestamp-type"],
}

function save(preferences: MediaCorePreferences): MediaCorePreferences {
    try {
        localStore.setItem(KEY, JSON.stringify(preferences))
    }
    catch (error) {
        console.error(`Failed to save ${KEY}`, error)
    }
    return preferences
}

function fromFormerKeys(): MediaCorePreferences {
    const found = Object.entries(FORMER_KEYS).flatMap(([field, keys]) => {
        const raw = keys.map(key => localStore.getItem(key)).find(value => value !== null)
        if (raw === undefined || raw === null) return []
        try {
            return [[field, JSON.parse(raw)]]
        }
        catch {
            return []
        }
    })
    return { ...DEFAULTS, ...Object.fromEntries(found) }
}

function readStored(): Partial<MediaCorePreferences> | null {
    try {
        return JSON.parse(localStore.getItem(KEY) ?? "null") as Partial<MediaCorePreferences> | null
    }
    catch (error) {
        console.error(`Failed to parse ${KEY}`, error)
        return null
    }
}

function load(): MediaCorePreferences {
    const stored = readStored()
    if (!stored || ![1, 2, VERSION].includes(stored.version as number)) return save(fromFormerKeys())

    const current = stored.version === VERSION
    const patternsValid = typeof stored.skipPatterns === "string"
    const preferences: MediaCorePreferences = { ...DEFAULTS, ...stored, version: VERSION }
    // it was on by default before version 3, so an old "on" was nobody's choice
    if (!current) preferences.autoPlay = false
    if (!patternsValid) preferences.skipPatterns = ""
    if (typeof preferences.volumeBoost !== "number") preferences.volumeBoost = 1
    return current && patternsValid ? preferences : save(preferences)
}

export const mediaCorePreferencesAtom = atomWithStorage<MediaCorePreferences>(KEY, DEFAULTS, {
    getItem: load,
    setItem: (key, value) => localStore.setItem(key, JSON.stringify(value)),
    removeItem: key => localStore.removeItem(key),
}, { getOnInit: true })

followStore(KEY, mediaCorePreferencesAtom, load)
