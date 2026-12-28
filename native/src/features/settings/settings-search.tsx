import { headSlots } from "@/components/shared/page-head"
import { usePart } from "@/lib/theme/use-ui-settings"
import { useMalStatus } from "@/api/hooks/mal.hooks"
import { useTrackerOverview } from "@/api/hooks/trackers.hooks"
import { SearchField } from "@/components/shared/phone-kit"
import { traktClientId } from "@/core/trackers/config"
import { accountAtom, lastSyncAtom } from "@/lib/account/account-app"
import { hasSafetyBackup } from "@/lib/backup/app-backup"
import { malFallback } from "@/features/settings/logic/settings-mal"
import { shownTrackers } from "@/features/settings/logic/settings-trackers"
import { cn } from "@/components/ui/core/styling"
import { Muted, Text } from "@/components/ui/text/text"
import { type AppLanguage, translate, type Translate, useAppLanguage } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { BANNER_PRESET_ASSETS } from "@/lib/theme/banner-presets"
import { resolveBanner } from "@/lib/theme/home-banner"
import { stardustUnlockedAtom } from "@/lib/theme/stardust"
import { subtitleLook } from "@/features/player/logic/player-menu-logic"
import { playerSettingsAtom } from "@/features/player/logic/video-core.atoms"
import { useTrueNote } from "@/features/settings/settings-row-parts"
import { useSettingValue, useThemeValue } from "@/features/settings/settings-values"
import type { SettingsSectionId } from "@/features/settings/logic/settings-phone"
import { buildSearchDocs, type SearchConditions, searchSettings, type SettingsSearchDoc, type SettingsSearchSection } from "@/features/settings/logic/settings-search"
import { SETTINGS_SEARCH_INDEX } from "@/features/settings/logic/settings-search-index"
import { useStaggeredCount } from "@/features/settings/logic/use-staggered-count"
import { useRowValue } from "@/features/settings/settings-torrents"
import { useAtomValue } from "jotai"
import type { LucideIcon } from "lucide-react-native"
import React from "react"
import { Pressable, View } from "react-native"

/*
 * The search over all settings: the field at the top of the list of areas and, while a word stands in it, the hits in the
 * list's place. A hit shows the row's name, where it is ("Appearance › Sorting") and its sentence; tapping it opens the
 * area on that row (settings-page.tsx `focus`).
 * Typing stays light: the documents are built once per language and only when the first letter is typed, a keystroke
 * compares some 250 short strings, and the hits render from the deferred word, so the field never waits for the list.
 */

type SearchSection = SettingsSearchSection & { icon: LucideIcon }

let built: { language: AppLanguage, sections: readonly SearchSection[], docs: SettingsSearchDoc[] } | null = null

function searchDocs(language: AppLanguage, sections: readonly SearchSection[]) {
    if (built?.language !== language || built.sections !== sections) {
        built = { language, sections, docs: buildSearchDocs(SETTINGS_SEARCH_INDEX, sections, (en, de) => translate(language, en, de)) }
    }
    return built.docs
}

/** The states the pages show rows under (SEARCH_CONDITIONS), read as the pages read them */
function useSearchConditions(tablet: boolean): SearchConditions {
    const newHead = headSlots(usePart("headers")).floating
    const bannerWorks = !tablet && !newHead
    const banner = !!resolveBanner(useThemeValue("libraryScreenCustomBannerImage"), BANNER_PRESET_ASSETS)
    const hideSpoilers = useThemeValue("hideAnimeSpoilers")
    const adult = useSettingValue("anilist.enableAdultContent", false)
    const cacheDisabled = useSettingValue("anilist.disableCacheLayer", false)
    const stream = useRowValue("torrentstream", "enabled", false)
    const streamAutoSelect = useRowValue("torrentstream", "autoSelect", false)
    const debrid = useRowValue("debrid", "enabled", false)
    const debridAutoSelect = useRowValue("debrid", "streamAutoSelect", false)
    const stardust = useAtomValue(stardustUnlockedAtom)
    const subtitleStyle = subtitleLook(useAtomValue(playerSettingsAtom)).enabled
    const mal = useMalStatus().data ?? malFallback()
    const malAvailable = mal.available
    const malChoice = mal.available || mal.listService === "mal"
    const traktAvailable = shownTrackers(useTrackerOverview().data)[0].available
    const traktNotice = !!traktClientId()
    const lastSync = useAtomValue(lastSyncAtom)
    const importAvailable = useAtomValue(accountAtom).signedIn && lastSync?.state === "import-available"
    const [canUndo] = React.useState(hasSafetyBackup)
    return React.useMemo(() => ({
        "SettingsUISection:bannerWorks": bannerWorks,
        "BannerGroup:!!shown": banner,
        "SpoilerGroup:hideSpoilers": !!hideSpoilers,
        "SettingsAppSection:adult": !!adult,
        "BackupGroup:canUndo": canUndo,
        "SettingsAppSection:!cacheDisabled": !cacheDisabled,
        "StreamingGroup:enabled": !!stream,
        "StreamingGroup:autoSelect": !!streamAutoSelect,
        "DebridGroup:enabled": !!debrid,
        "DebridGroup:autoSelect": !!debridAutoSelect,
        "SettingsAboutSection:unlocked": !!stardust,
        "SubtitleStyleGroup:enabled": subtitleStyle,
        "MalSection:choiceShown": malChoice,
        "MalSection:status.available": malAvailable,
        "SettingsTrackersSection:trakt.available": traktAvailable,
        "TraktAttributionGroup:shown": traktNotice,
        "Overview:lastSync?.state === \"import-available\"": importAvailable,
    }), [bannerWorks, banner, hideSpoilers, adult, cacheDisabled, stream, streamAutoSelect, debrid, debridAutoSelect, stardust, subtitleStyle, malChoice, malAvailable, traktAvailable, traktNotice, importAvailable, canUndo])
}

export function SettingsSearch({ t, sections, query, onQuery, onOpen, compact, tablet = false, children }: {
    t: Translate
    sections: readonly SearchSection[]
    query: string
    onQuery: (query: string) => void
    onOpen: (hit: SettingsSearchDoc) => void
    /** the narrow list pane of a tablet: no icons, so the texts keep their room */
    compact?: boolean
    /** the areas show beside the list (SectionContent `tablet`) */
    tablet?: boolean
    /** the list of areas, shown while the field is empty */
    children: React.ReactNode
}) {
    const language = useAppLanguage()
    // The typed word lives here, so a keystroke re-renders the field and the hits, not the settings screen around them;
    // the screen hears of it when the field empties or fills and before a hit opens (it keeps the word for Back).
    const [text, setText] = React.useState(query)
    const [shownQuery, setShownQuery] = React.useState(query)
    if (query !== shownQuery) {
        setShownQuery(query)
        setText(query)
    }
    const onText = (value: string) => {
        setText(value)
        if ((value.trim() === "") !== (query.trim() === "")) onQuery(value)
    }
    const textRef = React.useRef(text)
    React.useEffect(() => {
        textRef.current = text
    }, [text])
    const openHit = React.useCallback((hit: SettingsSearchDoc) => {
        if (textRef.current !== query) onQuery(textRef.current)
        onOpen(hit)
    }, [onOpen, onQuery, query])
    const word = React.useDeferredValue(text)
    const searching = word.trim() !== ""
    const conditions = useSearchConditions(tablet)
    const hits = React.useMemo(() => searching ? searchSettings(searchDocs(language, sections), word, undefined, conditions) : NO_HITS,
        [conditions, language, searching, sections, word])
    const showHits = searching && text.trim() !== ""
    return (
        <View className="gap-4">
            <SearchField value={text} onChangeText={onText} placeholder={tablet || compact ? t("Search", "Suchen") : t("Search settings", "Einstellungen durchsuchen")} />
            {/* the areas stay mounted under the hits (hidden), so emptying the field shows them without building them again */}
            <View style={showHits ? HIDDEN : undefined}>{children}</View>
            {showHits && <SearchHits t={t} hits={hits} sections={sections} onOpen={openHit} compact={compact} />}
        </View>
    )
}

const NO_HITS: SettingsSearchDoc[] = []
const HIDDEN = { display: "none" } as const
/** the hits above the open keyboard (S22: about four); the rest follow a few per frame */
const FIRST_HITS = 5
/** hits mounted per further frame: eight with their three-line notes in one frame dropped frames while typing (S22) */
const HITS_PER_FRAME = 4

const SearchHits = React.memo(function SearchHits({ t, hits, sections, onOpen, compact }: {
    t: Translate
    hits: SettingsSearchDoc[]
    sections: readonly SearchSection[]
    onOpen: (hit: SettingsSearchDoc) => void
    compact?: boolean
}) {
    const colors = useThemeColors()
    const icons = React.useMemo(() => Object.fromEntries(sections.map(section => [section.id, section.icon])) as Record<SettingsSectionId, LucideIcon>, [sections])
    // the first hits fill the screen in the first frame, the rest follow a few per frame (all of them at once was 75 ms)
    const shown = useStaggeredCount(hits.length, FIRST_HITS, HITS_PER_FRAME)
    if (hits.length === 0) {
        return (
            <View accessible accessibilityLiveRegion="polite" className="items-center gap-1 px-4 py-10">
                <Text className="text-center text-base font-semibold">{t("No setting found", "Keine Einstellung gefunden")}</Text>
                <Muted className="text-center text-[13px] leading-[19px]">{t("Try another word or a shorter one.", "Versuch ein anderes oder ein kürzeres Wort.")}</Muted>
            </View>
        )
    }
    return (
        <View accessibilityLabel={t("Search results", "Suchergebnisse")} className="gap-0.5 overflow-hidden rounded-surface">
            {hits.slice(0, shown).map(hit => <HitRow key={hit.id} hit={hit} Icon={compact ? undefined : icons[hit.section]} accent={colors.smAccent} onOpen={onOpen} />)}
        </View>
    )
})

/** One hit; the documents are built once per language, so a row re-renders only when its hit or the callbacks change */
const HitRow = React.memo(function HitRow({ hit, Icon, accent, onOpen }: {
    hit: SettingsSearchDoc
    Icon?: LucideIcon
    accent: string
    onOpen: (hit: SettingsSearchDoc) => void
}) {
    const note = useTrueNote(hit.note)
    return (
        <Pressable accessibilityRole="button" onPress={() => onOpen(hit)}
            accessibilityLabel={[hit.title, hit.path, note].filter(Boolean).join(", ")}
            className={cn("min-h-16 w-full flex-row items-center bg-sm-surface-raised py-3 active:bg-sm-surface-control", Icon ? "gap-3.5 px-4" : "px-3.5")}>
            {Icon && <Icon size={22} color={accent} />}
            <View className="min-w-0 flex-1 gap-0.5">
                <Text className="text-base">{hit.title}</Text>
                {!!hit.path && <Text numberOfLines={1} className="text-xs font-medium text-sm-accent">{hit.path}</Text>}
                {!!note && <Muted numberOfLines={3} className="text-[13px] leading-[19px]">{note}</Muted>}
            </View>
        </Pressable>
    )
})
