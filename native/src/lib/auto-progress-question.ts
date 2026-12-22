// geschrieben nach: core/playback/progress-question.ts und der Entscheidung vom 22.12.2026 (die Antwort gilt pro Gerät, danach nie wieder fragen)

import { type UnsavedEpisode, onAutoProgressChosen, onUnsavedEpisode } from "@/core/playback/progress-question"
import { localStore } from "@/lib/storage"

/** This device's user answered the question or set the switch by hand (a device key, app-backup-keys.ts: never synced) */
const DECIDED_KEY = "seanime-mobile-auto-progress-decided"

export const autoProgressDecided = (): boolean => localStore.getItem(DECIDED_KEY) === "true"

export function noteAutoProgressDecided(): void {
    localStore.setItem(DECIDED_KEY, "true")
}

/** Calls `ask` for each episode no list got, until the user decided; setting the switch by hand decides too */
export function watchUnsavedEpisodes(ask: (episode: UnsavedEpisode) => void): () => void {
    const stopEpisodes = onUnsavedEpisode(episode => {
        if (!autoProgressDecided()) ask(episode)
    })
    const stopChoices = onAutoProgressChosen(noteAutoProgressDecided)
    return () => {
        stopEpisodes()
        stopChoices()
    }
}
