import type { Anime_Entry } from "@/api/generated/types"
import {
    useGetOnlinestreamMapping,
    useOnlinestreamManualMapping,
    useOnlinestreamManualSearch,
    useRemoveOnlinestreamMapping,
} from "@/api/hooks/onlinestream.hooks"
import { RowGroup, SearchField } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { Dialog, Sheet } from "@/components/ui/sheet/sheet"
import { SwitchRow } from "@/components/ui/switch/switch"
import { Muted, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { isStremioProvider } from "@/api/hooks/stremio.hooks"
import { isNoEntryFound, matchedTitle } from "@/main/onlinestream/_lib/onlinestream-source"
import { openInAppBrowser } from "@/lib/helpers/browser"
import { useThemeColors } from "@/lib/theme/appearance"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import ExternalLink from "lucide-react-native/icons/external-link"
import React from "react"
import { ActivityIndicator, Pressable, View } from "react-native"

/*
 * "Manual match" of the online stream page (web onlinestream-manual-matching.tsx, Android sheet): the current match with
 * Remove, one search row with the anime's title filled in, "Search dubs", large result rows; a tap asks before the title
 * is used, the ↗ opens the provider's page.
 */
export function OnlinestreamManualMappingSheet({ entry, provider, providerName, noMatch, open, onOpenChange }: {
    entry: Anime_Entry
    provider: string
    /** the provider's shown name; the id of an APK source is only a number */
    providerName: string
    /** the source gave no episodes for this anime: nothing is matched yet */
    noMatch: boolean
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    const t = useTr()
    return <Sheet compact open={open} onOpenChange={onOpenChange} title={t("Match by hand", "Von Hand zuordnen")}
        description={t(`Pick the matching title on ${providerName}.`, `Wähle den passenden Titel bei ${providerName}.`)}>
        {open && (isStremioProvider(provider)
            ? <Muted className="px-4 pb-4">{t("Not needed for add-ons: they find the anime by its ID.", "Bei Addons nicht nötig: Sie finden den Anime über seine ID.")}</Muted>
            : <MatchContent entry={entry} provider={provider} noMatch={noMatch} onMatched={() => onOpenChange(false)} />)}
    </Sheet>
}

function MatchContent({ entry, provider, noMatch, onMatched }: { entry: Anime_Entry, provider: string, noMatch: boolean, onMatched: () => void }) {
    const colors = useThemeColors()
    const t = useTr()
    const { data: existingMapping, isLoading: mappingLoading } = useGetOnlinestreamMapping({ provider, mediaId: entry.mediaId })
    const { mutate: search, data: results, isPending: searching, isSuccess, isError, error } = useOnlinestreamManualSearch(entry.mediaId, provider)
    // "No entry found" comes as an error too and gets the same hint as an empty list
    const searched = isSuccess || isError
    const { mutateAsync: match, isPending: matching } = useOnlinestreamManualMapping()
    const { mutate: unmatch, isPending: unmatching } = useRemoveOnlinestreamMapping()
    // Provider searches match short titles best: start with the part before the subtitle
    const [query, setQuery] = React.useState((entry.media?.title?.romaji || entry.media?.title?.userPreferred || "").split(/[:：]/)[0].trim())
    const [dubbed, setDubbed] = React.useState(false)
    const [chosen, setChosen] = React.useState<{ id: string, title: string } | null>(null)

    const runSearch = () => {
        if (query.trim() && !searching && !matching) search({ provider, query: query.trim(), dubbed })
    }
    // the title is filled in already: its results are there without a tap
    const searchOnOpen = React.useEffectEvent(runSearch)
    React.useEffect(() => searchOnOpen(), [])

    return <View className="gap-4">
        <View accessibilityLiveRegion="polite" className="min-h-14 flex-row items-center gap-3 rounded-surface bg-sm-surface-raised px-4 py-2.5">
            {mappingLoading ? <ActivityIndicator color={colors.smAccent} /> : <>
                <View className="min-w-0 flex-1">
                    <Muted className="text-[13px]">{existingMapping?.animeId ? t("Matched to", "Zugeordnet zu") : t("Currently", "Aktuell")}</Muted>
                    <Text numberOfLines={1} className="text-[15px] font-semibold">{matchedTitle(existingMapping?.animeId) || (noMatch ? t("No match yet", "Noch keine Zuordnung") : t("Automatic match", "Automatische Zuordnung"))}</Text>
                </View>
                {!!existingMapping?.animeId && <Button intent="text" disabled={unmatching} onPress={() => unmatch({ provider, mediaId: entry.mediaId })}>
                    {t("Remove", "Entfernen")}
                </Button>}
            </>}
        </View>

        <View className="flex-row items-center gap-2">
            <View className="min-w-0 flex-1">
                <SearchField value={query} onChangeText={setQuery} placeholder={t("Search title", "Titel suchen")} onSubmit={runSearch} />
            </View>
            <Button disabled={!query.trim() || searching || matching} onPress={runSearch}>{t("Search", "Suchen")}</Button>
        </View>

        <RowGroup>
            <SwitchRow label={t("Search dubs", "Nach Dub suchen")} description={t("Only if the source lists dubs separately", "Nur wenn die Quelle Dub getrennt führt")}
                checked={dubbed} onCheckedChange={setDubbed} />
        </RowGroup>

        {searching ? <ActivityIndicator color={colors.smAccent} />
            : isError && !isNoEntryFound(error) ? <View className="items-center gap-3">
                <Muted accessibilityLiveRegion="polite" className="text-center">{t("The search failed.", "Die Suche ist fehlgeschlagen.")}</Muted>
                <Button size="md" intent="secondary" onPress={runSearch}>{t("Try again", "Erneut versuchen")}</Button>
            </View>
                : searched && !results?.length ? <Muted className="text-center">{t("No titles found. Try a shorter or English title.", "Keine Titel gefunden. Probiere einen kürzeren oder den englischen Titel.")}</Muted>
                : !!results?.length && <RowGroup>
                    {results.map(item => <View key={item.id} className="min-h-14 flex-row items-center bg-sm-surface-raised">
                        <Pressable accessibilityRole="button" onPress={() => setChosen({ id: item.id, title: item.title })}
                            className="min-h-14 min-w-0 flex-1 flex-row items-center gap-3 px-4 py-2.5 active:bg-sm-surface-control">
                            <Text numberOfLines={2} className="min-w-0 flex-1 text-[15px]">{item.title}</Text>
                            <ChevronRight size={18} color={colors.smTextSubtle} />
                        </Pressable>
                        {!!item.url && <Pressable accessibilityRole="link" accessibilityLabel={t(`Open ${item.title} in browser`, `${item.title} im Browser öffnen`)}
                            onPress={() => openInAppBrowser(item.url)} className="h-14 w-14 items-center justify-center active:bg-sm-surface-control">
                            <ExternalLink size={18} color={colors.smTextMuted} />
                        </Pressable>}
                    </View>)}
                </RowGroup>}

        <Dialog open={!!chosen} onOpenChange={next => !next && setChosen(null)} title={t("Use this title?", "Diesen Titel verwenden?")}
            description={chosen ? t(`Load the episodes from "${chosen.title}"?`, `Folgen von „${chosen.title}“ laden?`) : undefined}
            footer={<>
                <Button intent="secondary" onPress={() => setChosen(null)}>{t("Cancel", "Abbrechen")}</Button>
                <Button loading={matching} onPress={() => {
                    if (!chosen) return
                    // not a callback of the call: the page may be built anew while this runs, and the sheet has to close anyway
                    match({ provider, mediaId: entry.mediaId, animeId: chosen.id }).then(() => {
                        setChosen(null)
                        onMatched()
                    }, () => {})
                }}>{t("Use title", "Titel verwenden")}</Button>
            </>} />
    </View>
}
