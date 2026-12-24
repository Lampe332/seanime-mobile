import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/app-language"
import { trackLanguageName } from "@/main/_features/player/track-names"
import { useSetAtom } from "jotai"
import React from "react"
import { rememberAudioLanguageAtom } from "./onlinestream-languages"
import { pagelessFailed, pagelessLoaded, pickPagelessLanguage, pickPagelessQuality, resumedStream, retryPageless, streamPlace } from "./onlinestream-pageless"
import { type OnlinePlayback, type OnlinePlayerEvents, player_onlineAtom } from "./onlinestream-player.atoms"
import { PLAYBACK_TIMEOUT_MS } from "./onlinestream-provider-trial"
import { __onlinestream_qualityAtom, __onlinestream_subtitlePreferenceByMediaAtom } from "./onlinestream.atoms"

/**
 * The online stream as the player gets it: once its page is gone the player's own events take the page's place where the
 * sources are known (onlinestream-pageless), and a player that is built anew goes on where the stream was.
 */
export function usePlayedStream(online: OnlinePlayback | null): OnlinePlayback | null {
    const t = useTr()
    const setOnline = useSetAtom(player_onlineAtom)
    const rememberAudio = useSetAtom(rememberAudioLanguageAtom)
    const setQuality = useSetAtom(__onlinestream_qualityAtom)
    const setSubtitlePreferences = useSetAtom(__onlinestream_subtitlePreferenceByMediaAtom)
    const events = React.useRef<OnlinePlayerEvents | null>(null)
    const isPageless = !!online?.pageGone && !!online.sources

    // only for the stream this player was built with
    const [resume, setResume] = React.useState(streamPlace)
    if (resume && online?.info.id !== resume.id) setResume(null)

    React.useLayoutEffect(() => {
        const pin = isPageless ? online?.sources?.pin : undefined
        if (!online || !pin) {
            events.current = null
            return
        }
        const { mediaId } = online.params
        const step = (next: (stream: OnlinePlayback) => OnlinePlayback) => setOnline(current => current?.pageGone ? next(current) : current)
        events.current = {
            loaded: () => {
                if (pin.remember && pin.language) rememberAudio({ mediaId, language: pin.language, everywhere: pin.remember === "all" })
                step(pagelessLoaded)
            },
            error: reason => {
                if (!pin.back) {
                    step(stream => ({ ...stream, playbackError: () => reason }))
                    return
                }
                step(pagelessFailed)
                const name = trackLanguageName(pin.language ?? "", t) || pin.language
                toast.warning(t(`${name} could not be loaded. The previous language stays.`, `${name} konnte nicht geladen werden. Die bisherige Sprache bleibt.`))
            },
            audio: (language, inStream) => step(stream => pickPagelessLanguage(stream, language, inStream, streamPlace())),
            quality: quality => {
                setQuality(quality)
                step(stream => pickPagelessQuality(stream, quality, streamPlace()))
            },
            retry: seconds => step(stream => retryPageless(stream, seconds, streamPlace())),
            subtitle: choice => {
                const subtitlePreference = choice ? { language: choice.language, label: choice.label } : { off: true as const }
                setSubtitlePreferences(previous => ({ ...previous, [String(mediaId)]: subtitlePreference }))
                step(stream => ({ ...stream, subtitlePreference }))
            },
            // the page needed these for its own list, episode and source search
            time: () => {},
            playing: () => {},
            playEpisode: () => {},
            closed: () => {},
        }
    })

    // a source that never answers counts as failed, as with the page
    const waitsFor = isPageless && online?.sources?.pin.back ? online.info.id : null
    React.useEffect(() => {
        if (waitsFor === null) return
        const timer = setTimeout(() => events.current?.error(""), PLAYBACK_TIMEOUT_MS)
        return () => clearTimeout(timer)
    }, [waitsFor])

    return React.useMemo(() => {
        if (!online) return null
        const stream = resumedStream(online, resume)
        return isPageless ? { ...stream, events } : stream
    }, [online, resume, isPageless])
}
