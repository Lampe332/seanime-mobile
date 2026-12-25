import { atom, useSetAtom } from "jotai"
import { useCallback } from "react"

export const libraryExplorerDrawerOpenAtom = atom(false)

/** The folder the drawer shows when it opens */
export const libraryExplorerOpenDirectoryAtom = atom<string | null>(null)

export function useLibraryExplorer() {
    const setOpen = useSetAtom(libraryExplorerDrawerOpenAtom)
    const setDirectory = useSetAtom(libraryExplorerOpenDirectoryAtom)
    // stable, as the search screen builds its menu around it
    const openDirInLibraryExplorer = useCallback((path: string) => {
        setDirectory(path)
        setOpen(true)
    }, [setDirectory, setOpen])
    return { openDirInLibraryExplorer }
}
