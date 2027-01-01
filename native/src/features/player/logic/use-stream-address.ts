import React from "react"
import { openAsWritten, streamAddress } from "./player-stream-address"

/** mpv needs the same request itself, so waiting longer than this gains nothing */
const PATIENCE_MS = 1500

/**
 * The address mpv opens (see streamAddress); undefined until an online stream's is known. The first one taken stays for
 * this stream in this view: another one would load the running stream again.
 */
export function useStreamAddress(url: string | undefined, headers: Record<string, string> | undefined, online: boolean, viewKey: string) {
    const key = `${viewKey}|${url}`
    const [taken, setTaken] = React.useState<{ key: string, address: string } | null>(null)
    React.useEffect(() => {
        if (!url || !online) return
        let alive = true
        const take = (address: string) => alive && setTaken(last => last?.key === key ? last : { key, address })
        const timer = setTimeout(() => take(url), PATIENCE_MS)
        void streamAddress(url, headers).then(take)
        return () => {
            alive = false
            clearTimeout(timer)
        }
    }, [key, url, headers, online])
    const address = !online ? url : taken?.key === key ? taken.address : undefined

    /** mpv could not play it: this host's streams open as they are from now on. True: this one is opened again so, at once */
    const refuse = (opened: boolean): boolean => {
        if (!url || !address || address === url) return false
        openAsWritten(url)
        if (!opened) setTaken({ key, address: url })
        return !opened
    }
    return { address, refuse }
}
