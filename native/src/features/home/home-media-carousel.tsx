import type { AnilistAnime, AnilistManga, HomeItem } from "@/api/types"
import { useAnimeSearch } from "@/api/hooks/anilist.hooks"
import { useMangaSearch } from "@/api/hooks/manga.hooks"
import { useHomeItems, useSaveHomeItems } from "@/api/hooks/status.hooks"
import { Button } from "@/components/ui/button/button"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { listRowState, mediaPage } from "@/lib/helpers/media-page"
import { MediaCardRow, MediaCardRowSkeleton } from "@/features/media/media-card-row"
import { MediaEntryCard } from "@/features/media/media-entry-card"
import { CarouselHeading, SectionError, HomeState } from "@/features/home/home-section-state"
import { View } from "react-native"
import { carouselEmptyCause, resetCarouselOptions } from "./logic/home-layout"
import { carouselDefaultName, homeOptionLabel } from "./logic/home-section-info"
import { carouselVariables } from "./logic/home-rows"


/** Anime / manga carousel: a row chosen by the section's options; without a name it is named after its sorting. */
export function MediaCarousel({ item, type }: { item: HomeItem, type: "anime" | "manga" }) {
    const t = useTr()
    const options = item.options as Record<string, never> | undefined
    const name = options?.name || carouselDefaultName(t, type, options?.sorting)
    // the same query as the Top 10 (home-rows.ts), so both share AniList's answer
    const anime = useAnimeSearch(carouselVariables(options, "anime") as never, type === "anime")
    const manga = useMangaSearch(carouselVariables(options, "manga") as never, type === "manga")
    const query = type === "anime" ? anime : manga
    // in AniList's order: it is the order the section's sorting asks for; undefined: a broken answer
    const media = mediaPage<AnilistAnime | AnilistManga>(query.data as never)
    // a failed request or a broken answer shows the error with Reload, never the empty note
    const state = listRowState(query, media)

    return (
        <View>
            <CarouselHeading>{name}</CarouselHeading>
            {state === "loading" ? <MediaCardRowSkeleton />
                : state === "error" || !media ? <SectionError onRetry={() => void query.refetch()} reload />
                : state === "items" ? (
                    <MediaCardRow data={media} keyOf={m => String(m.id)}
                        renderCard={(m, width) => <MediaEntryCard media={m} type={type} width={width} showLibraryBadge={type === "anime"} />} />
                ) : <CarouselEmpty item={item} type={type} />}
        </View>
    )
}

/** An empty carousel says which option empties it and can go back to its defaults. */
function CarouselEmpty({ item, type }: { item: HomeItem, type: "anime" | "manga" }) {
    const t = useTr()
    const { data: savedItems } = useHomeItems()
    const { mutate: updateHomeItems, isPending } = useSaveHomeItems()
    const cause = carouselEmptyCause(item.options, type)
    const named = "options" in cause ? cause.options.map(label => homeOptionLabel(t, label)).join(", ") : ""
    const note = "genres" in cause
        ? t(`AniList only shows titles with all ${cause.genres} selected genres, and there are none. Pick one or two genres.`,
            `AniList zeigt nur Titel mit allen ${cause.genres} gewählten Genres, und davon gibt es keine. Wähle ein oder zwei Genres.`)
        : cause.options.length
            ? t(`Nothing matches this section's options (${named}).`, `Nichts passt zu den Optionen dieses Bereichs (${named}).`)
            : t("Nothing matches this section's options.", "Nichts passt zu den Optionen dieses Bereichs.")
    return (
        <HomeState>
            <Text className="text-sm-text-muted">{note}</Text>
            {!!savedItems?.length && (
                <Button intent="secondary" className="mt-3 self-start" loading={isPending}
                    onPress={() => updateHomeItems({ items: resetCarouselOptions(savedItems, item.id) })}>
                    {t("Reset options", "Optionen zurücksetzen")}
                </Button>
            )}
        </HomeState>
    )
}
