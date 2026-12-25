import { atom, useSetAtom } from "jotai"
import { useCallback } from "react"

export const libraryExplorer_drawerOpenAtom = atom(false)

/** The folder the drawer shows when it opens */
export const libraryExplorer_openDirectoryAtom = atom<string | null>(null)

export function useLibraryExplorer() {
    const setOpen = useSetAtom(libraryExplorer_drawerOpenAtom)
    const setDirectory = useSetAtom(libraryExplorer_openDirectoryAtom)
    // stable, as the search screen builds its menu around it
    const openDirInLibraryExplorer = useCallback((path: string) => {
        setDirectory(path)
        setOpen(true)
    }, [setDirectory, setOpen])
    return { openDirInLibraryExplorer }
}
