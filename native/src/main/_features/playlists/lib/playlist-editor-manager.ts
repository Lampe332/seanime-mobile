import { atom, useAtom } from "jotai"

const editorOpenAtom = atom(false)
const animeAtom = atom<number | null>(null)
/** AniDB number of the episode to add */
const episodeAtom = atom<string | null>(null)

/** The playlist editor's state, shared by everything that can open it */
export function usePlaylistEditorManager() {
    const [isModalOpen, setModalOpen] = useAtom(editorOpenAtom)
    const [selectedMedia, setSelectedMedia] = useAtom(animeAtom)
    const [episodeToAdd, setEpisodeToAdd] = useAtom(episodeAtom)
    return {
        isModalOpen,
        setModalOpen,
        selectedMedia,
        setSelectedMedia,
        episodeToAdd,
        setEpisodeToAdd,
        selectMediaAndOpenEditor: (mediaId: number) => {
            setSelectedMedia(mediaId)
            setModalOpen(true)
        },
    }
}
