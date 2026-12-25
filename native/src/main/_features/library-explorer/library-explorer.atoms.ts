
import { atom } from "jotai"
import { useSetAtom } from "jotai/react"

export const libraryExplorer_drawerOpenAtom = atom(false)

export const libraryExplorer_openDirectoryAtom = atom<string | null>(null)

export function useLibraryExplorer() {
    const setOpen = useSetAtom(libraryExplorer_drawerOpenAtom)
    const setOpenDirInLibraryExplorer = useSetAtom(libraryExplorer_openDirectoryAtom)
    return {
        // The web app waited 200 ms for the card menu to close; the native menu closes before its item runs.
        openDirInLibraryExplorer: (path: string) => {
            setOpenDirInLibraryExplorer(path)
            setOpen(true)
        },
    }
}
