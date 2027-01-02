import { useThemeColors } from "@/lib/theme/appearance"
import { PhoneEmpty } from "@/components/shared/phone-section"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { Text } from "@/components/ui/text/text"
import type { DownloadsLook } from "@/features/android-downloads/logic/downloads-look"
import type { LucideIcon } from "lucide-react-native"
import { offlineArtworkUrl } from "@/api/hooks/mobile-offline.helpers"
import { cn } from "@/components/ui/core/styling"
import { logger } from "@/lib/helpers/debug"
import { Paths } from "expo-file-system"
import { Image } from "expo-image"
import ArrowDownToLine from "lucide-react-native/icons/arrow-down-to-line"
import Play from "lucide-react-native/icons/play"
import React from "react"
import { View } from "react-native"

/*
 * Small parts of the Downloads tab: offline artwork with a neutral tile when none is saved, the
 * thin accent line for download or watch progress, the round play mark over a picture, the empty state of each tab.
 */

/** Free storage of the phone in bytes; null when it is not known */
export function readFreeSpace(): number | null {
    try {
        return Paths.availableDiskSpace
    } catch {
        return null
    }
}

/** Saved artwork (from the Go server, or the file itself with the core's downloads), else the online URL, else the download icon on the control surface. */
export function Artwork({ asset, url, className, iconSize = 24 }: { asset?: string, url?: string, className?: string, iconSize?: number }) {
    const colors = useThemeColors()
    const [failed, setFailed] = React.useState<string | null>(null)
    const source = offlineArtworkUrl(asset, url)
    // one view per address: the failure of an address that was left (the online cover while the episode loaded, its
    // request still on its way when the saved file took over) must not count against the saved file (4b-C1K)
    return <View className={cn("items-center justify-center overflow-hidden bg-sm-surface-control", className)}>
        {source && failed !== source
            ? <Image key={source} source={source} contentFit="cover" style={{ position: "absolute", inset: 0 }} onError={event => {
                setFailed(source)
                if (source.startsWith("file:")) logger("CoreOffline").warning(`saved picture not shown: ${String(event.error).slice(0, 120)}`)
            }} accessibilityIgnoresInvertColors />
            : <ArrowDownToLine size={iconSize} color={colors.smTextSubtle} />}
    </View>
}

/** 3dp accent line; over a picture it sits on its bottom edge without rounding. */
export function ProgressLine({ value, label, overlay }: { value: number, label: string, overlay?: boolean }) {
    const share = Math.min(100, Math.max(0, value))
    return <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(share) }}
        className={cn("h-[3px] overflow-hidden", overlay ? "absolute bottom-0 left-0 right-0 bg-black/55" : "my-1 rounded-full bg-sm-line-strong")}>
        <View className="h-full bg-sm-accent-strong" style={{ width: `${share}%` }} />
    </View>
}

/** The round dark mark with a play triangle, centred over a picture. */
export function PlayMark({ size = 32 }: { size?: number }) {
    return <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
        <View className="items-center justify-center rounded-full bg-black/60" style={{ width: size, height: size }}>
            <Play size={size * 0.44} color="#ffffff" fill="#ffffff" style={{ marginLeft: 2 }} />
        </View>
    </View>
}

/**
 * An empty tab: Classic keeps the raised card; New is a glass panel (the raised surface without glass) with the tab's mark in
 * an accent disc, a bolder title and the way on under it, so an empty Downloads tab reads as a start, not a gap.
 */
export function DownloadsEmpty({ look, icon: Icon, title, text, children }: {
    look: DownloadsLook, icon: LucideIcon, title: string, text?: string, children?: React.ReactNode,
}) {
    const colors = useThemeColors()
    const glass = useGlassParts()
    if (!look.fresh) return <PhoneEmpty title={title} text={text}>{children}</PhoneEmpty>
    // a compact note (at most 30 % of the phone's height), like iOS's unavailable-content view
    return <View className={cn("items-center gap-1.5 px-5 py-5", !glass && "bg-sm-surface-raised")} style={[{ borderRadius: look.emptyRadius }, glass?.carrier]}>
        <View className="mb-1 h-11 w-11 items-center justify-center rounded-full bg-sm-accent-soft">
            <Icon size={22} color={colors.smAccent} strokeWidth={1.75} />
        </View>
        <Text className="text-center text-[17px] font-semibold leading-[22px]">{title}</Text>
        {!!text && <Text className="max-w-[360px] text-center text-[13px] leading-[19px] text-sm-text-muted">{text}</Text>}
        {!!children && <View className="mt-2 flex-row flex-wrap justify-center gap-2">{children}</View>}
    </View>
}
