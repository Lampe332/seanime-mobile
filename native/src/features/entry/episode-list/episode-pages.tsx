import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { pageRange } from "@/features/entry/logic/episode-row"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import { Pressable, View } from "react-native"

/** the row under a shortened episode list that shows the whole list in place (as the online list's) */
export function ShowAllEpisodes({ count, onPress }: { count: number, onPress: () => void }) {
    const colors = useThemeColors()
    const t = useTr()
    return <Pressable accessibilityRole="button" onPress={onPress}
        className="mt-2 min-h-12 flex-row items-center justify-center gap-2 rounded-full bg-sm-surface-control px-4 active:bg-sm-surface-raised">
        <Text className="text-[15px] font-semibold">{t(`Show all ${count} episodes`, `Alle ${count} Folgen anzeigen`)}</Text>
        <ChevronDown size={18} color={colors.smTextMuted} />
    </Pressable>
}

/** The pages of a long episode list, each named by its episodes ("25–48") */
export function EpisodePages({ numbers, pages, page, size, onPick }: { numbers: number[], pages: number, page: number, size: number, onPick: (page: number) => void }) {
    const t = useTr()
    return <View className="flex-row flex-wrap justify-center gap-1">
        {Array.from({ length: pages }, (_, i) => i + 1).map(n => <Pressable key={n} accessibilityRole="button" accessibilityState={{ selected: n === page }}
            accessibilityLabel={`${t("Episodes", "Folgen")} ${pageRange(numbers, n, size)}`} onPress={() => onPick(n)}
            className={cn("h-12 min-w-12 items-center justify-center rounded-full px-3", n === page ? "bg-sm-surface-control" : "active:bg-sm-surface-raised")}>
            <Text style={{ fontVariant: ["tabular-nums"] }} className={n === page ? "font-semibold" : "text-sm-text-muted"}>{pageRange(numbers, n, size)}</Text>
        </Pressable>)}
    </View>
}
