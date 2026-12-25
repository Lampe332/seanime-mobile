import { useGetLibraryCollection } from "@/api/hooks/anime_collection.hooks"
import { useGetMangaCollection } from "@/api/hooks/manga.hooks"
import { animeLibraryCollectionAtom } from "@/main/_atoms/anime-library-collection.atoms"
import { mangaCollectionAtom } from "@/main/_atoms/manga-collection.atoms"
import { type PrimitiveAtom, useSetAtom } from "jotai"
import { useEffect } from "react"

/** Keeps an atom at a query's last good answer, for the cards that look their entry up */
function useMirror<T>({ status, data }: { status: string, data: T | undefined }, target: PrimitiveAtom<T | undefined>) {
    const store = useSetAtom(target)
    useEffect(() => {
        if (status === "success") store(() => data)
    }, [status, data, store])
}

export function useAnimeLibraryCollectionLoader() {
    useMirror(useGetLibraryCollection(), animeLibraryCollectionAtom)
}

export function useMangaCollectionLoader() {
    useMirror(useGetMangaCollection(), mangaCollectionAtom)
}
