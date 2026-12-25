import type { ExtensionRepo_OnlinestreamProviderExtensionItem } from "@/api/generated/types"
import { useListOnlinestreamProviderExtensions } from "@/api/hooks/extensions.hooks"
import { useAtom } from "jotai"
import React from "react"
import { __onlinestream_selectedProviderAtom } from "./onlinestream.atoms"

const NONE_YET: ExtensionRepo_OnlinestreamProviderExtensionItem[] = []

/** The installed online sources; a chosen one that is gone gives way to the first of them */
export function useHandleOnlinestreamProviderExtensions() {
    const { data } = useListOnlinestreamProviderExtensions()
    const [selected, setSelected] = useAtom(__onlinestream_selectedProviderAtom)

    React.useLayoutEffect(() => {
        if (data && !data.some(extension => extension.id === selected)) setSelected(data[0]?.id ?? null)
    }, [data, selected, setSelected])

    const providerExtensionOptions = React.useMemo(() => (data ?? NONE_YET)
        .map(({ id, name }) => ({ label: name, value: id }))
        .sort((a, b) => a.label.localeCompare(b.label)), [data])

    return { providerExtensions: data ?? NONE_YET, providerExtensionOptions, ready: !!data }
}
