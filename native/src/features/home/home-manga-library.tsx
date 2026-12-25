import type { MangaShelfList, HomeItem } from "@/api/types"
import { useMangaSourceRefresh } from "@/api/hooks/manga.hooks"
import { MangaSourceRefreshSheet } from "@/features/manga/manga-source-refresh-sheet"
import { useSaveThemeSettings } from "@/api/hooks/theme.hooks"
import { cn } from "@/components/ui/core/styling"
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover/popover"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { getMangaCollectionTitle } from "@/lib/server/utils"
import { useThemeColors } from "@/lib/theme/appearance"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { MediaCardRow, MediaCardRowSkeleton } from "@/features/media/media-card-row"
import { MediaEntryCard } from "@/features/media/media-entry-card"
import { mangaLibraryParamsAtom, useHandleMangaCollection } from "@/features/manga/logic/use-manga-collection"
import { useAtom } from "jotai"
import BookOpenCheck from "lucide-react-native/icons/book-open-check"
import Eye from "lucide-react-native/icons/eye"
import EyeOff from "lucide-react-native/icons/eye-off"
import EllipsisVertical from "lucide-react-native/icons/ellipsis-vertical"
import Puzzle from "lucide-react-native/icons/puzzle"
import RefreshCcw from "lucide-react-native/icons/refresh-ccw"
import { TextAction } from "@/components/shared/phone-kit"
import React from "react"
import { Pressable, View } from "react-native"
import { usePluginActions, useRunPluginAction } from "@/features/plugin/plugin-actions"
import { SectionError, SectionNote } from "@/features/home/home-section-state"


/** The manga library: one row per reading status, "Continue reading" with its ⋮ menu. */
export function MangaLibrary({ item }: { item: HomeItem }) {
    // on Home itself: the section shows its error, nothing to leave for
    const { mangaCollection, mangaCollectionLoading, mangaCollectionError, refetchMangaCollection } = useHandleMangaCollection({ redirectOnError: false })
    const statuses: string[] | undefined = item.options?.statuses?.length ? item.options.statuses : undefined
    const t = useTr()
    if (!mangaCollection && mangaCollectionError) return <View className="pt-5"><SectionError onRetry={() => void refetchMangaCollection()} /></View>
    if (!mangaCollection || mangaCollectionLoading) return <View className="gap-3 pt-5"><View className="h-7 w-40 rounded-ui bg-sm-surface-raised" /><MediaCardRowSkeleton /></View>
    const shown = mangaCollection.lists?.filter(list => !!list.entries?.length && (!statuses || (!!list.type && statuses.includes(list.type)))) ?? []
    if (!shown.length) return <View className="pt-5"><SectionNote>{t("Your lists have no entries with the picked statuses.", "Deine Listen haben keine Einträge mit den gewählten Status.")}</SectionNote></View>
    return <View>{shown.map(list => <MangaListRow key={list.type} list={list} />)}</View>
}

function MangaListRow({ list }: { list: MangaShelfList }) {
    const t = useTr()
    const [params, setParams] = useAtom(mangaLibraryParamsAtom)
    const current = list.type === "CURRENT"
    return (
        <View>
            <View className="mb-3 mt-5 min-h-12 flex-row items-center justify-between gap-3">
                <SectionTitle className="min-w-0 flex-1">{current ? t("Continue reading", "Weiterlesen") : getMangaCollectionTitle(list.type, t)}</SectionTitle>
                {current && params.unreadOnly && (
                    <TextAction label={t("Show all", "Alle anzeigen")} onPress={() => setParams(draft => { draft.unreadOnly = false })} />
                )}
                {current && <MangaListMenu />}
            </View>
            <MediaCardRow data={list.entries ?? []} keyOf={entry => String(entry.mediaId)}
                renderCard={(entry, width) => <MediaEntryCard media={entry.media!} type="manga" width={width} listData={entry.listData} />} />
        </View>
    )
}

/**
 * "Continue reading" ⋮: unread chapters only, show / hide unread counts (a theme setting), refresh sources (the manga
 * library's sheet), then the plugins' manga library items.
 */
function MangaListMenu() {
    const colors = useThemeColors()
    const t = useTr()
    const ts = useThemeSettings()
    const [params, setParams] = useAtom(mangaLibraryParamsAtom)
    const { mutate: updateTheme, isPending } = useSaveThemeSettings()
    const [refreshOpen, setRefreshOpen] = React.useState(false)
    const { data: refreshJob } = useMangaSourceRefresh()
    const pluginItems = usePluginActions("mangaLibraryItems")
    const runPlugin = useRunPluginAction()
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Pressable accessibilityRole="button" accessibilityLabel={t("Manga list actions", "Aktionen der Manga-Liste")}
                    className="h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
                    <EllipsisVertical size={22} color={colors.smTextMuted} />
                </Pressable>
            </PopoverTrigger>
            <PopoverContent align="end">
                <PopoverClose asChild>
                    <MenuRow icon={BookOpenCheck} label={params.unreadOnly ? t("Show all", "Alle anzeigen") : t("Unread chapters only", "Nur ungelesene Kapitel")}
                        onPress={() => setParams(draft => { draft.unreadOnly = !draft.unreadOnly })} />
                </PopoverClose>
                <PopoverClose asChild>
                    <MenuRow icon={ts.showMangaUnreadCount ? EyeOff : Eye} disabled={isPending}
                        label={ts.showMangaUnreadCount ? t("Hide unread counts", "Zahl ungelesener Kapitel ausblenden") : t("Show unread counts", "Zahl ungelesener Kapitel anzeigen")}
                        onPress={() => updateTheme({ theme: { id: 0, ...ts, showMangaUnreadCount: !ts.showMangaUnreadCount } as never })} />
                </PopoverClose>
                <PopoverClose asChild>
                    <MenuRow icon={RefreshCcw} label={t("Refresh sources", "Quellen aktualisieren")} onPress={() => setRefreshOpen(true)} />
                </PopoverClose>
                {pluginItems.map(item => <PopoverClose key={`${item.extensionId}:${item.id}`} asChild>
                    <MenuRow icon={Puzzle} label={item.label || "???"} disabled={item.disabled} onPress={() => runPlugin(item, {})} />
                </PopoverClose>)}
            </PopoverContent>
            <MangaSourceRefreshSheet open={refreshOpen} onOpenChange={setRefreshOpen} job={refreshJob} />
        </Popover>
    )
}

function MenuRow({ icon: Icon, label, disabled, onPress, ...rest }: { icon: React.ComponentType<{ size?: number, color?: string }>, label: string, disabled?: boolean, onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable {...rest} accessibilityRole="menuitem" disabled={disabled} onPress={onPress}
            className={cn("min-h-12 flex-row items-center gap-3 rounded-[10px] px-3 active:bg-sm-surface-control", disabled && "opacity-50")}>
            <Icon size={18} color={colors.smTextMuted} />
            <Text className="min-w-0 shrink text-[15px]">{label}</Text>
        </Pressable>
    )
}
