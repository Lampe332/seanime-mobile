import { type PlayerTrack, readTrackList, toPlayerTrack } from "./player-logic"

/*
 * The subtitle files of an online stream. mpv fetches added files one after another on the thread that also takes the
 * track choice, pause and seek, so a dozen files in a row hold all of that back. Here the file that will be shown goes
 * in first, the rest follow one at a time.
 */

export type SubtitleFile = { src: string, label: string, language: string, default: boolean }
/** A file in mpv and the track it became */
export type LoadedSubtitle = SubtitleFile & { id: number }

type ListedTrack = Parameters<typeof toPlayerTrack>[0]

/** Before the list is read back: the read blocks until the file is in, and by then a usual one is */
const NEXT_FILE_MS = 400
/** ids of files that are not in mpv yet, above every id of mpv */
const PENDING_ID = 1_000_000

export type OnlineSubtitlesView = {
    addSubtitle: (src: string, flag: "select" | "auto", title: string, language: string) => Promise<unknown>
    getTrackList: () => Promise<ListedTrack[]>
}

/** Subtitles in the order of the source: embedded ones, its files, then any others (translations) */
export function inSourceOrder(tracks: PlayerTrack[], loaded: readonly LoadedSubtitle[], files: readonly SubtitleFile[]): PlayerTrack[] {
    const place = (track: PlayerTrack) => {
        if (!track.external) return -1
        const src = loaded.find(file => file.id === track.id)?.src
        const index = src === undefined ? -1 : files.findIndex(file => file.src === src)
        return index === -1 ? files.length : index
    }
    const subs = tracks.filter(track => track.type === "sub").sort((a, b) => place(a) - place(b) || a.id - b.id)
    return [...tracks.filter(track => track.type !== "sub"), ...subs]
}

/** The subtitle files of one load of one episode */
export function createOnlineSubtitles({ view, alive, files, pick, chosen, listed, show, select, ready, wait = ms => new Promise(r => setTimeout(r, ms)) }: {
    view: OnlineSubtitlesView
    /** the episode of this load still plays */
    alive: () => boolean
    /** the files the source has by now, in its order */
    files: () => readonly SubtitleFile[]
    /** the player's choice from these tracks: an id, -1 for off, null for mpv's own */
    pick: (tracks: PlayerTrack[]) => number | null
    /** the viewer has picked a subtitle in this episode */
    chosen: () => boolean
    /** the file's own tracks are known, before any subtitle file is fetched */
    listed: (tracks: PlayerTrack[]) => Promise<void>
    show: (tracks: PlayerTrack[], loaded: LoadedSubtitle[]) => void
    select: (id: number | null) => Promise<void>
    /** the first choice stands */
    ready: () => void
    wait?: (ms: number) => Promise<unknown>
}) {
    let list: PlayerTrack[] = []
    let known: SubtitleFile[] = []
    let loaded: LoadedSubtitle[] = []
    // tried once, also when it failed
    const added = new Set<string>()
    let shown: number | null | undefined
    let started = false
    let running = false

    const take = (tracks: PlayerTrack[], current?: SubtitleFile) => {
        const before = new Set(list.map(track => `${track.type}${track.id}`))
        const isNew = (track: PlayerTrack) => track.type === "sub" && !!track.external && !loaded.some(file => file.id === track.id)
        // a file that took longer than its read shows up in a later list
        for (const track of tracks.filter(isNew)) {
            const file = known.find(other => added.has(other.src) && other.label === track.title && !loaded.some(({ src }) => src === other.src))
            if (file) loaded = [...loaded, { ...file, id: track.id }]
        }
        // mpv may name it differently
        const others = tracks.filter(track => isNew(track) && !before.has(`${track.type}${track.id}`))
        if (current && others.length === 1 && !loaded.some(({ src }) => src === current.src)) loaded = [...loaded, { ...current, id: others[0].id }]
        list = tracks
        const ordered = inSourceOrder(list, loaded, files())
        show(ordered, [...loaded].sort((a, b) => a.id - b.id))
        return ordered
    }

    const add = async (file: SubtitleFile, flag: "select" | "auto") => {
        added.add(file.src)
        await view.addSubtitle(file.src, flag, file.label, file.language).catch(() => {})
        if (flag === "auto") await wait(NEXT_FILE_MS)
        if (!alive()) return null
        const tracks = await readTrackList(() => view.getTrackList(), alive, wait)
        if (!alive()) return null
        if (tracks.length) take(tracks.map(toPlayerTrack), file)
        return loaded.find(({ src }) => src === file.src)?.id ?? null
    }

    const learn = () => {
        const fresh = files().filter((file, index, all) => !known.some(({ src }) => src === file.src) && all.findIndex(({ src }) => src === file.src) === index)
        known = [...known, ...fresh]
        return fresh.length > 0
    }

    /** Picks among the tracks in mpv and the files still to come; those come after, so only a real wish moves the choice */
    const choose = async () => {
        const first = shown === undefined
        while (alive() && !chosen()) {
            const own = list.filter(track => !track.external || loaded.some(file => file.id === track.id))
            const pending = known.filter(file => !added.has(file.src))
            // the source's default counts only where the video brings no subtitles itself
            const useDefault = !own.some(track => track.type === "sub")
            const id = pick([...own, ...pending.map((file, index): PlayerTrack => ({
                id: PENDING_ID + index, type: "sub", lang: file.language, title: file.label, isDefault: useDefault && file.default, external: true,
            }))])
            const file = id === null ? (first ? pending.filter(other => other.default).at(-1) : undefined) : pending[id - PENDING_ID]
            if (!file) {
                if (first || (id !== null && id !== shown)) {
                    shown = id
                    await select(id)
                }
                return
            }
            const track = await add(file, "select")
            if (track === null) continue
            if (!alive() || chosen()) return
            shown = track
            await select(track)
            return
        }
    }

    const run = async () => {
        if (running) return
        running = true
        try {
            let picked = shown !== undefined
            while (alive()) {
                if (learn() || !picked) {
                    await choose()
                    if (!alive()) return
                    if (!picked) ready()
                    picked = true
                }
                const next = files().find(file => !added.has(file.src))
                if (!next) return
                await add(next, "auto")
            }
        } finally {
            running = false
        }
    }

    return {
        start: async () => {
            const tracks = (await readTrackList(() => view.getTrackList(), alive, wait)).map(toPlayerTrack)
            if (!alive()) return
            await listed(take(tracks))
            started = true
            if (alive()) await run()
        },
        /** The source has more files now */
        more: async () => {
            if (started) await run()
        },
        /** A track list read elsewhere, in the order to show */
        take,
    }
}
