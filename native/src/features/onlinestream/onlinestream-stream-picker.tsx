import { PhoneEmpty } from "@/components/shared/phone-section"
import { RowGroup } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Muted, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import type { StreamChoice } from "@/features/onlinestream/logic/onlinestream-source"
import Check from "lucide-react-native/icons/check"
import React from "react"
import { ActivityIndicator, Pressable, View } from "react-native"

/** Rows mounted at once; the rest follow a frame later so a long addon list opens without a stall */
const FIRST_ROWS = 24
const MORE_ROWS = 48

/**
 * The streams a stream addon found for an episode, in the addon's order, with its full name and description (every
 * line). Nothing plays until one is picked; closing the sheet leaves the episode as it was.
 */
export function OnlinestreamStreamPicker({ open, onOpenChange, episodeTitle, choices, current, loading, failure, onRetry, onPick }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    episodeTitle: string
    choices: StreamChoice[]
    /** the quality of the stream that plays now, if any */
    current: string | undefined
    loading: boolean
    /** why the streams could not be loaded, null when the addon answered */
    failure: string | null
    /** asks the addon again ("Retry source" of the page) */
    onRetry: () => void
    onPick: (quality: string) => void
}) {
    const t = useTr()
    const colors = useThemeColors()
    const [shown, setShown] = React.useState(FIRST_ROWS)
    // closed, the next opening starts with the first rows again
    const [wasOpen, setWasOpen] = React.useState(open)
    if (wasOpen !== open) {
        setWasOpen(open)
        if (!open) setShown(FIRST_ROWS)
    }
    React.useEffect(() => {
        if (!open || shown >= choices.length) return
        const timer = setTimeout(() => setShown(n => n + MORE_ROWS), 16)
        return () => clearTimeout(timer)
    }, [open, shown, choices.length])

    const description = loading || failure ? episodeTitle
        : `${episodeTitle} · ${choices.length === 1 ? t("1 stream", "1 Stream") : t(`${choices.length} streams`, `${choices.length} Streams`)}`
    return (
        <Sheet open={open} onOpenChange={onOpenChange} title={t("Choose a stream", "Stream wählen")} description={description} dense>
            {loading ? (
                <View className="items-center gap-3 py-8">
                    <ActivityIndicator color={colors.smAccent} />
                    <Muted className="text-[13px]">{t("Asking the add-on for streams…", "Streams werden beim Addon abgefragt …")}</Muted>
                </View>
            ) : choices.length === 0 ? (
                <PhoneEmpty title={t("No playable streams", "Keine abspielbaren Streams")}
                    text={failure ?? t("The add-on found no stream the app can play for this episode.", "Das Addon hat für diese Folge keinen Stream gefunden, den die App abspielen kann.")}>
                    <Button intent="secondary" onPress={onRetry}>{t("Try again", "Erneut versuchen")}</Button>
                </PhoneEmpty>
            ) : (
                <RowGroup>
                    {choices.slice(0, shown).map((choice, index) => (
                        <StreamRow key={choice.quality} choice={choice} position={index + 1} checked={choice.quality === current} onPick={onPick} />
                    ))}
                </RowGroup>
            )}
        </Sheet>
    )
}

const StreamRow = React.memo(function StreamRow({ choice, position, checked, onPick }: {
    choice: StreamChoice
    position: number
    checked: boolean
    onPick: (quality: string) => void
}) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="button" accessibilityState={{ selected: checked }}
            accessibilityLabel={`${position}. ${choice.name}${choice.description ? `, ${choice.description}` : ""}`}
            onPress={() => onPick(choice.quality)}
            className="w-full flex-row gap-3 bg-sm-surface-raised py-3 pl-4 pr-3 active:bg-sm-surface-control">
            <View className="min-w-0 flex-1 gap-1">
                <Text className="text-[15px] font-semibold leading-[20px]">{choice.name}</Text>
                {!!choice.description && <Muted className="text-[13px] leading-[18px]">{choice.description}</Muted>}
            </View>
            <View className="w-5 flex-none pt-0.5">{checked && <Check size={18} color={colors.smAccent} />}</View>
        </Pressable>
    )
})
