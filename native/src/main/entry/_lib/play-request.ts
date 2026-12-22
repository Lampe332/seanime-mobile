import type { AnimeEntryView } from "@/main/entry/_lib/anime-entry-view"
import { atom } from "jotai"

/** "Continue with episode N" on a streaming view: the view that shows the episodes starts it, then clears the request */
export type PlayRequest = { mediaId: number, episode: number, view: AnimeEntryView }

export const playRequestAtom = atom<PlayRequest | null>(null)
