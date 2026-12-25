import { atomWithStorage } from "@/lib/storage"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { useAtom } from "jotai"
import { useLayoutEffect } from "react"

const filePathAtom = atomWithStorage<string | undefined>("sea-mediastream-filepath", undefined)
/** null until the first status says what kind of device this is */
const activeOnDeviceAtom = atomWithStorage<boolean | null>("sea-mediastream-active-on-device", null)

export function useMediastreamCurrentFile() {
    const [filePath, setFilePath] = useAtom(filePathAtom)
    return { filePath, setFilePath }
}

export function useMediastreamActiveOnDevice() {
    const [activeOnDevice, setActiveOnDevice] = useAtom(activeOnDeviceAtom)
    const status = useServerStatus()

    useLayoutEffect(() => {
        if (status && activeOnDevice === null) setActiveOnDevice(status.clientDevice !== "desktop")
    }, [status, activeOnDevice, setActiveOnDevice])

    return { activeOnDevice }
}
