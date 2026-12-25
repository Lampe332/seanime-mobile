import { useHandleOnlinestreamProviderExtensions } from "@/features/onlinestream/logic/use-onlinestream-providers"
import { providerForMedia, withMediaProvider } from "@/features/onlinestream/logic/onlinestream-provider-choice"
import { onlinestreamDubbedPreferenceByMediaAtom, onlinestreamQualityAtom, onlinestreamProviderByMediaAtom, onlinestreamSelectedProviderAtom, onlinestreamSelectedServerAtom } from "@/features/onlinestream/logic/onlinestream.atoms"
import { useAtom } from "jotai"
import React from "react"

/** Runs `reset` while rendering when the page shows another anime (its relations open on the same page) */
export function useResetFor(mediaId: number, reset: () => void) {
    const [shown, setShown] = React.useState(mediaId)
    if (shown === mediaId) return
    setShown(mediaId)
    reset()
}

/** Which source, server, quality and audio the page asks for: this anime's own choice, else the one made last */
export function useOnlineSourceChoice(mediaId: number) {
    const [preferredServer, setPreferredServer] = useAtom(onlinestreamSelectedServerAtom)
    const [server, setServer] = React.useState(preferredServer)
    const [quality, setQuality] = useAtom(onlinestreamQualityAtom)
    const [dubbedByMedia, setDubbedByMedia] = useAtom(onlinestreamDubbedPreferenceByMediaAtom)
    const [preferredProvider, setPreferredProvider] = useAtom(onlinestreamSelectedProviderAtom)
    const [providerByMedia, setProviderByMedia] = useAtom(onlinestreamProviderByMediaAtom)
    const { providerExtensions, providerExtensionOptions, ready: extensionsReady } = useHandleOnlinestreamProviderExtensions()
    const installedIds = React.useMemo(() => providerExtensions.map(p => p.id), [providerExtensions])
    const mediaProvider = providerForMedia(providerByMedia, mediaId, preferredProvider, installedIds)
    const [provider, setProvider] = React.useState(mediaProvider)
    const dubbed = dubbedByMedia[String(mediaId)] ?? false
    const setDubbed = React.useCallback((next: boolean) => {
        setDubbedByMedia(previous => (previous[String(mediaId)] ?? false) === next && Object.prototype.hasOwnProperty.call(previous, String(mediaId))
            ? previous : { ...previous, [String(mediaId)]: next })
    }, [mediaId, setDubbedByMedia])

    // The stored provider and server follow a change elsewhere
    const [syncedProvider, setSyncedProvider] = React.useState(mediaProvider)
    if (syncedProvider !== mediaProvider) {
        setSyncedProvider(mediaProvider)
        setProvider(mediaProvider)
    }
    const [syncedServer, setSyncedServer] = React.useState(preferredServer)
    if (syncedServer !== preferredServer) {
        setSyncedServer(preferredServer)
        setServer(preferredServer)
    }
    useResetFor(mediaId, () => {
        setProvider(mediaProvider)
        setServer(preferredServer)
    })

    const pickProvider = (value: string) => {
        // kept for this anime; the global choice becomes the default for anime without their own
        setProviderByMedia(previous => withMediaProvider(previous, mediaId, value))
        setPreferredProvider(value)
        setProvider(value)
    }
    const pickServer = (value: string) => {
        setPreferredServer(value)
        setServer(value)
    }

    return { provider, setProvider, pickProvider, server, setServer, pickServer, quality, setQuality, dubbed, setDubbed,
        providerExtensions, providerExtensionOptions, extensionsReady }
}
