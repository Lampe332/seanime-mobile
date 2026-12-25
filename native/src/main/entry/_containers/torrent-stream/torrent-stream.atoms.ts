import type { AnimeEpisode, DebridStreamState } from "@/api/types"
import { atomWithStorage } from "@/lib/storage"
import type { AutoSelectChoice } from "@/main/entry/_containers/torrent-stream/_lib/auto-select-choice"
import { atom, useAtom } from "jotai"

// --- torrent streaming

export const torrentStreamLoadingStateAtom = atom<string | null>(null)
export const torrentStreamIsLoadedAtom = atom<boolean>(false)

/** The core picks the file of a torrent the user chose */
export const torrentStreamAutoSelectFileAtom = atomWithStorage<boolean>("sea-torrentstream-auto-select-file", true)
/** "Pick the best torrent" as it stands on the open page */
export const torrentStreamCurrentSessionAutoSelectAtom = atom(false)
/** The same switch as the user last left it; leaving the page does not turn it back */
export const torrentStreamAutoSelectChoiceAtom = atomWithStorage<AutoSelectChoice | null>("sea-torrentstream-auto-select-choice", null)

// --- debrid streaming

export const debridStreamStateAtom = atom<DebridStreamState | null>(null)

/** true: the core picks the file. The key says the opposite, but it holds the users' choice and has to stay */
export const debridStreamAutoSelectFileAtom = atomWithStorage<boolean>("sea-debridstream-manually-select-file", false)
export const debridStreamCurrentSessionAutoSelectAtom = atom(false)
export const debridStreamAutoSelectChoiceAtom = atomWithStorage<AutoSelectChoice | null>("sea-debridstream-auto-select-choice", null)

// --- both

const sheetEpisodeAtom = atom<AnimeEpisode | null>(null)

/** The episode the stream sheet was opened for */
export function useTorrentSearchSelectedStreamEpisode() {
    const [torrentSearchStreamEpisode, setTorrentSearchStreamEpisode] = useAtom(sheetEpisodeAtom)
    return { torrentSearchStreamEpisode, setTorrentSearchStreamEpisode }
}
