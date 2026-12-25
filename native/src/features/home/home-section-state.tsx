import { Button } from "@/components/ui/button/button"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import React from "react"
import { View } from "react-native"


export function HomeState({ children }: { children: React.ReactNode }) {
    return <View className="rounded-surface bg-sm-surface p-5">{children}</View>
}

/** A section whose data could not load: says so and offers to try again (never an empty row or "no results"). */
export function SectionError({ onRetry, reload }: { onRetry: () => void, reload?: boolean }) {
    const t = useTr()
    return (
        <HomeState>
            <Text accessibilityRole="alert" className="mb-4 text-sm-text-muted">{t("This section could not load. AniList may be busy or unreachable.", "Dieser Bereich konnte nicht geladen werden. AniList ist vielleicht ausgelastet oder nicht erreichbar.")}</Text>
            <Button intent="secondary" wrapperClassName="self-start" onPress={onRetry}>{reload ? t("Reload", "Neu laden") : t("Try again", "Erneut versuchen")}</Button>
        </HomeState>
    )
}

/** A section with nothing to show: one muted sentence on the section's card. */
export function SectionNote({ children }: { children: string }) {
    return <HomeState><Text className="text-sm-text-muted">{children}</Text></HomeState>
}

/** A carousel's heading on the shared gutter, as far from its cards as in the library's rows */
export function CarouselHeading({ children }: { children: React.ReactNode }) {
    return <SectionTitle className="mb-3">{children}</SectionTitle>
}
