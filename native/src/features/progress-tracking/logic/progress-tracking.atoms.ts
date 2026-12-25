import { atom } from "jotai"

/*
 * From manual-progress-tracking.tsx: the external player link that is playing, kept for the manual progress tracking
 * button (its UI comes with the player).
 */
export const currentPlayerLinkAtom = atom<string | null>(null)
