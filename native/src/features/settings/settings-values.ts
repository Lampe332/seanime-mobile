import { useServerMutation } from "@/api/client/requests"
import type { PatchSettingInput, SaveThemeSettingsInput } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { ThemeSettings, Status } from "@/api/types"
import { toast } from "@/components/ui/toast/toast-store"
import { type Translate, useTr } from "@/lib/language/app-language"
import { THEME_DEFAULT_VALUES } from "@/lib/theme/theme-hooks"
import { serverStatusAtom } from "@/state/server-status.atoms"
import { useServerStatus } from "@/state/use-server-status"
import { useQueryClient } from "@tanstack/react-query"
import { atom, useAtomValue, useSetAtom, useStore } from "jotai"
import get from "lodash/get"
import React from "react"


/*
 * Saving of the settings: every change is stored at once, without a Save button. App settings are saved one value at
 * a time by their path, the theme as the stored theme with the changed fields; a row shows the new value while it
 * saves and falls back to the stored one with a toast when saving fails.
 */

/** Values being saved, by "settings:<path>", "theme:<field>" or "<row>:<field>" (torrent streaming, debrid) */
export const pendingAtom = atom<Record<string, unknown>>({})

/**
 * One save at a time: the server reads, changes and writes back the whole settings row per request, so two saves at once
 * could undo each other; theme saves send the whole theme as well.
 */
let saveQueue: Promise<unknown> = Promise.resolve()
export function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const next = saveQueue.then(job, job)
    saveQueue = next.catch(() => undefined)
    return next
}

export function usePending() {
    const setPending = useSetAtom(pendingAtom)
    const begin = React.useCallback((entries: Record<string, unknown>) => setPending(pending => ({ ...pending, ...entries })), [setPending])
    // A newer change of the same value keeps its own entry
    const end = React.useCallback((entries: Record<string, unknown>) => setPending(pending => {
        const next = { ...pending }
        for (const [key, value] of Object.entries(entries)) if (Object.is(next[key], value)) delete next[key]
        return next
    }), [setPending])
    return { begin, end }
}

export function saveFailed(t: Translate) {
    toast.error(t("The setting could not be saved. Try again.", "Die Einstellung konnte nicht gespeichert werden. Versuch es noch einmal."))
}

/** Saves one server setting by its JSON path ("library.autoUpdateProgress"); resolves to whether it was stored. */
export function useSaveSetting() {
    const t = useTr()
    const qc = useQueryClient()
    const store = useStore()
    const { begin, end } = usePending()
    const { mutateAsync } = useServerMutation<Status, PatchSettingInput>({
        endpoint: API_ENDPOINTS.SETTINGS.PatchSetting.endpoint,
        method: API_ENDPOINTS.SETTINGS.PatchSetting.methods[0],
        mutationKey: [API_ENDPOINTS.SETTINGS.PatchSetting.key],
        // The toast below says it in the app language
        onError: () => {},
    })
    return React.useCallback(async (path: string, value: unknown) => {
        const entries = { [`settings:${path}`]: value }
        begin(entries)
        try {
            const status = await enqueue(() => mutateAsync({ path, value }))
            if (status) {
                store.set(serverStatusAtom, status)
                qc.setQueryData([API_ENDPOINTS.STATUS.GetStatus.key], status)
            }
            for (const key of [
                API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key,
                API_ENDPOINTS.ANIME_ENTRIES.GetMissingEpisodes.key,
            ]) void qc.invalidateQueries({ queryKey: [key] })
            return true
        }
        catch {
            saveFailed(t)
            return false
        }
        finally {
            end(entries)
        }
    }, [begin, end, mutateAsync, qc, store, t])
}

/**
 * Saves theme fields on top of the stored theme; starting from form defaults would store a default for every empty
 * field.
 */
export function useSaveTheme() {
    const t = useTr()
    const qc = useQueryClient()
    const store = useStore()
    const { begin, end } = usePending()
    const { mutateAsync } = useServerMutation<ThemeSettings, SaveThemeSettingsInput>({
        endpoint: API_ENDPOINTS.THEME.UpdateTheme.endpoint,
        method: API_ENDPOINTS.THEME.UpdateTheme.methods[0],
        mutationKey: [API_ENDPOINTS.THEME.UpdateTheme.key, "settings-phone"],
        onError: () => {},
    })
    return React.useCallback(async (patch: Partial<ThemeSettings>) => {
        const entries = Object.fromEntries(Object.entries(patch).map(([field, value]) => [`theme:${field}`, value]))
        begin(entries)
        try {
            const theme = await enqueue(() => {
                const stored = store.get(serverStatusAtom)?.themeSettings
                // Fields still being saved by an earlier change go along, so this save cannot undo them
                const pending = Object.fromEntries(Object.entries(store.get(pendingAtom))
                    .filter(([key]) => key.startsWith("theme:")).map(([key, value]) => [key.slice(6), value]))
                return mutateAsync({ theme: { ...stored, ...pending, ...patch } as ThemeSettings })
            })
            const status = store.get(serverStatusAtom)
            if (theme && status) {
                const next = { ...status, themeSettings: theme }
                store.set(serverStatusAtom, next)
                qc.setQueryData([API_ENDPOINTS.STATUS.GetStatus.key], next)
            }
            return true
        }
        catch {
            saveFailed(t)
            return false
        }
        finally {
            end(entries)
        }
    }, [begin, end, mutateAsync, qc, store, t])
}

/** A server setting as shown: the value being saved, else the stored one. */
export function useSettingValue<T>(path: string, fallback: T): T {
    const status = useServerStatus()
    const pending = useAtomValue(pendingAtom)
    const key = `settings:${path}`
    if (key in pending) return pending[key] as T
    return (get(status?.settings, path) ?? fallback) as T
}

/** A theme field as shown: the value being saved, else the stored one, else the app's default (as useThemeSettings reads it). */
export function useThemeValue<K extends Exclude<keyof ThemeSettings, "id">>(field: K): ThemeSettings[K] {
    const status = useServerStatus()
    const pending = useAtomValue(pendingAtom)
    const key = `theme:${field}`
    if (key in pending) return pending[key] as ThemeSettings[K]
    const stored = status?.themeSettings?.[field]
    const fallback = THEME_DEFAULT_VALUES[field] as ThemeSettings[K]
    if (stored === undefined || stored === null || typeof stored !== typeof fallback) return fallback
    if (typeof fallback === "string" && stored === "" && fallback !== "") return fallback
    return stored
}
