import { useFetchStreamEpisodes } from "@/api/hooks/onlinestream.hooks"
import { useTr } from "@/lib/language/app-language"
import { useLatestFunction } from "@/lib/helpers/debug"
import { useRouter } from "@/lib/nav/navigation"
import { audioSwitchDecision, audioSwitchMessage, providerSwitchMessage, sourceAudio } from "@/features/onlinestream/logic/onlinestream-audio-switch"
import { toast } from "@/components/ui/toast/toast-store"
import { isNoEntryFound } from "@/features/onlinestream/logic/onlinestream-source"
import React from "react"
import type { StreamSourceInfo } from "@/api/types"
import { useResetFor } from "@/features/onlinestream/logic/use-online-source-choice"

const EXTENSIONS_MARKETPLACE = "/extensions?tab=marketplace&type=onlinestream-provider"
/** The entry of the source menu that leads to the marketplace */
export const ADD_PROVIDER = "add-provider"

/**
 * Another source or audio: its episode list is fetched first, and only the last tap counts. Without the episode on screen,
 * or without a list, everything stays as it is and a toast says why; the episode never changes.
 */
export function useOnlineSourceSwitch({ mediaId, provider, dubbed, active, isTrying, episodeNumber, providerExtensions, applyProvider, applyDubbed }: {
    mediaId: number
    provider: string | null
    dubbed: boolean
    active: boolean
    /** "Try all available sources" is running */
    isTrying: boolean
    episodeNumber: number | null
    providerExtensions: StreamSourceInfo[]
    applyProvider: (provider: string) => void
    applyDubbed: (dubbed: boolean) => void
}) {
    const t = useTr()
    const router = useRouter()
    // the source or audio just picked, while its list is fetched
    const [switching, setSwitching] = React.useState<{ provider?: string, dub?: boolean } | null>(null)
    useResetFor(mediaId, () => setSwitching(null))
    const fetchEpisodeList = useFetchStreamEpisodes()
    const switchRef = React.useRef(0)
    const listNumbers = (ofProvider: string, dub: boolean) => fetchEpisodeList(mediaId, ofProvider, dub)
        .then(response => (response?.episodes ?? []).filter(Boolean).map(e => e.number))
        .catch((error: unknown) => isNoEntryFound(error) ? [] : null)
    // While an episode plays, another source takes over only when its list has that episode
    const finishProviderSwitch = useLatestFunction((request: number, from: string, value: string, numbers: number[] | null) => {
        if (request !== switchRef.current) return
        setSwitching(null)
        if (from !== `${mediaId}|${provider}`) return
        const decision = active ? audioSwitchDecision(episodeNumber, numbers) : "switch"
        if (decision !== "switch") {
            toast.warning(providerSwitchMessage(decision, episodeNumber, t))
            return
        }
        applyProvider(value)
    })
    const changeProvider = (value: string) => {
        if (value === ADD_PROVIDER) {
            router.push(EXTENSIONS_MARKETPLACE)
            return
        }
        const request = ++switchRef.current
        setSwitching(null)
        if (value === provider) return
        if (!active || isTrying) {
            applyProvider(value)
            return
        }
        const from = `${mediaId}|${provider}`
        setSwitching({ provider: value })
        void listNumbers(value, sourceAudio(providerExtensions.find(p => p.id === value), dubbed).dubbed)
            .then(numbers => finishProviderSwitch(request, from, value, numbers))
    }
    const finishAudioSwitch = useLatestFunction((request: number, from: string, next: boolean, numbers: number[] | null) => {
        // a later tap, another anime or provider meanwhile: this answer is out of date
        if (request !== switchRef.current) return
        setSwitching(null)
        if (from !== `${mediaId}|${provider}` || next === dubbed) return
        const decision = audioSwitchDecision(episodeNumber, numbers)
        if (decision !== "switch") {
            toast.warning(audioSwitchMessage(decision, episodeNumber, next, t))
            return
        }
        applyDubbed(next)
    })
    const changeDubbed = (next: boolean) => {
        const request = ++switchRef.current
        setSwitching(null)
        if (next === dubbed || !provider) return
        const from = `${mediaId}|${provider}`
        setSwitching({ dub: next })
        void listNumbers(provider, next).then(numbers => finishAudioSwitch(request, from, next, numbers))
    }

    return { switching, changeProvider, changeDubbed }
}
