import { atom } from "jotai"

// Shared by the torrent sheet and the search hook.
export const torrentSearchSelectionAtom = atom<TorrentSelectionType | undefined>(undefined)
export const torrentSearchSelectionEpisodeAtom = atom<number | undefined>(undefined)

export type TorrentSelectionType =
    "torrentstream-select"
    | "torrentstream-select-file"
    | "debridstream-select"
    | "debridstream-select-file"
    | "download"

