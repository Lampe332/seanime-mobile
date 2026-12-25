import { Notice, TextAction } from "@/components/shared/phone-kit"
import { useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { ActivityIndicator, View } from "react-native"

/** Below a paged list (studio, person): a spinner while the next page loads, a retry when it failed */
export function MorePagesFooter({ loading, failed, onRetry, inset }: { loading: boolean, failed: boolean, onRetry: () => void, inset: number }) {
    const colors = useThemeColors()
    const t = useTr()
    if (loading) {
        return <View className="items-center py-6">
            <ActivityIndicator color={colors.smTextMuted} accessibilityLabel={t("Loading more titles", "Weitere Titel werden geladen")} />
        </View>
    }
    if (!failed) return null
    return <View className="pb-4" style={{ paddingHorizontal: inset }}>
        <Notice text={t("More titles could not be loaded.", "Weitere Titel konnten nicht geladen werden.")}>
            <TextAction label={t("Try again", "Erneut versuchen")} onPress={onRetry} />
        </Notice>
    </View>
}
