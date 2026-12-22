import type { AL_BaseAnime, AL_BaseManga } from "@/api/generated/types"
import { FORMAT_LABELS } from "@/components/shared/phone-kit"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Switch } from "@/components/ui/switch/switch"
import { Muted, Text } from "@/components/ui/text/text"
import { plural, type Translate, useTr } from "@/lib/app-language"
import { useRouter } from "@/lib/navigation"
import { getImageUrl } from "@/lib/server/assets"
import { posterImageOf } from "@/lib/helpers/media-images"
import { mediaEntryHref } from "@/main/_features/media/_lib/media-card"
import { groupAverage, groupProgress, type SeriesGroup } from "@/main/_features/media/_lib/series-groups"
import { useSeriesAverageExclusions } from "@/main/_features/media/_lib/use-series-groups"
import { formatMeanScore, formatScore, type ListEntry, type ListType, statusLabel } from "@/main/lists/_lib/lists-phone"
import { Image } from "expo-image"
import React from "react"
import { Pressable, View } from "react-native"

/*
 * A series group of My lists (setting groupSeriesInLists): the average of the user's own scores over the parts that count,
 * and every part with its status, score and progress. A tap on a part opens its page as its own card would; the switch
 * beside it only takes the part out of this average, on this device (never sent to AniList).
 */

const titleOf = (media: ListEntry["media"]) => media?.title?.userPreferred || media?.title?.romaji || media?.title?.english || ""

/** The group's average on the 10-point scale and how many scored parts make it */
export function seriesScore(parts: readonly ListEntry[], excluded: ReadonlySet<number>) {
    const average = groupAverage(parts, excluded)
    const scored = parts.filter(part => (part.score ?? 0) > 0)
    const counted = scored.filter(part => !excluded.has(part.media!.id))
    return { average: average == null ? null : Math.round(average) / 10, counted: counted.length, scored: scored.length }
}

/** "24/36" over all parts, or "24" while a part's count is unknown; empty before the first episode */
export function seriesProgressLabel(parts: readonly ListEntry[]) {
    const { watched, total } = groupProgress(parts)
    return watched > 0 ? total ? `${watched}/${total}` : String(watched) : undefined
}

function partFacts(t: Translate, type: ListType, entry: ListEntry) {
    const media = entry.media as AL_BaseAnime | AL_BaseManga
    const format = media.format ? t(...(FORMAT_LABELS[media.format] ?? [media.format, media.format])) : ""
    return [format, media.startDate?.year ? String(media.startDate.year) : ""].filter(Boolean).join(" · ")
}

export function SeriesSheet({ type, group, onClose }: { type: ListType, group: SeriesGroup<ListEntry> | null, onClose: () => void }) {
    const t = useTr()
    const router = useRouter()
    const { excluded, setCounts } = useSeriesAverageExclusions()
    // the last group stays while the sheet slides out
    const [kept, setKept] = React.useState(group)
    if (group && group !== kept) setKept(group)
    const shown = group ?? kept
    if (!shown) return null
    const parts = shown.parts
    const score = seriesScore(parts, excluded)
    const { watched, total } = groupProgress(parts)
    const unit = type === "anime" ? t("episodes", "Folgen") : t("chapters", "Kapitel")
    const open = (id: number) => {
        onClose()
        router.push(mediaEntryHref(type, id))
    }

    return (
        <Sheet open={!!group} onOpenChange={value => { if (!value) onClose() }} title={titleOf(shown.head.media)}>
            <View className="flex-row items-end gap-4 pb-1">
                <Text className="text-[40px] font-bold leading-[46px]" style={{ fontVariant: ["tabular-nums"] }}
                    accessibilityLabel={score.average == null ? t("No average yet", "Noch kein Durchschnitt")
                        : t(`Your average ${formatScore(t, score.average)}`, `Dein Durchschnitt ${formatScore(t, score.average)}`)}>
                    {score.average == null ? "★ –" : formatMeanScore(t, score.average * 10)}
                </Text>
                <View className="flex-1 pb-1.5">
                    <Text className="text-[14px] font-medium">
                        {score.average == null
                            ? score.scored ? t("No part counts", "Kein Teil zählt mit") : t("No scores yet", "Noch keine Bewertung")
                            : t(`from ${score.counted} of ${parts.length} parts`, `aus ${score.counted} von ${parts.length} Teilen`)}
                    </Text>
                    <Muted className="text-[13px]" style={{ fontVariant: ["tabular-nums"] }}>
                        {total ? t(`${watched} of ${total} ${unit}`, `${watched} von ${total} ${unit}`)
                            : type === "anime" ? plural(t, watched, ["1 episode", "{0} episodes"], ["1 Folge", "{0} Folgen"]) : plural(t, watched, ["1 chapter", "{0} chapters"], ["1 Kapitel", "{0} Kapitel"])}
                    </Muted>
                </View>
            </View>
            <View className="gap-1">
                {parts.map(part => <SeriesPart key={part.media!.id} t={t} type={type} entry={part} counts={!excluded.has(part.media!.id)}
                    onOpen={open} onCounts={setCounts} />)}
            </View>
        </Sheet>
    )
}

function SeriesPart({ t, type, entry, counts, onOpen, onCounts }: {
    t: Translate
    type: ListType
    entry: ListEntry
    counts: boolean
    onOpen: (id: number) => void
    onCounts: (id: number, counts: boolean) => void
}) {
    const media = entry.media as AL_BaseAnime | AL_BaseManga
    const title = titleOf(media)
    const score = (entry.score ?? 0) > 0 ? Math.round(entry.score!) / 10 : 0
    const known = type === "anime" ? (media as AL_BaseAnime).episodes : (media as AL_BaseManga).chapters
    const progress = entry.progress ?? 0
    const status = entry.status ? t(...statusLabel(entry.status, type)) : ""
    const facts = partFacts(t, type, entry)
    const scoreText = score > 0 ? `★ ${formatScore(t, score)}` : ""
    const progressText = known ? `${progress}/${known}` : String(progress)
    return (
        <View className="flex-row items-center gap-3 py-2">
            <Pressable accessibilityRole="link" onPress={() => onOpen(media.id)} className="min-w-0 flex-1 flex-row items-center gap-3 rounded-surface-sm active:bg-sm-surface-control"
                accessibilityLabel={[title, facts, status, score > 0 && t(`your score ${formatScore(t, score)}`, `deine Bewertung ${formatScore(t, score)}`), progressText].filter(Boolean).join(", ")}>
                <Image source={getImageUrl(posterImageOf(media.coverImage))} recyclingKey={String(media.id)} cachePolicy="memory-disk" contentFit="cover"
                    style={{ width: 44, height: 64, borderRadius: 8 }} accessibilityIgnoresInvertColors />
                <View className="min-w-0 flex-1 gap-0.5">
                    <Text numberOfLines={2} className="text-[14px] font-medium leading-[19px]">{title}</Text>
                    <Muted numberOfLines={1} className="text-[12px]">{[facts, status].filter(Boolean).join(" · ")}</Muted>
                    <Text numberOfLines={1} className="text-[12px] text-sm-text-subtle" style={{ fontVariant: ["tabular-nums"] }}>
                        {[scoreText, progressText].filter(Boolean).join("   ")}
                    </Text>
                </View>
            </Pressable>
            {/* a part without an own score has nothing that could count */}
            {score > 0 && <View className="items-center gap-1">
                <Switch checked={counts} onCheckedChange={value => onCounts(media.id, value)}
                    accessibilityLabel={t(`${title} counts toward the average`, `${title} zählt zum Durchschnitt`)} />
                <Text className="text-[11px] text-sm-text-subtle">{t("Counts", "Zählt mit")}</Text>
            </View>}
        </View>
    )
}
