import type { AL_MangaDetailsById_Media, Manga_Entry } from "@/api/generated/types"
import { useCoverFlightTarget } from "@/components/shared/cover-flight"
import { RoundButton } from "@/components/shared/floating-head"
import { ChipRow } from "@/components/shared/phone-cards"
import { useImageFade } from "@/components/ui/core/image-fade"
import { cn } from "@/components/ui/core/styling"
import { Muted, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { useRouter } from "@/lib/navigation"
import { getImageUrl } from "@/lib/server/assets"
import { useThemeColors } from "@/lib/theme/appearance"
import { AnilistMediaEntryButton } from "@/main/_features/media/_containers/anilist-media-entry-sheet"
import { FORMAT_LABELS, MEDIA_STATUS_LABELS, plainDescription } from "@/main/_features/media/_lib/media-labels"
import { PluginPageButtons } from "@/main/_features/plugin/plugin-actions"
import { PluginTrayButton } from "@/main/_features/plugin/plugin-tray"
import { PluginWebviewSlot } from "@/main/_features/plugin/plugin-webview"
import { genreLabel, listStatusLabel } from "@/main/discover/_lib/discover-phone"
import { scoreRankParts } from "@/main/entry/_lib/anime-head"
import { airingYears, rankingBadges, rankingLabel } from "@/main/entry/_lib/anime-meta"
import { mangaReadActionAtom } from "@/main/manga/_containers/chapter-list/chapter-list"
import { useMangaChapterTotal } from "@/main/manga/_lib/use-manga-chapter-total"
import { Image } from "expo-image"
import { useAtomValue } from "jotai"
import BookOpen from "lucide-react-native/icons/book-open"
import FolderDown from "lucide-react-native/icons/folder-down"
import Heart from "lucide-react-native/icons/heart"
import Pencil from "lucide-react-native/icons/pencil"
import Star from "lucide-react-native/icons/star"
import React from "react"
import { Pressable, useWindowDimensions, View } from "react-native"

/**
 * R16 (Stresstest 2, V5): the New manga page's head, built as the New anime head (anime-entry-head.tsx NewEntryHeader):
 * large cover, title, "Format · Years · Status", one chip row (★ mean score, rankings, genres), the read action, the
 * progress "x/y chapters" with a pencil, the synopsis with More, labelled buttons. Classic keeps MangaHeader.
 */
export function NewMangaHeader({ entry, details, wide, tablet, about, aboutOpen, onAbout, onEdit }: {
    entry: Manga_Entry
    details?: AL_MangaDetailsById_Media
    wide: boolean
    tablet: boolean
    /** alternative titles, credits and links, shown with the full synopsis */
    about: React.ReactNode
    /** kept by the page: turning the tablet builds the head anew, the open text and the edit sheet stay */
    aboutOpen: boolean
    /** closing it says where the text starts in the window */
    onAbout: (textTop?: number) => void
    onEdit: () => void
}) {
    const aboutRef = React.useRef<React.ComponentRef<typeof View>>(null)
    const t = useTr()
    const colors = useThemeColors()
    const router = useRouter()
    const { width } = useWindowDimensions()
    const media = entry.media!
    const listData = entry.listData
    const title = media.title?.userPreferred || media.title?.romaji || media.title?.english || "Manga"
    const cover = media.coverImage?.extraLarge || media.coverImage?.large
    const coverWidth = wide ? (width >= 1400 ? 176 : 152) : tablet ? 144 : 104
    const { coverRef, onLoad: onCoverLoad, hidden: coverHidden } = useCoverFlightTarget(media.id, cover ? getImageUrl(cover) : undefined)
    const fade = useImageFade()
    const readAction = useAtomValue(mangaReadActionAtom)

    const status = media.status && MEDIA_STATUS_LABELS[media.status] ? t(...MEDIA_STATUS_LABELS[media.status]) : media.status
    const format = media.format && FORMAT_LABELS[media.format] ? t(...FORMAT_LABELS[media.format]) : media.format
    const meta = [format, airingYears(t, media), status].filter(Boolean).join(" · ")
    const progress = listData?.progress ?? 0
    const total = useMangaChapterTotal(entry.mediaId, media.chapters, listData?.progress)
    const badges = rankingBadges(details?.rankings)
    const score = scoreRankParts(media.meanScore, [], t("en", "de") === "de").find(p => p.kind === "score")?.value
    const genres = (media.genres?.length ? media.genres : details?.genres) ?? []
    const factChips = [
        ...(score ? [{ value: "score", label: score, inert: true, hint: t(`Average score ${score}`, `Durchschnittswertung ${score}`),
            icon: <Star size={14} color={colors.smAccent} fill={colors.smAccent} /> }] : []),
        ...badges.map(b => ({ value: `rank:${b.type}`, label: rankingLabel(t, b), inert: true,
            icon: b.type === "POPULAR" ? <Heart size={14} color={colors.smTextMuted} /> : <Star size={14} color={colors.smTextMuted} /> })),
        ...genres.map(g => {
            const label = genreLabel(t, g)
            return { value: `genre:${g}`, label, hint: t(`Search genre ${label}`, `Genre ${label} suchen`) }
        }),
    ]
    const openFact = (value: string) => {
        if (value.startsWith("genre:")) router.push(`/search?type=manga&genre=${encodeURIComponent(value.slice(6))}&at=${Date.now()}`)
    }
    const synopsis = plainDescription(media.description) || t("No description available.", "Keine Beschreibung verfügbar.")
    const chapters = t("chapters", "Kapitel")

    return <View className="gap-4">
        <View className={wide ? "gap-4" : "flex-row items-end gap-4"}>
            <View ref={coverRef} collapsable={false} style={{ width: coverWidth, aspectRatio: 23 / 33, elevation: 12, shadowColor: "#000", shadowOpacity: 0.6, shadowRadius: 16, shadowOffset: { width: 0, height: 10 } }}
                className="items-center justify-center overflow-hidden rounded-surface-sm bg-sm-surface-control">
                {cover ? <Image source={getImageUrl(cover)} cachePolicy="memory-disk" recyclingKey={getImageUrl(cover)} priority="high" contentFit="cover" style={{ position: "absolute", inset: 0, opacity: coverHidden ? 0 : 1 }}
                    onLoad={onCoverLoad} transition={coverHidden ? null : fade} accessibilityLabel={title} accessibilityIgnoresInvertColors />
                    : <Text accessibilityLabel={t("No cover", "Kein Cover")} className="text-sm-text-subtle">◇</Text>}
            </View>
            <View className={cn("min-w-0 gap-1", !wide && "flex-1 pb-1")}>
                <Text accessibilityRole="header" numberOfLines={3} className={cn("font-bold text-sm-text", tablet ? "text-[30px] leading-[36px] tracking-[-0.6px]" : "text-[26px] leading-[31px] tracking-[-0.52px]")}>{title}</Text>
                {!!meta && <Muted numberOfLines={1} className="text-[14px]">{meta}</Muted>}
            </View>
        </View>

        {factChips.length > 0 && <ChipRow links bleed={!wide} label={t("About this manga", "Über diesen Manga")} chips={factChips} selected={[]} onSelect={openFact} />}

        {!!readAction && <Pressable accessibilityRole="button" onPress={readAction.onPress}
            className="min-h-[50px] flex-row items-center justify-center gap-2 rounded-full bg-brand-500 px-5 py-1.5 active:bg-brand-600">
            <BookOpen size={18} color="#fff" />
            <View className="min-w-0 shrink">
                <Text numberOfLines={1} className="text-[16px] font-semibold text-white">{readAction.label}</Text>
                {!!readAction.detail && <Text numberOfLines={1} className="text-xs text-white/80">{readAction.detail}</Text>}
            </View>
        </Pressable>}

        {!listData?.status && <View className="min-h-14 flex-row items-center gap-3 rounded-surface-sm bg-sm-surface-control/60 py-1 pl-4 pr-1">
            <Text className="flex-1 text-[15px] text-sm-text-muted">{t("Not on your list", "Nicht auf deiner Liste")}</Text>
            <AnilistMediaEntryButton media={media} listData={listData} type="manga" onEdit={onEdit} />
        </View>}
        {!!listData?.status && <View className="flex-row items-center gap-4">
            <Pressable accessibilityRole="button" onPress={onEdit} className="min-w-0 flex-1 gap-2 active:opacity-70"
                accessibilityLabel={`${t("Your progress", "Dein Fortschritt")}: ${progress}${total ? `/${total}` : ""} ${chapters}, ${listStatusLabel(t, "manga", listData.status)}`}
                accessibilityHint={t("Edit your list entry", "Listeneintrag bearbeiten")}>
                <View className="flex-row items-baseline gap-2.5">
                    <Text className="text-[24px] font-bold leading-[30px] text-sm-text" style={{ fontVariant: ["tabular-nums"] }}>
                        {progress}{!!total && <Text className="text-[24px] font-bold text-sm-text-muted">/{total}</Text>}
                        <Text className="text-[15px] font-medium text-sm-text-muted"> {chapters}</Text>
                    </Text>
                    <Text numberOfLines={1} className="shrink text-[15px] font-medium text-sm-text-muted">{listStatusLabel(t, "manga", listData.status)}</Text>
                    {!!listData.score && <View className="flex-row items-center gap-1">
                        <Star size={13} color={colors.smAccent} fill={colors.smAccent} />
                        <Text className="text-[15px] font-semibold text-sm-text" style={{ fontVariant: ["tabular-nums"] }}>{listData.score / 10}</Text>
                    </View>}
                </View>
                <View className="h-1.5 overflow-hidden rounded-full bg-sm-line">
                    {!!total && <View className="h-1.5 rounded-full bg-brand-500" style={{ width: `${Math.min(100, Math.round(progress / total * 100))}%` }} />}
                </View>
            </Pressable>
            <RoundButton size={48} label={t("Edit your list entry", "Listeneintrag bearbeiten")} onPress={onEdit}>
                <Pencil size={19} color={colors.smText} />
            </RoundButton>
        </View>}

        <Pressable ref={aboutRef} accessibilityRole="button" accessibilityState={{ expanded: aboutOpen }} className="gap-0.5"
            onPress={() => aboutOpen ? aboutRef.current?.measureInWindow((_x, y) => onAbout(y)) : onAbout()}>
            <Text className="text-[15px] leading-[21px] text-sm-text-muted" numberOfLines={aboutOpen ? undefined : 2}>{synopsis}</Text>
            <Text className="min-h-8 text-[14px] font-semibold text-sm-text">{aboutOpen ? t("Less", "Weniger") : t("More", "Mehr")}</Text>
        </Pressable>
        {aboutOpen && about}

        {/* labelled buttons on the phone too; More sits in the floating head */}
        <View className="flex-row flex-wrap items-center gap-2">
            <Pressable accessibilityRole="button" accessibilityLabel={t("Manga downloads", "Manga-Downloads")} onPress={() => router.push("/android-downloads?kind=manga")}
                className="h-12 flex-row items-center justify-center gap-2 rounded-full bg-sm-surface-raised pl-3.5 pr-[18px] active:bg-sm-accent-soft">
                <FolderDown size={18} color={colors.smText} />
                <Text className="text-sm font-semibold">{t("Downloads", "Downloads")}</Text>
            </Pressable>
            <PluginPageButtons kind="manga" media={media} />
            <PluginTrayButton variant="bar" />
        </View>
        <PluginWebviewSlot slot="after-media-entry-details" />
    </View>
}
