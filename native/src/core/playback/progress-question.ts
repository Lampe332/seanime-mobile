// geschrieben nach: core/playback/playback.ts (wann eine Folge gesehen ist) und der Entscheidung vom 22.12.2026 (einmalige Frage, wenn "Update progress automatically" aus ist)

/*
 * "Update progress automatically" is off: an episode watched to its end goes to no list. The core tells it here, and the
 * app may ask once whether such episodes should go there (lib/anilist/auto-progress-question.ts). The core also tells when the
 * switch was set by hand; a value that came with the account's sync or a backup is not told.
 */

/** An episode watched to its end that no list got; `service`: the list it would go to */
export type UnsavedEpisode = { mediaId: number, episodeNumber: number, totalEpisodes: number, service: "anilist" | "mal" }

const episodeListeners = new Set<(episode: UnsavedEpisode) => void>()
const choiceListeners = new Set<() => void>()

export function onUnsavedEpisode(listener: (episode: UnsavedEpisode) => void): () => void {
    episodeListeners.add(listener)
    return () => void episodeListeners.delete(listener)
}

export function onAutoProgressChosen(listener: () => void): () => void {
    choiceListeners.add(listener)
    return () => void choiceListeners.delete(listener)
}

export function tellUnsavedEpisode(episode: UnsavedEpisode): void {
    for (const listener of [...episodeListeners]) listener(episode)
}

export function tellAutoProgressChosen(): void {
    for (const listener of [...choiceListeners]) listener()
}
