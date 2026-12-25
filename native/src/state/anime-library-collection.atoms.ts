import { AnimeLibrary, AnimeLibraryEntry } from "@/api/types"
import { atom } from "jotai"
import { atomFamily } from "jotai-family"

export const animeLibraryCollectionAtom = atom<AnimeLibrary | undefined>(undefined)

const animeLibraryEntryIndexAtom = atom<Record<number, AnimeLibraryEntry>>((get) => {
    const index: Record<number, AnimeLibraryEntry> = {}

    get(animeLibraryCollectionAtom)?.lists?.forEach(list => {
        list.entries?.forEach(entry => {
            if (!entry) {
                return
            }

            index[entry.mediaId] = entry
        })
    })

    return index
})

export const getAnimeLibraryEntryAtom = atomFamily((mediaId: number) => atom((get) => get(animeLibraryEntryIndexAtom)[mediaId]))
