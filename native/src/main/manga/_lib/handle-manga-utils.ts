import { HibikeManga_ChapterDetails } from "@/api/generated/types"
import { useServerHMACAuth, useServerStatus } from "@/main/_hooks/use-server-status"
import React from "react"
import { chapterDownloadState, MangaDownloadData } from "./manga-downloads"

/** The first number in the text: "Vol. 2 Ch. 5" → 2, "Extra" → 0 */
export function getDecimalFromChapter(chapter: string): number {
    return Number(/\d+(\.\d+)?/.exec(chapter)?.[0] ?? 0)
}

export function getChapterNumberFromChapter(chapter: string): number {
    return Math.floor(getDecimalFromChapter(chapter))
}

export function isChapterBefore(a: string, b: string): boolean {
    return getDecimalFromChapter(a) < getDecimalFromChapter(b)
}

export function isChapterAfter(a: string, b: string): boolean {
    return getDecimalFromChapter(a) > getDecimalFromChapter(b)
}

const LOCAL_ASSETS = "{{manga-local-assets}}"

/** Pages load straight from the source, or from the file the core saved on the device. Pages on a server's disk do not exist here (§4s). */
export function getChapterPageUrl(url: string, isDownloaded: boolean | undefined): string {
    const reachable = isDownloaded ? url.startsWith("file://") : !url.startsWith(LOCAL_ASSETS)
    return reachable ? url : ""
}

/** What the source wants to see with a page request (§4n) */
export function getChapterPageHeaders(url: string, isDownloaded: boolean | undefined, headers?: Record<string, string>): Record<string, string> | undefined {
    if (isDownloaded || url.startsWith(LOCAL_ASSETS) || !headers || !Object.keys(headers).length) return undefined
    return headers
}

export function useMangaReaderUtils() {
    const serverStatus = useServerStatus()
    const { password, getHMACTokenQueryParam } = useServerHMACAuth()
    const [token, setToken] = React.useState("")

    React.useLayoutEffect(() => {
        let current = true
        void getHMACTokenQueryParam("/api/v1/image-proxy", "&").then(value => {
            if (current) setToken(value)
        })
        return () => {
            current = false
        }
    }, [password])

    return {
        // a status kept from an old server can still say "password"; only then the token counts
        isReady: !serverStatus?.serverHasPassword || (!!password && !!token),
        getChapterPageUrl,
        getChapterPageHeaders,
    }
}

type Chapter = HibikeManga_ChapterDetails | undefined

export function useMangaDownloadDataUtils(data: MangaDownloadData | undefined, _loading: boolean) {
    return React.useMemo(() => {
        // a failed chapter is still in the server's queue but counts as errored
        const isInState = (state: "queued" | "errored") => (chapter: Chapter) =>
            !!data && !!chapter && chapterDownloadState(data, chapter.provider, chapter.id) === state
        return {
            isChapterDownloaded: (chapter: Chapter) =>
                !!chapter && !!data?.downloaded?.[chapter.provider]?.some(saved => saved.chapterId === chapter.id),
            isChapterQueued: isInState("queued"),
            isChapterErrored: isInState("errored"),
            isChapterLocal: (chapter: Chapter) => chapter?.provider === "local-manga",
        }
    }, [data])
}
