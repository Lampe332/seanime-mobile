import { cn } from "@/components/ui/core/styling"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import React from "react"
import { View } from "react-native"

/** Heading with a quiet count, one text action on the right, a note under it. */
export function PhoneSection({ title, count, action, note, titleClassName, children, className }: {
    title: string
    count?: number | string
    action?: React.ReactNode
    note?: string
    titleClassName?: string
    children?: React.ReactNode
    className?: string
}) {
    return (
        <View className={cn("gap-3", className)}>
            {/* one line: a long title wraps beside the action instead of pushing it under itself */}
            <View className="min-h-9 flex-row items-center justify-between gap-x-3">
                <SectionTitle className={cn("min-w-0 shrink", titleClassName)}>
                    {title}
                    {count != null && count !== "" && <Text className="text-sm font-medium text-sm-text-subtle" style={{ fontVariant: ["tabular-nums"] }}>{"  "}{count}</Text>}
                </SectionTitle>
                {!!action && <View className="-mr-2 ml-auto shrink-0">{action}</View>}
            </View>
            {!!note && <Text className="-mt-1.5 text-[13px] leading-[19.5px] text-sm-text-muted">{note}</Text>}
            {children}
        </View>
    )
}

/** Centred, on the raised surface; title, why, and the ways on as buttons under it. */
export function PhoneEmpty({ title, text, children }: { title: string, text?: string, children?: React.ReactNode }) {
    const { isTablet } = useTabletLayout()
    // larger type on the tablet; as tall as its words, no longer half the window. The phone keeps its card
    if (isTablet) {
        return (
            <View className="items-center justify-center gap-2 rounded-surface bg-sm-surface-raised px-8 py-8">
                <Text className="text-center text-[20px] font-semibold leading-[26px]">{title}</Text>
                {!!text && <Text className="max-w-[480px] text-center text-[16px] leading-[24px] text-sm-text-muted">{text}</Text>}
                {!!children && <View className="mt-3 flex-row flex-wrap justify-center gap-2">{children}</View>}
            </View>
        )
    }
    return (
        <View className="items-center gap-1.5 rounded-surface bg-sm-surface-raised px-4 py-6">
            <Text className="text-center text-[15px] font-semibold">{title}</Text>
            {!!text && <Text className="max-w-[352px] text-center text-[13px] leading-[19.5px] text-sm-text-muted">{text}</Text>}
            {!!children && <View className="mt-2 flex-row flex-wrap justify-center gap-2">{children}</View>}
        </View>
    )
}
