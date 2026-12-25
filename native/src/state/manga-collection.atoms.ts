import { MangaShelf, MangaShelfEntry } from "@/api/types"
import { atom } from "jotai"
import { atomFamily } from "jotai-family"

export const mangaCollectionAtom = atom<MangaShelf | undefined>(undefined)

const mangaCollectionEntryIndexAtom = atom<Record<number, MangaShelfEntry>>((get) => {
    const index: Record<number, MangaShelfEntry> = {}

    get(mangaCollectionAtom)?.lists?.forEach(list => {
        list.entries?.forEach(entry => {
            if (!entry) {
                return
            }

            index[entry.mediaId] = entry
        })
    })

    return index
})

export const getMangaCollectionEntryAtom = atomFamily((mediaId: number) => atom((get) => get(mangaCollectionEntryIndexAtom)[mediaId]))
