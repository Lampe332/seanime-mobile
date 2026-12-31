// geschrieben nach: Plan „Account + Sync“ (Abschnitt 6.5 Takt) und lib/account/sync-clock.ts; Muster wie anilist-sync.tsx (AppState)

import { API_ENDPOINTS } from "@/api/endpoints"
import type { Status } from "@/api/types"
import { onCoreEvent } from "@/core"
import { TITLES_REFRESHED } from "@/core/library/library"
import { onAccountDataChange, refreshAccount, startAccountClock } from "@/lib/account/account-app"
import type { AppStateName, SyncClock } from "@/lib/account/sync-clock"
import { finishUnfinishedRestore } from "@/lib/backup/app-backup"
import { type QueryClient, type QueryKey, useQueryClient } from "@tanstack/react-query"
import { atom, getDefaultStore } from "jotai"
import React from "react"
import { AppState } from "react-native"

/** The secured storage threw while the account was read; the account screen offers "Try again" instead of "Loading…" */
export const accountLoadFailedAtom = atom(false)

/** Reads the account from the secured storage; a failure is kept in accountLoadFailedAtom, never thrown */
export async function retryAccountLoad(): Promise<void> {
    const store = getDefaultStore()
    try {
        await refreshAccount()
        store.set(accountLoadFailedAtom, false)
    }
    catch {
        store.set(accountLoadFailedAtom, true)
    }
}

const STATUS_KEY: string = API_ENDPOINTS.STATUS.GetStatus.key
const ASKS_ANILIST = new Set<string>([
    API_ENDPOINTS.MANGA.GetRawAnilistMangaCollection.key,
    API_ENDPOINTS.MANGA.GetRawAnilistMangaCollectionTags.key,
    API_ENDPOINTS.MANGA.GetMangaCollection.key,
    API_ENDPOINTS.MANGA.AnilistListManga.key,
])
const asksAnilist = (key: QueryKey) => typeof key[0] === "string" && (key[0].startsWith("ANILIST-") || ASKS_ANILIST.has(key[0]))

/**
 * The account's sync brought data: every screen reads again. What asks AniList does so only when the sync changed the
 * AniList account, or with the local lists, which are part of the data and are read on the device: each sync else asked
 * AniList for all lists anew.
 */
export async function reloadAfterSync(queryClient: QueryClient): Promise<void> {
    const user = () => queryClient.getQueryData<Status>([STATUS_KEY])?.user
    const before = user()
    void queryClient.invalidateQueries({ predicate: query => query.queryKey[0] !== STATUS_KEY && !asksAnilist(query.queryKey) })
    await queryClient.invalidateQueries({ queryKey: [STATUS_KEY] })
    const after = user()
    const same = !!before && !!after && !after.isSimulated && !before.isSimulated && before.viewer?.name === after.viewer?.name
    if (!same) await queryClient.invalidateQueries({ predicate: query => asksAnilist(query.queryKey) })
}

/** The account's sync clock for the whole app run (AppServices). Signed out it only reads the secured storage once. */
export function useAccountService() {
    const queryClient = useQueryClient()
    React.useEffect(() => {
        onAccountDataChange(() => void reloadAfterSync(queryClient))
        // AniList's late answers about titles of the home page (core/library/library.ts)
        const endTitles = onCoreEvent(event => {
            if (event.type === TITLES_REFRESHED) {
                void queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key] })
                void queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.ANIME_ENTRIES.GetAnimeEntry.key] })
            }
        })
        let clock: SyncClock | null = null
        let alive = true
        const every = (ms: number, run: () => void) => {
            const id = setInterval(run, ms)
            return () => clearInterval(id)
        }
        // before the sync: it must not upload a half-restored state
        void finishUnfinishedRestore().then(finished => {
            if (finished) void queryClient.invalidateQueries()
            return retryAccountLoad()
        }).finally(() => {
            if (alive) clock = startAccountClock(AppState.currentState as AppStateName, every)
        })
        const sub = AppState.addEventListener("change", state => clock?.appState(state as AppStateName))
        return () => {
            alive = false
            endTitles()
            sub.remove()
            clock?.stop()
        }
    }, [queryClient])
}
