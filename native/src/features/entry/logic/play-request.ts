import type { AnimeEntryView } from "@/features/entry/logic/anime-entry-view"
import { atom } from "jotai"

/** "Continue with episode N" on a streaming view: the view that shows the episodes starts it, then clears the request */
export type PlayRequest = {
    mediaId: number
    episode: number
    view: AnimeEntryView
    /** set from elsewhere (the player's "Try again"): the anime page is still on its way and first opens this view */
    opening?: boolean
}

export const playRequestAtom = atom<PlayRequest | null>(null)

/**
 * What the anime page does with a request: one from its own head goes once the page or its view changed; an `opening` one
 * waits for the page, opens its view and is an ordinary one from then on.
 */
export function playRequestStep(request: PlayRequest, page: {
    focused: boolean, ready: boolean, mediaId: string | null, view: AnimeEntryView, available: boolean
}): { request: PlayRequest | null, openView: boolean } {
    const here = page.focused && String(request.mediaId) === page.mediaId
    if (!request.opening) return { request: here && page.view === request.view ? request : null, openView: false }
    if (!here || !page.ready) return { request, openView: false }
    if (!page.available) return { request: null, openView: false }
    if (page.view !== request.view) return { request, openView: true }
    return { request: { mediaId: request.mediaId, episode: request.episode, view: request.view }, openView: false }
}
