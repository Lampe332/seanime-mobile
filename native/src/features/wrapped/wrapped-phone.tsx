import { usePart } from "@/lib/theme/use-ui-settings"
import { headSlots } from "@/components/shared/page-head"
import { useFullAnimeLists } from "@/api/hooks/anilist.hooks"
import { useAnilistMangaLists } from "@/api/hooks/manga.hooks"
import { ChipRow } from "@/components/shared/chip-row"
import { PhoneEmpty } from "@/components/shared/phone-section"
import { useOfflineAware } from "@/hooks/use-offline-aware"
import { LoadingRows, Notice, TextAction } from "@/components/shared/phone-kit"
import { useAfterPageEnter } from "@/components/shared/cover-flight"
import { PhoneScreen } from "@/components/shared/phone-screen"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Heading, Muted } from "@/components/ui/text/text"
import { plural, type Translate, useTr } from "@/lib/language/app-language"
import { useRouter } from "@/lib/nav/navigation"
import { useThemeColors } from "@/lib/theme/appearance"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { useServerStatus } from "@/state/use-server-status"
import { genreLabel } from "@/features/discover/logic/discover-phone"
import { getWrappedView, type WrappedView, wrappedUndated, wrappedYears } from "@/features/lists/logic/wrapped"
import {
    formatLabel,
    WrappedBars,
    WrappedFirstLast,
    WrappedLongest,
    WrappedManga,
    WrappedMonths,
    WrappedOverview,
    WrappedTopRated,
} from "@/features/wrapped/wrapped-cards"
import { WrappedShareSection } from "@/features/wrapped/wrapped-share-section"
import { intoColumns, pickYear } from "@/features/wrapped/logic/wrapped-phone"
import { useFocusEffect } from "expo-router"
import ArrowLeft from "lucide-react-native/icons/arrow-left"
import React from "react"
import { BackHandler, View } from "react-native"

/**
 * "Your year" (Lists › the sparkles button, or the card on the stats): what the user finished in one year, counted from their
 * own AniList lists by lists/_lib/wrapped.ts. Every card shows only with data; the shareable image follows at the end.
 */
export function WrappedPhone() {
    const t = useTr()
    const newHead = headSlots(usePart("headers")).floating
    const router = useRouter()
    const offlineAware = useOfflineAware()
    const serverStatus = useServerStatus()
    const hasUser = !!serverStatus?.user
    const enableManga = !!serverStatus?.settings?.library?.enableManga
    const showAdult = !!serverStatus?.settings?.anilist?.enableAdultContent
    const animeQuery = useFullAnimeLists()
    const mangaQuery = useAnilistMangaLists()
    const animeData = animeQuery.data?.MediaListCollection?.lists
    const mangaData = enableManga ? mangaQuery.data?.MediaListCollection?.lists : undefined
    // the first frame is the page with its placeholder; the counting over the whole lists (years, the year's view) follows
    // in a background render (S22 27.11.: first open 99th 200 ms, all of it in the frame of the tap)
    const animeLists = React.useDeferredValue(animeData, undefined)
    const mangaLists = React.useDeferredValue(mangaData, undefined)
    const counting = !!animeData && !animeLists

    const years = React.useMemo(() => wrappedYears(animeLists, mangaLists, { showAdult }), [animeLists, mangaLists, showAdult])
    const [chosen, setChosen] = React.useState<number | null>(null)
    const year = pickYear(years, chosen)
    const view = React.useMemo(() => year === null ? null : getWrappedView(animeLists, mangaLists, year, { showAdult }),
        [animeLists, mangaLists, year, showAdult])
    const undated = React.useMemo(() => wrappedUndated(animeLists, { showAdult }), [animeLists, showAdult])

    // back to where the page was opened from (the lists or their stats); opened from outside, to the lists
    const goBack = React.useCallback(() => {
        if (router.canGoBack()) router.back()
        else router.replace("/lists")
    }, [router])
    useFocusEffect(React.useCallback(() => {
        const sub = BackHandler.addEventListener("hardwareBackPress", () => {
            goBack()
            return true
        })
        return () => sub.remove()
    }, [goBack]))
    // the route stays mounted behind the hidden tab bar; leaving it builds the page anew at the top (PhoneScreen has no
    // scroll handle), so it opens at its start again, not at the share image. A year picked on a chip keeps the position.
    const [visit, setVisit] = React.useState(0)
    // low priority: the rebuild must not take frames from the page being opened (S22: jank leaving "Your year")
    useFocusEffect(React.useCallback(() => () => React.startTransition(() => setVisit(value => value + 1)), []))

    const loading = hasUser && (animeQuery.isPending || counting)
    const failed = hasUser && animeQuery.isError && !animeQuery.data
    // the anime side shows; without this line the manga card would just be missing
    const mangaFailed = hasUser && enableManga && !failed && !loading && mangaQuery.isError && !mangaQuery.data
    const refresh = () => Promise.all([animeQuery.refetch(), enableManga ? mangaQuery.refetch() : null])

    return (
        // part "headers" New: the large title with the floating round Back of every page under a tab
        <PhoneScreen key={visit} onRefresh={hasUser ? refresh : undefined} title={newHead ? t("Your year", "Dein Jahr") : undefined}>
            <View className="gap-1">
                {!newHead && <BackRow label={t("Back", "Zurück")} onPress={goBack} />}
                {!newHead && <Heading>{t("Your year", "Dein Jahr")}</Heading>}
                <Muted>{view && !view.empty
                    ? t(`What you finished in ${view.year}, counted from your lists.`, `Was du ${view.year} abgeschlossen hast, gezählt aus deinen Listen.`)
                    : t("What you finished in a year, counted from your lists.", "Was du in einem Jahr abgeschlossen hast, gezählt aus deinen Listen.")}</Muted>
            </View>
            {mangaFailed && <Notice text={offlineAware(["Your manga list could not be loaded.", "Deine Manga-Liste konnte nicht geladen werden."],
                ["No internet connection, so your manga list could not be loaded.", "Keine Internetverbindung, deshalb konnte deine Manga-Liste nicht geladen werden."])}>
                <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void mangaQuery.refetch()} />
            </Notice>}
            {!hasUser ? <PhoneEmpty title={t("No account connected", "Kein Konto verbunden")}
                    text={t("Your year is counted from your AniList lists. Connect an account to see it.",
                        "Dein Jahr wird aus deinen AniList-Listen gezählt. Verbinde ein Konto, um es zu sehen.")} />
                : failed ? <Notice text={offlineAware(["Your lists could not be loaded.", "Deine Listen konnten nicht geladen werden."],
                        ["No internet connection, so your lists could not be loaded.", "Keine Internetverbindung, deshalb konnten deine Listen nicht geladen werden."])}>
                        <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void animeQuery.refetch()} />
                    </Notice>
                    : loading ? <View className="gap-6"><LoadingRows label={t("Loading your year", "Dein Jahr wird geladen")} count={3} />
                            <View className="h-[216px] rounded-surface bg-sm-surface-raised" /></View>
                        : (!view || view.empty) && undated > 0 ? <PhoneEmpty title={t("No completion dates yet", "Noch kein Abschlussdatum")}
                                text={`${undatedText(t, undated)} ${t("A title counts for your year once its list entry has a completion date.",
                                    "Ein Titel zählt für dein Jahr, sobald in seinem Listeneintrag ein Abschlussdatum steht.")}`} />
                        : !view || view.empty ? <PhoneEmpty title={t("Nothing finished yet", "Noch nichts abgeschlossen")}
                                text={t("Your year appears once an anime on your list is marked as completed.",
                                    "Dein Jahr erscheint, sobald ein Anime auf deiner Liste als abgeschlossen markiert ist.")} />
                            : <>
                                {view.years.length > 1 && <ChipRow label={t("Year", "Jahr")} selected={[String(view.year)]}
                                    chips={view.years.map(value => ({ value: String(value), label: String(value) }))}
                                    onSelect={value => setChosen(Number(value))} />}
                                <WrappedContent key={view.year} t={t} view={view} />
                            </>}
        </PhoneScreen>
    )
}

/** Finished titles without a completion date belong to no year; the page says how many it leaves out */
function undatedText(t: Translate, count: number) {
    return plural(t, count,
        ["1 finished title has no completion date and is not counted.", "{0} finished titles have no completion date and are not counted."],
        ["1 abgeschlossener Titel hat kein Abschlussdatum und wird nicht gezählt.", "{0} abgeschlossene Titel haben kein Abschlussdatum und werden nicht gezählt."])
}

function BackRow({ label, onPress }: { label: string, onPress: () => void }) {
    const colors = useThemeColors()
    return <View className="-ml-2 min-h-14 flex-row items-center">
        <Button intent="icon" accessibilityLabel={label} onPress={onPress}><ArrowLeft size={22} color={colors.smText} /></Button>
    </View>
}

/** The overview across the width, the other cards under it: one column on the phone, two side by side on a wide tablet */
function WrappedContent({ t, view }: { t: Translate, view: WrappedView }) {
    const { isTablet, twoPanes } = useTabletLayout()
    const columns = twoPanes ? 2 : 1
    const cards = [
        view.genres.length > 0 && <WrappedBars key="genres" t={t} title={t("Top genres", "Top-Genres")} rows={view.genres} label={name => genreLabel(t, name)} />,
        view.studios.length > 0 && <WrappedBars key="studios" t={t} title={t("Top studios", "Top-Studios")} rows={view.studios} />,
        view.topRated.length > 0 && <WrappedTopRated key="rated" t={t} items={view.topRated} />,
        !!view.first && !!view.last && <WrappedFirstLast key="first-last" t={t} first={view.first} last={view.last} />,
        view.busiestMonth !== null && <WrappedMonths key="months" t={t} months={view.months} busiest={view.busiestMonth} />,
        view.formats.length > 0 && <WrappedBars key="formats" t={t} title={t("Formats", "Formate")} rows={view.formats} label={formatLabel(t)} />,
        // with a single title the longest is that title again
        !!view.longest && view.titles > 1 && view.longest.episodes > 1 && <WrappedLongest key="longest" t={t} item={view.longest} />,
        !!view.manga && <WrappedManga key="manga" t={t} manga={view.manga} />,
    ].filter(Boolean) as React.ReactElement[]
    // the cards below the first screen and the share image's section are built once the page has come in
    const entered = useAfterPageEnter()
    const shown = entered ? cards : cards.slice(0, columns * 2)

    return (
        // left-aligned with the heading and the year chips (tablet: the column sat centred, right of them)
        <View className={cn("w-full gap-6", columns > 1 ? "max-w-[1040px]" : isTablet && "max-w-[640px]")}>
            <View className="gap-2">
                <WrappedOverview t={t} view={view} />
                {view.undated > 0 && <Muted>{undatedText(t, view.undated)}</Muted>}
            </View>
            {columns > 1
                ? <View className="flex-row items-start gap-6">
                    {intoColumns(shown, columns).map((column, index) => <View key={index} className="min-w-0 flex-1 gap-6">{column}</View>)}
                </View>
                : shown}
            {entered && <WrappedShareSection view={view} />}
        </View>
    )
}
