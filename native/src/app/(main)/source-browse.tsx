import { browseParams } from "@/main/extensions/_lib/source-browse"
import { SourceBrowsePhone } from "@/main/extensions/_screens/source-browse-phone"
import { useLocalSearchParams } from "expo-router"
import React from "react"

export default function SourceBrowseRoute() {
    const params = useLocalSearchParams<{ provider?: string; kind?: string; apk?: string; name?: string; options?: string }>()
    const props = browseParams(params)
    return <SourceBrowsePhone key={`${props.provider}:${props.kind}`} {...props} />
}
