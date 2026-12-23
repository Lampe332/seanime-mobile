import type { AL_AnimeCollection, Anime_LibraryCollection, Anime_LibraryCollectionEntry, Anime_LibraryCollectionList, Anime_PlaylistEpisode, Anime_WatchType, Nullish } from "@/api/generated/types"
import type { Translate } from "@/lib/app-language"

/* The playlist editor's rules (web playlists/lib/mobile-playlist-state.ts + playlist-list-modal.tsx), without the screen. */

export const MAX_PLAYLIST_EPISODES = 200

// Source preselected for new episodes: torrent before debrid before online streaming. Without the online
// fallback a setup with only online streaming showed "Choose source" and saved episodes the player can't start.
export function defaultPlaylistWatchType(sources: { torrent: boolean, debrid: boolean, online: boolean }): Anime_WatchType {
    return sources.torrent ? "torrent" : sources.debrid ? "debrid" : sources.online ? "online" : "" as Anime_WatchType
}

// Match the existing playlist identity, including special episode numbers.
export function samePlaylistEpisode(a: Nullish<Anime_PlaylistEpisode>, b: Nullish<Anime_PlaylistEpisode>) {
    if (!a || !b) return false
    return a.episode?.aniDBEpisode === b.episode?.aniDBEpisode
        && a.episode?.baseAnime?.id === b.episode?.baseAnime?.id
        && a.episode?.episodeNumber === b.episode?.episodeNumber
}

/**
 * Previous/next while a playlist runs (web video-core-playlist.tsx VideoCorePlaylistControl, onlinestream-page.tsx
 * goToNextEpisode/goToPreviousEpisode): the playlist's neighbours decide, not the anime's episodes, and the request
 * goes out as "current completed" like on the web (no progress question).
 */
export function playlistNavigation(
    next: Nullish<Anime_PlaylistEpisode>,
    previous: Nullish<Anime_PlaylistEpisode>,
    playEpisode: (which: "next" | "previous", isCurrentCompleted: boolean) => void,
) {
    return {
        hasNextEpisode: !!next,
        hasPreviousEpisode: !!previous,
        playEpisode: (which: "next" | "previous") => {
            if (which === "next" ? next : previous) playEpisode(which, true)
        },
    }
}

export function playlistEpisodeKey(a: Anime_PlaylistEpisode) {
    return a.episode?.aniDBEpisode + String(a.episode?.baseAnime?.id) + String(a.episode?.episodeNumber) + String(a.episode?.progressNumber) + String(
        a.episode?.localFile?.path)
}

/** The editor's draft: name and episodes in order, each with its source */
export type PlaylistDraft = { name: string, episodes: Anime_PlaylistEpisode[] }

/** Whether the draft differs from the playlist it was opened with (Back then asks before it drops the changes). */
export function playlistDraftChanged(opened: PlaylistDraft, draft: PlaylistDraft) {
    const episodes = (d: PlaylistDraft) => d.episodes.map(ep => `${playlistEpisodeKey(ep)}|${ep.watchType ?? ""}`).join("\n")
    return opened.name !== draft.name || episodes(opened) !== episodes(draft)
}

/**
 * Where hardware Back goes in the editor: one step up; from the editor to the list only without changes, else to the
 * question whether to drop them ("discard"); from that question back to the editor.
 */
export type PlaylistStep = "list" | "editor" | "anime" | "episodes" | "delete" | "discard"

export function playlistBackStep(step: PlaylistStep, changed: boolean): PlaylistStep | "close" {
    switch (step) {
        case "episodes": return "anime"
        case "anime":
        case "delete":
        case "discard": return "editor"
        case "editor": return changed ? "discard" : "list"
        case "list": return "close"
    }
}

/** Closing the sheet (swipe, X) asks the same question before the changes are dropped; closing the question answers it. */
export function playlistCloseStep(step: PlaylistStep, changed: boolean): "discard" | "close" {
    return changed && step !== "list" && step !== "discard" ? "discard" : "close"
}

/** The toast when the playlist starts an episode; specials carry AniDB numbers ("S1"), a film has none worth saying. */
export function playingEpisodeText(episode: Anime_PlaylistEpisode["episode"], t: Translate): string {
    const title = episode?.baseAnime?.title?.userPreferred ?? ""
    const special = /^S(\d+)$/.exec(episode?.aniDBEpisode ?? "")?.[1]
    if (special) return t(`Playing special ${special} of ${title}`, `Special ${special} von ${title} wird gespielt`)
    if (episode?.baseAnime?.format === "MOVIE" || !episode?.episodeNumber) return t(`Playing ${title}`, `${title} wird gespielt`)
    return t(`Playing episode ${episode.episodeNumber} of ${title}`, `Folge ${episode.episodeNumber} von ${title} wird gespielt`)
}

export function togglePlaylistEpisode(current: Anime_PlaylistEpisode[], episode: Anime_PlaylistEpisode) {
    if (current.some(n => samePlaylistEpisode(n, episode))) return current.filter(n => !samePlaylistEpisode(n, episode))
    if (current.length >= MAX_PLAYLIST_EPISODES) return current
    return [...current, episode]
}

export function selectPlaylistEpisodes(current: Anime_PlaylistEpisode[], available: Anime_PlaylistEpisode[]) {
    if (available.length && available.every(ep => current.some(n => samePlaylistEpisode(n, ep)))) {
        return current.filter(n => !available.some(ep => samePlaylistEpisode(n, ep)))
    }
    const result = [...current]
    for (const ep of available) {
        if (result.length >= MAX_PLAYLIST_EPISODES) break
        if (!result.some(n => samePlaylistEpisode(n, ep))) result.push(ep)
    }
    return result
}

export function movePlaylistEpisode(current: Anime_PlaylistEpisode[], index: number, direction: -1 | 1) {
    const to = index + direction
    if (index < 0 || to < 0 || index >= current.length || to >= current.length) return current
    const result = [...current]
    ;[result[index], result[to]] = [result[to], result[index]]
    return result
}

/** Protect the complete asynchronous mutation, including query invalidation, from same-frame taps. */
export function createPlaylistMutationGate() {
    let pending = false
    return async (action: () => Promise<unknown>) => {
        if (pending) return false
        pending = true
        try {
            await action()
            return true
        } finally {
            pending = false
        }
    }
}

/**
 * The library the editor picks from (playlist-list-modal.tsx): streamed anime (no files) join the "Current" list, so
 * playlists can hold torrent, debrid and online episodes too. The stream part holds only what is being watched, so the
 * planned and paused anime without files come from the user's lists; without them both filters stayed empty.
 */
export function playlistLibraryCollection(data: Anime_LibraryCollection | undefined, userLists?: AL_AnimeCollection): Anime_LibraryCollection | undefined {
    if (!data?.lists) return undefined
    if (!data.stream) return data
    const current = data.lists.find(n => n.type === "CURRENT")
    const entries: Anime_LibraryCollectionEntry[] = [...(current?.entries ?? [])]
    for (const anime of data.stream.anime ?? []) {
        if (!entries.some(e => e.mediaId === anime.id)) {
            entries.push({ media: anime, mediaId: anime.id, listData: data.stream.listData?.[anime.id], libraryData: undefined })
        }
    }
    const known = new Set([...entries, ...data.lists.flatMap(n => n.entries ?? [])].map(e => e?.mediaId))
    const others = data.lists.filter(n => n.type !== "CURRENT" && n.type !== "PLANNING" && n.type !== "PAUSED")
    const waiting = (["PLANNING", "PAUSED"] as const).map(status => {
        const own = data.lists!.find(n => n.type === status)
        const added: Anime_LibraryCollectionEntry[] = []
        for (const { media, progress, score, repeat, status: entryStatus } of userLists?.MediaListCollection?.lists?.flatMap(n => n.entries ?? []) ?? []) {
            if (!media || entryStatus !== status || known.has(media.id)) continue
            known.add(media.id)
            added.push({ media, mediaId: media.id, listData: { progress, score, repeat, status }, libraryData: undefined })
        }
        return { ...own, type: status, status, entries: [...(own?.entries ?? []), ...added] } as Anime_LibraryCollectionList
    })
    return {
        ...data,
        lists: [{ type: "CURRENT", status: "CURRENT", entries } as Anime_LibraryCollectionList, ...waiting, ...others],
    }
}

/** The editor's anime list: Current/Paused/Planning (one of them, or all), each anime once, matching the search in any title */
export function playlistAnimeChoices(collection: Anime_LibraryCollection | undefined, category: string, search: string) {
    const needle = search.trim().toLowerCase()
    const seen = new Set<number>()
    return collection?.lists?.filter(n => ["CURRENT", "PLANNING", "PAUSED"].includes(n.type ?? "") && (needle || category === "-" || n.type === category))
        .flatMap(n => n.entries ?? [])
        .filter((n): n is Anime_LibraryCollectionEntry => {
            if (!n || seen.has(n.mediaId)) return false
            if (needle && !Object.values(n.media?.title ?? {}).some(title => typeof title === "string" && title.toLowerCase().includes(needle))) return false
            seen.add(n.mediaId)
            return true
        }) ?? []
}
