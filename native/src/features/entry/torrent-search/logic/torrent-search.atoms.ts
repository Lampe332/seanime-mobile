import { atom } from "jotai"

// The web app defined these next to its drawer/container components (torrent-search-drawer.tsx,
// torrent-search-container.tsx); the native sheet (E2) and the search hook share them from here.
export const torrentSearchSelectionAtom = atom<TorrentSelectionType | undefined>(undefined)
export const torrentSearchSelectionEpisodeAtom = atom<number | undefined>(undefined)

export type TorrentSelectionType =
    "torrentstream-select"
    | "torrentstream-select-file"
    | "debridstream-select"
    | "debridstream-select-file"
    | "download"

