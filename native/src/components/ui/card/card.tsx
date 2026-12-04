import { cn } from "@/components/ui/core/styling"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { partClass } from "@/lib/theme/glass-parts"
import { Muted, Text } from "@/components/ui/text/text"
import React from "react"
import { View, type ViewProps } from "react-native"

/*
 * Cards of the phone kit (phone-screen.css): one lightness step above the page (--sm-surface-raised), 16dp radius.
 *   Card       `.ps-notice`: a block of text with optional actions
 *   EmptyState `.ps-empty`: centred, says what is missing and what to do
 */
export function Card({ className, style, ...props }: ViewProps & { className?: string }) {
    // glass (package 4c): a quiet carrier
    const glass = useGlassParts()
    return <View className={cn(partClass(!!glass, "card"), className)} style={[glass?.carrier, style]} {...props} />
}

export function CardTitle({ children, className }: { children: React.ReactNode, className?: string }) {
    return <Text accessibilityRole="header" className={cn("text-base font-bold", className)}>{children}</Text>
}

export function CardDescription({ children, className }: { children: React.ReactNode, className?: string }) {
    return <Muted className={cn("text-[15px] leading-[22px] text-sm-text", className)}>{children}</Muted>
}

export function EmptyState({ title, description, children, className }: {
    title: string
    description?: string
    children?: React.ReactNode
    className?: string
}) {
    const glass = useGlassParts()
    return (
        <View className={cn(partClass(!!glass, "empty"), className)} style={glass?.carrier}>
            <Text className="text-center text-[15px] font-semibold">{title}</Text>
            {!!description && <Muted className="max-w-[352px] text-center">{description}</Muted>}
            {!!children && <View className="mt-2 flex-row flex-wrap justify-center gap-2">{children}</View>}
        </View>
    )
}
