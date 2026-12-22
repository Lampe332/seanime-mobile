// geschrieben nach: use-extension-updates.ts, extensions.hooks.ts (useCheckExternalExtension) und anilist.hooks.ts (useAnilistListAnime)

import type { AnilistListAnime_Variables, AnilistListManga_Variables } from "@/api/generated/endpoint.types"
import { useAnilistListAnime } from "@/api/hooks/anilist.hooks"
import { useCheckExternalExtension } from "@/api/hooks/extensions.hooks"
import { useAnilistListManga } from "@/api/hooks/manga.hooks"
import NetInfo from "@react-native-community/netinfo"
import { atom, useAtom } from "jotai"
import React from "react"
import { AccessibilityInfo } from "react-native"
import { type CheckInput, type CheckView, type ListedMedia, checkKindOf, checkListVariables, checkQueriesOf, checkStateOf } from "./source-check"

/** The address of the source being checked now: one check at a time, the others' buttons are locked */
const checkingAtom = atom<string | null>(null)

export type SourceCheckSource = { type: string, manifestURI: string }

export type SourceCheck = CheckView & {
    /** can be checked at all (not a plugin or a custom source) */
    checkable: boolean
    /** this source's check is running */
    busy: boolean
    /** another source's check is running */
    blocked: boolean
    /** starts the check; does nothing while one runs */
    start: () => void
}

/** True when the phone has no network (an unknown state is not "offline") */
async function isOffline(): Promise<boolean> {
    try {
        return (await NetInfo.fetch()).isConnected === false
    }
    catch {
        return false
    }
}

/**
 * The source check of one marketplace source. Nothing happens until `start` is called (no network use on opening). The
 * result is dropped when the screen is gone. `announce` turns the view into the sentence read out to a screen reader.
 */
export function useSourceCheck(source: SourceCheckSource, announce?: (view: CheckView) => string | null | undefined): SourceCheck {
    const kind = checkKindOf(source.type)
    const [checkingUri, setCheckingUri] = useAtom(checkingAtom)
    const [run, setRun] = React.useState(0)
    const [input, setInput] = React.useState<CheckInput>({ phase: "idle" })
    const handled = React.useRef(0)
    const alive = React.useRef(true)
    const announceRef = React.useRef(announce)
    React.useEffect(() => {
        announceRef.current = announce
    })
    const mutation = useCheckExternalExtension()

    // true from the start until the test titles are there: closed in between, nothing else would free the other checks
    const waiting = React.useRef(false)
    React.useEffect(() => {
        alive.current = true
        return () => {
            alive.current = false
            if (waiting.current) setCheckingUri(null)
            waiting.current = false
        }
    }, [setCheckingUri])

    // the test titles: asked for only once the check was started
    const asked = run > 0 && kind !== null
    const lists = kind ? checkListVariables(kind) : null
    const anime = kind === "anime"
    const animeMain = useAnilistListAnime((lists?.main ?? {}) as AnilistListAnime_Variables, asked && anime)
    const animeOther = useAnilistListAnime((lists?.other ?? {}) as AnilistListAnime_Variables, asked && anime)
    const mangaMain = useAnilistListManga((lists?.main ?? {}) as AnilistListManga_Variables, asked && !anime)
    const mangaOther = useAnilistListManga((lists?.other ?? {}) as AnilistListManga_Variables, asked && !anime)
    const loading = anime ? [animeMain, animeOther] : [mangaMain, mangaOther]
    const settled = asked && loading.every(query => query.status !== "pending")

    const finish = React.useCallback((next: CheckInput) => {
        setCheckingUri(null)
        if (!alive.current) return
        setInput(next)
        const text = announceRef.current?.(checkStateOf(next))
        if (text) AccessibilityInfo.announceForAccessibility(text)
    }, [setCheckingUri])

    React.useEffect(() => {
        if (!settled || !kind || handled.current === run) return
        handled.current = run
        waiting.current = false
        const titles = checkQueriesOf([...(loading[0].data?.Page?.media ?? []), ...(loading[1].data?.Page?.media ?? [])] as ListedMedia[], kind)
        if (titles.length === 0) {
            void isOffline().then(offline => finish(offline ? { offline: true } : { noTestTitle: true }))
            return
        }
        mutation.mutateAsync({ manifestUri: source.manifestURI, media: titles }).then(
            answer => finish(answer ? { answer } : { error: new Error("no answer") }),
            async error => finish((await isOffline()) ? { offline: true } : { error }),
        )
    })

    const start = React.useCallback(() => {
        if (!kind || checkingUri !== null) return
        setCheckingUri(source.manifestURI)
        void isOffline().then(offline => {
            if (offline) return finish({ offline: true })
            if (!alive.current) return setCheckingUri(null)
            waiting.current = true
            // titles that failed to load the last time are asked for again
            for (const query of loading) if (query.isError) void query.refetch()
            setInput({ phase: "checking" })
            setRun(count => count + 1)
        })
    }, [kind, checkingUri, setCheckingUri, source.manifestURI, finish, loading])

    const busy = checkingUri === source.manifestURI
    return { ...checkStateOf(input), checkable: kind !== null, busy, blocked: checkingUri !== null && !busy, start }
}
