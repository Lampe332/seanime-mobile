// geschrieben nach: mediaserver.hooks.ts; die Routen sind core/stremio/addons.ts

import { useQueryClient } from "@tanstack/react-query"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { coreErrorText } from "@/api/client/core-error-text"
import type { Translate } from "@/lib/app-language"
import { useServerMutation, useServerQuery } from "../client/requests"

/*
 * The stream addons of the extensions page. Their routes are the app's own, so they have their own list here
 * instead of the generated endpoints.ts (core.test.ts reads both).
 */

export const STREMIO_ENDPOINTS = {
    GetStremioAddons: { key: "STREMIO-get-addons", methods: ["GET"] as const, endpoint: "/api/v1/stremio/addons" },
    AddStremioAddon: { key: "STREMIO-add-addon", methods: ["POST"] as const, endpoint: "/api/v1/stremio/addons" },
    UpdateStremioAddon: { key: "STREMIO-update-addon", methods: ["PATCH"] as const, endpoint: "/api/v1/stremio/addons" },
    RemoveStremioAddon: { key: "STREMIO-remove-addon", methods: ["DELETE"] as const, endpoint: "/api/v1/stremio/addons" },
}

/** The online streaming provider id of an addon starts with this (core/stremio/addons.ts) */
export const STREMIO_PROVIDER_PREFIX = "stremio-addon:"

export const STREMIO_ADDONS_MAX = 10

export function isStremioProvider(provider: string | null | undefined): boolean {
    return !!provider?.startsWith(STREMIO_PROVIDER_PREFIX)
}

/** An addon as the core lists it: never its link, only the host (core/stremio/addons.ts `ListedAddon`) */
export type StremioAddon = { id: string, name: string, version: string, host: string, enabled: boolean }

/** A torrent an addon found for an episode (core/stremio/streams.ts `StremioTorrent`) */
export type StremioTorrent = { infoHash: string, fileIndex: number | null, name: string, title: string, trackers: string[] }

export type AddStremioAddon_Variables = { url: string }
export type UpdateStremioAddon_Variables = { id: string, enabled?: boolean, index?: number }
export type RemoveStremioAddon_Variables = { id: string }

/** Before the addon's own error text (core/stremio/provider.ts ADDON_SAYS) */
const ADDON_SAYS = "The addon says: "

/** A core error of the addons in the app language; the plan's texts for the ones the user meets most */
export function stremioErrorText(message: string, t: Translate): string {
    if (message.startsWith(ADDON_SAYS)) {
        const said = message.slice(ADDON_SAYS.length)
        return t(`The addon says: ${said}`, `Das Addon meldet: ${said}`)
    }
    switch (message) {
        case "This is not a valid addon link": return t("This is not a valid add-on link.", "Das ist kein gültiger Addon-Link.")
        case "Outside your home network an addon link needs https":
            return t("Outside your home network an add-on link needs https.", "Außerhalb deines Heimnetzes braucht ein Addon-Link https.")
        case "This addon has to be set up on its own page first":
            return t("This add-on has to be set up on its own page first. Then paste the link you get there.",
                "Dieses Addon muss zuerst auf seiner eigenen Seite eingerichtet werden. Füge danach den Link von dort ein.")
        case "This addon gives no streams (only catalogs or metadata)":
            return t("This add-on gives no streams (only catalogs or metadata).", "Dieses Addon liefert keine Streams (nur Kataloge oder Metadaten).")
        case "The addon did not answer in time":
            return t("The add-on did not answer in time. Try again later.", "Das Addon hat nicht rechtzeitig geantwortet. Versuch es später noch einmal.")
        case "The addon's answer is not valid":
            return t("The add-on gave an answer the app cannot read.", "Das Addon hat eine Antwort geschickt, die die App nicht lesen kann.")
        case "This addon does not know this anime": return t("This add-on does not know this anime.", "Dieses Addon kennt diesen Anime nicht.")
        case "The addon found no streams for this episode":
            return t("The add-on found no streams for this episode.", "Das Addon hat für diese Folge keine Streams gefunden.")
        case "You can add up to 10 addons": return t("You can add up to 10 add-ons.", "Du kannst bis zu 10 Addons hinzufügen.")
        case "The addon list cannot be read": return t("The add-on list cannot be read.", "Die Addon-Liste lässt sich nicht lesen.")
        case "Not needed for addons: they find the anime by its ID":
            return t("Not needed for add-ons: they find the anime by its ID.", "Bei Addons nicht nötig: Sie finden den Anime über seine ID.")
        default: return coreErrorText(message)
    }
}

/** Why a link could not be added: for a wrong or unreachable link the text says what to check (the same errors of a stream request keep theirs) */
export function addonLinkErrorText(message: string | null, t: Translate): string {
    if (message && /^The addon answered with status (404|410)$/.test(message)) {
        return t("There is no add-on at this link. Copy the link from the add-on's page again.", "Unter diesem Link gibt es kein Addon. Kopiere den Link noch einmal von der Seite des Addons.")
    }
    if (!message || message === "The addon could not be reached") {
        return t("The add-on could not be reached. Check the link and your connection.", "Das Addon war nicht erreichbar. Prüfe den Link und deine Verbindung.")
    }
    return stremioErrorText(message, t)
}

/** The shown names by addon id: a second addon of the same name gets "(2)". Never the link's path, it can hold keys. */
export function addonNames(addons: Pick<StremioAddon, "id" | "name">[]): Map<string, string> {
    const seen = new Map<string, number>()
    return new Map(addons.map(({ id, name }) => {
        const count = (seen.get(name) ?? 0) + 1
        seen.set(name, count)
        return [id, count > 1 ? `${name} (${count})` : name]
    }))
}

/** The `error` field of a failed request, if the server sent one */
export function serverErrorOf(error: unknown): string | null {
    const text = (error as { response?: { data?: { error?: unknown } } } | null)?.response?.data?.error
    return typeof text === "string" && text ? text : null
}

export function useStremioAddons() {
    return useServerQuery<StremioAddon[]>({
        endpoint: STREMIO_ENDPOINTS.GetStremioAddons.endpoint,
        method: STREMIO_ENDPOINTS.GetStremioAddons.methods[0],
        queryKey: [STREMIO_ENDPOINTS.GetStremioAddons.key],
        enabled: true,
    })
}

/** Every change answers with the new list; it replaces the kept one, and the providers of the streaming page change with it */
function useKeepAddons() {
    const queryClient = useQueryClient()
    return (addons: StremioAddon[] | undefined) => {
        if (addons) queryClient.setQueryData([STREMIO_ENDPOINTS.GetStremioAddons.key], addons)
        else void queryClient.invalidateQueries({ queryKey: [STREMIO_ENDPOINTS.GetStremioAddons.key] })
        void queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.EXTENSIONS.ListOnlinestreamProviderExtensions.key] })
    }
}

export function useAddStremioAddon() {
    const keep = useKeepAddons()
    return useServerMutation<StremioAddon[], AddStremioAddon_Variables>({
        endpoint: STREMIO_ENDPOINTS.AddStremioAddon.endpoint,
        method: STREMIO_ENDPOINTS.AddStremioAddon.methods[0],
        mutationKey: [STREMIO_ENDPOINTS.AddStremioAddon.key],
        onSuccess: async data => keep(data),
        // the sheet shows why under the field, in the app's language
        onError: async () => undefined,
    })
}

export function useUpdateStremioAddon() {
    const keep = useKeepAddons()
    return useServerMutation<StremioAddon[], UpdateStremioAddon_Variables>({
        endpoint: STREMIO_ENDPOINTS.UpdateStremioAddon.endpoint,
        method: STREMIO_ENDPOINTS.UpdateStremioAddon.methods[0],
        mutationKey: [STREMIO_ENDPOINTS.UpdateStremioAddon.key],
        onSuccess: async data => keep(data),
        onError: async () => undefined,
    })
}

export function useRemoveStremioAddon() {
    const keep = useKeepAddons()
    return useServerMutation<StremioAddon[], RemoveStremioAddon_Variables>({
        endpoint: STREMIO_ENDPOINTS.RemoveStremioAddon.endpoint,
        method: STREMIO_ENDPOINTS.RemoveStremioAddon.methods[0],
        mutationKey: [STREMIO_ENDPOINTS.RemoveStremioAddon.key],
        onSuccess: async data => keep(data),
        onError: async () => undefined,
    })
}

/** The reason of a failed source request in the app language */
export function sourceErrorInAppLanguage(message: string | null | undefined, t: Translate): string | null | undefined {
    return message ? stremioErrorText(message, t) : message
}
