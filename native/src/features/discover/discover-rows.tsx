import { Notice, TextAction } from "@/components/shared/phone-kit"
import { ChipRow } from "@/components/shared/chip-row"
import { CoverRowBones } from "@/components/shared/cover-bones"
import { useRowCoverWidth } from "@/components/shared/cover-sizes"
import { PhoneEmpty, PhoneSection } from "@/components/shared/phone-section"
import { useOfflineAware } from "@/hooks/use-offline-aware"
import { Button } from "@/components/ui/button/button"
import { PagePart } from "@/components/ui/core/page-parts"
import { useSwapStyle } from "@/components/ui/core/swap"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { useRouter } from "@/lib/nav/navigation"
import { genreLabel } from "@/features/discover/logic/discover-phone"
import { GENRES } from "@/features/search/logic/anilist-names"
import { MediaCardRow } from "@/features/media/media-card-row"
import type { RowItems } from "@/features/discover/discover-row-data"
import { useDiscoverLook } from "@/features/discover/discover-look-context"
import React from "react"
import { View } from "react-native"
import Animated from "react-native-reanimated"


export const ALL = "all"

/** "See all" opens Search with the row's query; the stamp makes the same link arrive again after the search was changed. */
function useSeeAll() {
    const router = useRouter()
    return (link: string) => router.push(`${link}&at=${Date.now()}`)
}

/** One section of covers with its "See all" link, row bones, failure notice or empty state. */
export function DiscoverRow<T>({ part, title, qualifier, note, seeAll, row, empty, genre, onClearGenre, renderCard }: {
    /** A row under the first screen: its place among them (PagePart) */
    part?: number
    title: string
    /** The active genre, quiet next to the title */
    qualifier?: string
    note?: string
    seeAll?: string
    row: RowItems<T>
    empty: string
    /** With a genre, an empty row offers to show all genres */
    genre?: string | null
    onClearGenre?: () => void
    renderCard: (item: T, width: number) => React.ReactElement
}) {
    const t = useTr()
    const offlineAware = useOfflineAware()
    const openSeeAll = useSeeAll()
    const coverWidth = useRowCoverWidth()
    // the last genre's covers dim while the next ones load, then the new ones rise in (usePhoneSwap)
    const swapStyle = useSwapStyle(qualifier ?? "", { dimmed: row.stale })
    const { titleClass } = useDiscoverLook()
    const section = (
        <PhoneSection title={title} count={qualifier} note={note} titleClassName={titleClass}
            action={!!seeAll && <TextAction brand label={t("Show all", "Alle anzeigen")} onPress={() => openSeeAll(seeAll)} />}>
            {row.failed ? (
                <Notice text={offlineAware(["Couldn't load this row.", "Diese Reihe konnte nicht geladen werden."],
                    ["No internet connection, so this row couldn't load.", "Keine Internetverbindung, deshalb konnte diese Reihe nicht geladen werden."])}>
                    <TextAction label={t("Reload", "Neu laden")} onPress={row.retry} />
                </Notice>
            ) : row.offline ? (
                <Notice text={t("No internet connection. This row loads when you're back online.", "Keine Internetverbindung. Die Reihe lädt, sobald du wieder online bist.")} />
            ) : !row.items || (row.stale && !row.items.length) ? (
                <CoverRowBones label={`${title}: ${t("loading", "wird geladen")}`} />
            ) : !row.items.length ? (
                genre && onClearGenre ? <GenreEmpty onClear={onClearGenre} /> : <Text className="text-sm leading-[21px] text-sm-text-muted">{empty}</Text>
            ) : (
                <Animated.View accessibilityState={{ busy: row.stale }} style={swapStyle}>
                    {/* Home's row: snaps on whole pixels; a new genre starts at its first cover, the covers stay mounted */}
                    <MediaCardRow data={row.items} renderCard={renderCard} desired={coverWidth} restartKey={qualifier} bottom={4} />
                </Animated.View>
            )}
        </PhoneSection>
    )
    return part === undefined ? section : <PagePart order={part}>{section}</PagePart>
}

/** A row's head (title 36, gap 12) and the lines under its covers with the gap to the next row (dp) */
const ROW_HEAD = 48
const ROW_FOOT = 78

/** What the rows under the first screen stand in with until they are built (near-rows.tsx) */
export function useDiscoverNearRows() {
    const t = useTr()
    return {
        rowHeight: Math.round(ROW_HEAD + useRowCoverWidth() * 1.5 + ROW_FOOT),
        bones: <View style={{ paddingTop: ROW_HEAD }}><CoverRowBones label={t("loading", "wird geladen")} /></View>,
    }
}

/** A genre hides every title of a row: say so and offer all genres again, right where the user looks. */
function GenreEmpty({ onClear }: { onClear: () => void }) {
    const t = useTr()
    return <PhoneEmpty title={t("Nothing in this genre here", "In diesem Genre gibt es hier nichts")}
        text={t("Pick another genre above, or show all genres.", "Wähle oben ein anderes Genre oder zeige alle Genres.")}>
        <Button intent="secondary" onPress={onClear}>{t("All genres", "Alle Genres")}</Button>
    </PhoneEmpty>
}

/** Discover as a whole did not load: one notice with one Try again. */
export function TabNotice({ offline, retry }: { offline: boolean, retry: () => void }) {
    const t = useTr()
    const router = useRouter()
    const offlineAware = useOfflineAware()
    return <Notice text={offline
        ? t("No internet connection. Discover loads when you're back online.", "Keine Internetverbindung. Entdecken lädt, sobald du wieder online bist.")
        : offlineAware(["Discover couldn't be loaded.", "Entdecken konnte nicht geladen werden."],
            ["No internet connection, so Discover couldn't be loaded.", "Keine Internetverbindung, deshalb konnte Entdecken nicht geladen werden."])}>
        {!offline && <TextAction label={t("Try again", "Erneut versuchen")} onPress={retry} />}
        <TextAction label={t("Watch downloads", "Downloads ansehen")} onPress={() => router.push("/android-downloads")} />
    </Notice>
}

/** One genre for every genre-aware row; tapping the chosen genre again goes back to All. */
export function GenreChips({ genre, onChange }: { genre: string | null, onChange: (genre: string | null) => void }) {
    const t = useTr()
    const chips = React.useMemo(() => [{ value: ALL, label: t("All", "Alle") }, ...GENRES.map(value => ({ value, label: genreLabel(t, value) }))], [t])
    return <ChipRow label={t("Genre", "Genre")} chips={chips} selected={[genre ?? ALL]}
        onSelect={value => onChange(value === ALL || value === genre ? null : value)} />
}
