import type { HibikeManga_ChapterDetails, Manga_MediaDownloadData, Nullish } from "@/api/types"
import {
    useDownloadMangaChapters,
    useGetMangaDownloadData,
    useResetErroredChapterDownloadQueue,
    useStartMangaDownloadQueue,
} from "@/api/hooks/manga_download.hooks"
import { toast } from "@/components/ui/toast/toast-store"
import { plural, tr } from "@/lib/app-language"
import { useRouter } from "@/lib/navigation"
import { useFocusEffect } from "expo-router"
import { atom, useAtomValue, useSetAtom } from "jotai"
import { useCallback } from "react"
import { useSelectedMangaProvider } from "./handle-manga-selected-provider"
import { mangaDownloadChapterItems } from "./manga-downloads"

/** Of the manga that is open; the reader looks for saved neighbours in it */
const openMangaDownloadsAtom = atom<Manga_MediaDownloadData | undefined>(undefined)
const openMangaChaptersAtom = atom(get => mangaDownloadChapterItems(get(openMangaDownloadsAtom)))

export function useMangaEntryDownloadedChapters() {
    return useAtomValue(openMangaChaptersAtom)
}

export function useHandleMangaDownloadData(mediaId: Nullish<string | number>) {
    const { data, isLoading } = useGetMangaDownloadData({ mediaId: mediaId ? Number(mediaId) : undefined })
    const setOpenDownloads = useSetAtom(openMangaDownloadsAtom)
    // the downloads page and the manga page stay mounted side by side: the one in front counts
    useFocusEffect(useCallback(() => setOpenDownloads(data), [data, setOpenDownloads]))
    return { downloadData: data, downloadDataLoading: isLoading }
}

export function useRetryFailedMangaDownloads() {
    const reset = useResetErroredChapterDownloadQueue()
    const start = useStartMangaDownloadQueue()
    return {
        retryFailed: () => reset.mutate(undefined, { onSuccess: () => start.mutate() }),
        isRetrying: reset.isPending || start.isPending,
    }
}

function skippedText(missing: number) {
    return plural(tr, missing,
        ["1 chapter skipped: the source no longer has it", "{0} chapters skipped: the source no longer has them"],
        ["1 Kapitel übersprungen: Die Quelle hat es nicht mehr", "{0} Kapitel übersprungen: Die Quelle hat sie nicht mehr"])
}

export function useHandleDownloadMangaChapter(mediaId: Nullish<string | number>) {
    const router = useRouter()
    const { selectedProvider: provider } = useSelectedMangaProvider(mediaId)
    const { mutate, isPending } = useDownloadMangaChapters(mediaId, provider)

    function downloadChapters(chapters: HibikeManga_ChapterDetails[]) {
        if (!provider || !chapters.length) return
        mutate({ mediaId: Number(mediaId), provider, chapterIds: chapters.map(chapter => chapter.id), startNow: true }, {
            onSuccess: answer => {
                const options = { action: { label: "Downloads", onClick: () => router.push("/android-downloads?kind=manga") } }
                const missing = typeof answer === "object" ? answer.missing : 0
                if (missing > 0) toast.warning(skippedText(missing), options)
                else toast.success(tr("Downloading chapters", "Kapitel werden heruntergeladen"), options)
            },
        })
    }

    return { downloadChapters, isSendingDownloadRequest: isPending }
}
