import { PhoneEmpty } from "@/components/shared/phone-section"
import { TimeLimitError } from "@/api/client/requests"
import { Button } from "@/components/ui/button/button"
import { noConnectionText, useIsOnline } from "@/features/player/logic/player-connection"
import { useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { marketplaceLoadFailure } from "@/features/extensions/logic/marketplace-link"
import RefreshCw from "lucide-react-native/icons/refresh-cw"
import Search from "lucide-react-native/icons/search"
import { View } from "react-native"

/** The source's list could not be loaded */
export function EpisodeListError({ failure, onRetry }: { failure: unknown, onRetry: () => void }) {
    const t = useTr()
    const isOnline = useIsOnline()
    const reason = !isOnline ? noConnectionText(t)
        : failure instanceof TimeLimitError
            ? t("The source did not answer in time. Try again or choose another source above.", "Die Quelle hat nicht rechtzeitig geantwortet. Versuche es erneut oder wähle oben eine andere Quelle.")
            : marketplaceLoadFailure(failure) === "unreachable"
                ? t("The source could not be reached. Try again or choose another source above.", "Die Quelle ist nicht erreichbar. Versuche es erneut oder wähle oben eine andere Quelle.")
                : t("This source could not load the episodes. Try again or choose another source above.", "Diese Quelle konnte die Folgen nicht laden. Versuche es erneut oder wähle oben eine andere Quelle.")
    return <View accessibilityRole="alert"><PhoneEmpty title={isOnline ? t("Source error", "Fehler bei der Quelle") : t("No internet connection", "Keine Internetverbindung")} text={reason}>
        <Button leftIcon={<RefreshCw size={18} color="#fff" />} onPress={onRetry}>{t("Try again", "Erneut versuchen")}</Button>
    </PhoneEmpty></View>
}

/** The source has no episodes of this anime; `onTryAll` is left out where it would not help */
export function NoEpisodes({ canMatch, onTryAll, onMatch }: { canMatch: boolean, onTryAll: (() => void) | undefined, onMatch: () => void }) {
    const colors = useThemeColors()
    const t = useTr()
    return <View accessibilityRole="summary"><PhoneEmpty title={t("No episodes from this source", "Keine Folgen bei dieser Quelle")}
        text={!canMatch ? t("Choose another source above.", "Wähle oben eine andere Quelle.")
            : t("The source may know this title under another name. Match it by hand or choose another source above.", "Die Quelle kennt den Titel vielleicht unter einem anderen Namen. Ordne ihn von Hand zu oder wähle oben eine andere Quelle.")}>
        {!!onTryAll && <Button labelLines={2} wrapperClassName="max-w-full" className="py-1.5" leftIcon={<RefreshCw size={18} color={colors.onBrand} />} onPress={onTryAll}>
            {t("Try all available sources", "Alle verfügbaren Quellen probieren")}</Button>}
        {canMatch && <Button intent="secondary" leftIcon={<Search size={18} color={colors.smText} />} onPress={onMatch}>
            {t("Match by hand", "Von Hand zuordnen")}</Button>}
    </PhoneEmpty></View>
}
