import React from "react"
import { hlsBitrate, hurryStream, openAsWritten, streamAddress, streamHeights } from "./player-stream-address"
import type { MpvRef } from "./player-refs"

/** mpv needs the same request itself, so waiting longer than this gains nothing */
const PATIENCE_MS = 1500
/** So long it waits for the files a stream starts with; mpv needs at least this to get them one after the other */
const START_FILES_MS = 500
/** For a small picture it waits longer: before the master playlist is read nobody knows which of its streams that is */
const SMALL_PATIENCE_MS = 4000
const FULL_HEIGHT = 1080

/**
 * The address mpv opens (see streamAddress); undefined until an online stream's is known. The first one taken stays for
 * this stream in this view: another one would load the running stream again. `height`: the wanted one, 0 without a wish.
 */
export function useStreamAddress({ mpv, url, headers, online, height, viewKey }: {
    mpv: MpvRef
    url: string | undefined
    headers: Record<string, string> | undefined
    online: boolean
    height: number
    viewKey: string
}) {
    const key = `${viewKey}|${url}`
    const [taken, setTaken] = React.useState<{ key: string, address: string } | null>(null)
    React.useEffect(() => {
        if (!url || !online) return
        let alive = true
        let done = false
        const take = async (address: string) => {
            if (!alive || done) return
            done = true
            clearTimeout(timer)
            clearTimeout(rush)
            // set for every stream: the view may have played one of another height before
            await mpv.current?.setPropertyString("hls-bitrate", address === url ? hlsBitrate(url, height) : "max").catch(() => {})
            if (alive) setTaken(last => last?.key === key ? last : { key, address })
        }
        let timer = setTimeout(() => {
            if (!height || height >= FULL_HEIGHT || streamHeights(url)) void take(url)
            else timer = setTimeout(() => void take(url), SMALL_PATIENCE_MS - PATIENCE_MS)
        }, PATIENCE_MS)
        const rush = setTimeout(() => hurryStream(url, height), START_FILES_MS)
        void streamAddress(url, headers, undefined, height).then(take)
        return () => {
            alive = false
            clearTimeout(timer)
            clearTimeout(rush)
        }
    }, [mpv, key, url, headers, online, height])
    const address = !online ? url : taken?.key === key ? taken.address : undefined

    /** mpv could not play it: this host's streams open as they are from now on. True: this one is opened again so, at once */
    const refuse = (opened: boolean): boolean => {
        if (!url || !address || address === url) return false
        openAsWritten(url)
        if (!opened) {
            const set = mpv.current?.setPropertyString("hls-bitrate", hlsBitrate(url, height)) ?? Promise.resolve()
            void set.catch(() => {}).then(() => setTaken(last => last?.key === key ? { key, address: url } : last))
        }
        return !opened
    }
    return { address, refuse }
}
