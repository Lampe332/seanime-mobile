import type { StreamSourceInfo } from "@/api/types"
import { useStreamSources } from "@/api/hooks/extensions.hooks"
import { useAtom } from "jotai"
import React from "react"
import { onlinestreamSelectedProviderAtom } from "./onlinestream.atoms"

const NONE_YET: StreamSourceInfo[] = []

/** The installed online sources; a chosen one that is gone gives way to the first of them */
export function useHandleOnlinestreamProviderExtensions() {
    const { data } = useStreamSources()
    const [selected, setSelected] = useAtom(onlinestreamSelectedProviderAtom)

    React.useLayoutEffect(() => {
        if (data && !data.some(extension => extension.id === selected)) setSelected(data[0]?.id ?? null)
    }, [data, selected, setSelected])

    const providerExtensionOptions = React.useMemo(() => (data ?? NONE_YET)
        .map(({ id, name }) => ({ label: name, value: id }))
        .sort((a, b) => a.label.localeCompare(b.label)), [data])

    return { providerExtensions: data ?? NONE_YET, providerExtensionOptions, ready: !!data }
}
