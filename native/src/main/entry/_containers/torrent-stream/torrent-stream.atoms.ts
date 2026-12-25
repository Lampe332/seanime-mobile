import type { Anime_Episode, DebridClient_StreamState } from "@/api/generated/types"
import { atomWithStorage } from "@/lib/storage"
import type { AutoSelectChoice } from "@/main/entry/_containers/torrent-stream/_lib/auto-select-choice"
import { atom, useAtom } from "jotai"

// --- torrent streaming

export const __torrentstream__loadingStateAtom = atom<string | null>(null)
export const __torrentstream__isLoadedAtom = atom<boolean>(false)

/** The core picks the file of a torrent the user chose */
export const __torrentStream_autoSelectFileAtom = atomWithStorage<boolean>("sea-torrentstream-auto-select-file", true)
/** "Pick the best torrent" as it stands on the open page */
export const __torrentStream_currentSessionAutoSelectAtom = atom(false)
/** The same switch as the user last left it; leaving the page does not turn it back */
export const __torrentStream_autoSelectChoiceAtom = atomWithStorage<AutoSelectChoice | null>("sea-torrentstream-auto-select-choice", null)

// --- debrid streaming

export const __debridstream_stateAtom = atom<DebridClient_StreamState | null>(null)

/** true: the core picks the file. The key says the opposite, but it holds the users' choice and has to stay */
export const __debridStream_autoSelectFileAtom = atomWithStorage<boolean>("sea-debridstream-manually-select-file", false)
export const __debridStream_currentSessionAutoSelectAtom = atom(false)
export const __debridStream_autoSelectChoiceAtom = atomWithStorage<AutoSelectChoice | null>("sea-debridstream-auto-select-choice", null)

// --- both

const sheetEpisodeAtom = atom<Anime_Episode | null>(null)

/** The episode the stream sheet was opened for */
export function useTorrentSearchSelectedStreamEpisode() {
    const [torrentSearchStreamEpisode, setTorrentSearchStreamEpisode] = useAtom(sheetEpisodeAtom)
    return { torrentSearchStreamEpisode, setTorrentSearchStreamEpisode }
}
