import type { AnimeEntry, TorrentResult } from "@/api/types"
import { useAutoSelectProfile } from "@/api/hooks/auto-select.hooks"
import { ChipRow } from "@/components/shared/chip-row"
import { Choices, LoadingRows, Notice, SearchField, TextAction } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { EmptyState } from "@/components/ui/card/card"
import { SWAP_RISE, swapIn, swapInTiming } from "@/components/ui/core/animations"
import { Sheet, SheetGroup } from "@/components/ui/sheet/sheet"
import { Tabs } from "@/components/ui/tabs/tabs"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { type AutoSelectProfile, seasonOfAnime } from "@/core/torrent/autoselect"
import { plural, type Translate, useAppLanguage, useTr } from "@/lib/language/app-language"
import { MENU_ENTRIES } from "@/lib/nav/nav-items"
import { useRouter } from "@/lib/nav/navigation"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { useAutoPlaySelectedTorrent } from "@/features/autoplay/logic/autoplay.atoms"
import { IN_APP_PLAYER_READY } from "@/features/player/logic/player-availability"
import { useServerStatus } from "@/state/use-server-status"
import { useHandleStartDebridStream } from "@/features/entry/debrid-stream/logic/use-debrid-stream"
import { TorrentSearchKind, useHandleTorrentSearch } from "@/features/entry/torrent-search/logic/use-torrent-search"
import { useMeteredGuard } from "@/features/entry/torrent-search/metered-guard"
import { bestMatchKey, otherShowKeys, torrentKey } from "@/features/entry/torrent-search/logic/torrent-facts"
import {
    filterTorrents,
    LANGUAGE_SEARCH_WORD,
    sortTorrents,
    toggleProvider,
    type TorrentCodec,
    type TorrentLanguage,
    type TorrentSort,
    type TorrentSource,
} from "@/features/entry/torrent-search/logic/torrent-filters"
import {
    torrentSearchPhoneFiltersOpenAtom,
    torrentSearchPhoneLanguagesAtom,
    torrentSearchPhoneProvidersAtom,
    activeFilterLabels,
    episodeList,
    filtersLine,
    RESOLUTIONS,
    rowTapSettling,
    shouldLookForBatches,
    SIZES,
    sizeLabel,
    streamKind,
    toggled,
    type TorrentSheetKind,
} from "@/features/entry/torrent-search/logic/torrent-search-phone"
import { useTorrentReads } from "@/features/entry/torrent-search/logic/use-torrent-reads"
import { TorrentCard } from "@/features/entry/torrent-search/torrent-card"
import { torrentSearchSelectionAtom, type TorrentSelectionType } from "@/features/entry/torrent-search/logic/torrent-search.atoms"
import { useHandleStartTorrentStream } from "@/features/entry/torrent-stream/logic/use-torrent-stream"
import { useTorrentSearchSelectedStreamEpisode } from "@/features/entry/torrent-stream/logic/torrent-stream.atoms"
import { useAtom } from "jotai"
import React from "react"
import { Keyboard, View } from "react-native"
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { TorrentDownloadSheet } from "@/features/entry/torrent-search/torrent-download-sheet"
import { EpisodeField, FilterField } from "@/features/entry/torrent-search/torrent-filter-fields"

/*
 * The torrent sheet: one sheet to stream a torrent, stream it through debrid, or
 * download it with the app's torrent client. Providers searched together, search by episode or title, resolution, flags
 * (whole season, dual audio, seeders, 10-bit), languages, more filters (codec, source, size), then the results with their
 * own word search and sort. A download goes on to its own sheet (destination, debrid or client, only the missing episodes).
 *
 * Starting a stream needs the app's player (IN_APP_PLAYER_READY); "Choose a folder" opens the settings on Local library.
 */

export function TorrentSearchPhone({ entry }: { entry: AnimeEntry }) {
    const t = useTr()
    const [type, setType] = useAtom(torrentSearchSelectionAtom)
    const kind = streamKind(type)
    const [downloading, setDownloading] = React.useState<TorrentResult[] | null>(null)
    // The torrents picked for a download; they stay picked when the download sheet goes back to the search
    const [picked, setPicked] = React.useState<TorrentResult[]>([])
    const close = () => {
        setDownloading(null)
        setPicked([])
        setType(undefined)
    }
    const title = kind === "download" ? t("Download a torrent", "Torrent herunterladen")
        : kind === "debrid" ? t("Stream with debrid", "Mit Debrid streamen")
            : t("Stream a torrent", "Torrent streamen")
    const footer = kind === "download" && picked.length > 0
        ? <Button size="lg" wrapperClassName="flex-1" onPress={() => setDownloading(picked)}>
            {picked.length === 1 ? t("Continue", "Weiter") : t(`Continue with ${picked.length}`, `Weiter mit ${picked.length}`)}
        </Button>
        : undefined

    return <>
        {/* Stays open under the download sheet: closing it unmounted the body, so Back from the download sheet found the
            search reset (episode mode, whole season, the default filters) while the picked torrents were still picked */}
        <Sheet title={title} open={!!kind} onOpenChange={open => !open && close()} footer={footer}>
            {!!kind && <TorrentSearchBody entry={entry} type={type!} kind={kind} t={t} onDone={close} picked={picked} setPicked={setPicked} />}
        </Sheet>
        <TorrentDownloadSheet entry={entry} torrents={downloading} t={t} onBack={() => setDownloading(null)} onDone={close} />
    </>
}

function TorrentSearchBody({ entry, type, kind, t, onDone, picked, setPicked }: {
    entry: AnimeEntry
    type: TorrentSelectionType
    kind: TorrentSheetKind
    t: Translate
    onDone: () => void
    picked: TorrentResult[]
    setPicked: React.Dispatch<React.SetStateAction<TorrentResult[]>>
}) {
    const language = useAppLanguage()
    const serverStatus = useServerStatus()
    const router = useRouter()
    const { isTablet } = useTabletLayout()
    const downloadInfo = entry.downloadInfo
    const extensionsReady = MENU_ENTRIES.some(e => e.id === "extensions" && e.ready)
    const lookForBatches = React.useMemo(() => shouldLookForBatches(kind, downloadInfo, entry.media?.endDate),
        [kind, downloadInfo, entry.media?.endDate])

    const search = useHandleTorrentSearch({
        isAdult: false,
        hasEpisodesToDownload: !!downloadInfo?.episodesToDownload?.length,
        shouldLookForBatches: lookForBatches,
        downloadInfo,
        entry,
        type,
    })
    const {
        warnings, providerExtensions, selectedProviderExtension, selectedProviderExtensionId, setSelectedProviderExtensionId,
        setExtraProviderIds, setSearchAcrossProviders,
        globalFilter, setGlobalFilter, searchType, setSearchType, smartSearchBatch, setSmartSearchBatch, smartSearchEpisode,
        setSmartSearchEpisode, smartSearchResolution, setSmartSearchResolution, smartSearchBest, setSmartSearchBest,
        data, isLoading, isFetching, isError, autoRetrySeconds, refetch,
    } = search

    // Several providers are searched at once; the saved choice still installed, else the default provider alone
    const [savedProviders, setSavedProviders] = useAtom(torrentSearchPhoneProvidersAtom)
    const providerKey = (providerExtensions ?? []).map(ext => ext.id).join(",")
    const providers = React.useMemo(() => {
        const installed = new Set(providerKey.split(","))
        const saved = savedProviders.filter(id => installed.has(id))
        return saved.length ? saved : selectedProviderExtensionId !== "none" ? [selectedProviderExtensionId] : []
    }, [savedProviders, providerKey, selectedProviderExtensionId])
    const providersKey = providers.join(",")
    React.useEffect(() => {
        if (!providers.length) return
        if (providers[0] !== selectedProviderExtensionId) setSelectedProviderExtensionId(providers[0])
        setExtraProviderIds(providers.slice(1))
        setSearchAcrossProviders(providers.length > 1)
        // the joined ids stand for the list: a new array with the same providers must not search again
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [providersKey])
    const providerName = (id?: string) => providerExtensions?.find(ext => ext.id === id)?.name ?? id ?? ""

    const [languages, setLanguages] = useAtom(torrentSearchPhoneLanguagesAtom)
    const [batchOnly, setBatchOnly] = React.useState(smartSearchBatch)
    // A language word the next title search adds, e.g. " German"
    const titleSearchWord = React.useRef("")

    // Title search starts from the anime's title, episode search from nothing
    const titles = entry.media?.title
    React.useLayoutEffect(() => {
        if (searchType === TorrentSearchKind.SMART) setGlobalFilter("")
        else setGlobalFilter((titles?.romaji || titles?.english || titles?.userPreferred || "").replaceAll(":", "").replaceAll("-", "")
            + titleSearchWord.current)
        titleSearchWord.current = ""
    }, [searchType, titles, setGlobalFilter])

    const { torrentSearchStreamEpisode } = useTorrentSearchSelectedStreamEpisode()
    const { handleStreamSelection: startTorrentStream } = useHandleStartTorrentStream()
    const { handleStreamSelection: startDebridStream } = useHandleStartDebridStream()
    const { setAutoPlayTorrent } = useAutoPlaySelectedTorrent()
    const metered = useMeteredGuard(t)

    const settings = selectedProviderExtension?.settings
    const canSmart = !!settings?.canSmartSearch
    const smart = searchType === TorrentSearchKind.SMART
    const providerBatch = smart && !!settings?.smartSearchFilters?.includes("batch")
    // The main provider searches whole seasons itself when it can; otherwise the results are filtered here
    React.useEffect(() => setSmartSearchBatch(batchOnly && providerBatch), [batchOnly, providerBatch, setSmartSearchBatch])
    const [dualAudio, setDualAudio] = React.useState(false)
    const [seeded, setSeeded] = React.useState(false)
    const [tenBit, setTenBit] = React.useState(false)
    const [codecs, setCodecs] = React.useState<TorrentCodec[]>([])
    const [sources, setSources] = React.useState<TorrentSource[]>([])
    const [maxSize, setMaxSize] = React.useState(0)
    const [filtersOpen, setFiltersOpen] = useAtom(torrentSearchPhoneFiltersOpenAtom)
    const [showMore, setShowMore] = React.useState(false)
    const [resultText, setResultText] = React.useState("")
    // every opening starts at "Recommended" (a kept "Largest" put an 86 GB pack first and scrolled the chips away)
    const [sort, setSort] = React.useState<TorrentSort>("best")
    const flags = [
        { value: "batch", label: t("Whole season", "Ganze Staffel") },
        { value: "dual", label: "Dual Audio" },
        { value: "seeded", label: t("With seeders", "Mit Seedern") },
        { value: "tenbit", label: "10-Bit" },
        ...(smart && settings?.smartSearchFilters?.includes("bestReleases") ? [{ value: "best", label: t("Best releases", "Beste Releases") }] : []),
    ]
    const activeFlags = [batchOnly && "batch", dualAudio && "dual", seeded && "seeded", tenBit && "tenbit", smartSearchBest && "best"]
        .filter((flag): flag is string => !!flag)
    const toggleFlag = (value: string) => {
        if (value === "batch") setBatchOnly(!batchOnly)
        else if (value === "dual") setDualAudio(!dualAudio)
        else if (value === "seeded") setSeeded(!seeded)
        else if (value === "tenbit") setTenBit(!tenBit)
        else setSmartSearchBest(!smartSearchBest)
    }
    const languageChips: { value: TorrentLanguage, label: string }[] = [
        { value: "de", label: t("German", "Deutsch") },
        { value: "en", label: t("English", "Englisch") },
        { value: "fr", label: t("French", "Französisch") },
        { value: "es", label: t("Spanish", "Spanisch") },
        { value: "it", label: t("Italian", "Italienisch") },
        { value: "pt", label: t("Portuguese", "Portugiesisch") },
        { value: "ru", label: t("Russian", "Russisch") },
        { value: "ar", label: t("Arabic", "Arabisch") },
        { value: "zh", label: t("Chinese", "Chinesisch") },
        { value: "multi", label: "Multi-Sub" },
    ]
    const moreOn = codecs.length + sources.length + (maxSize ? 1 : 0)
    const codecChips = [{ value: "hevc", label: "HEVC (x265)" }, { value: "avc", label: "AVC (x264)" }, { value: "av1", label: "AV1" }]
    const sourceChips = [{ value: "bluray", label: "Blu-ray" }, { value: "web", label: "WEB" }]
    // what the closed filters' head counts and its line names
    const filterLabels = activeFilterLabels({ resolution: smartSearchResolution, flags: activeFlags, languages, codecs, sources, maxSize }, (what, value) => {
        const chips: { value: string, label: string }[] = what === "flags" ? flags : what === "languages" ? languageChips : what === "codecs" ? codecChips : what === "sources" ? sourceChips : []
        if (what === "resolution") return `${value}p`
        if (what === "maxSize") return sizeLabel(Number(value))
        return chips.find(chip => chip.value === value)?.label ?? value
    })
    const searched = smart
        ? kind === "download" && !batchOnly ? t(`Episode ${smartSearchEpisode}`, `Folge ${smartSearchEpisode}`) : ""
        : globalFilter.trim() ? t(`Title "${globalFilter.trim()}"`, `Titel „${globalFilter.trim()}“`) : ""
    const sorts: { value: TorrentSort, label: string }[] = [
        { value: "best", label: t("Recommended", "Empfohlen") },
        { value: "seeders", label: t("Most seeders", "Meiste Seeder") },
        { value: "newest", label: t("Newest", "Neueste") },
        { value: "smallest", label: t("Smallest", "Kleinste") },
        { value: "largest", label: t("Largest", "Größte") },
    ]
    const debridOn = !!serverStatus?.debridSettings?.enabled
    // Only the debrid stream uses the debrid cache; the built-in client and torrent streaming download from peers
    const cached = debridOn && kind === "debrid" ? data?.debridInstantAvailability ?? {} : {}

    const found = React.useMemo(() => {
        return smart ? (data?.previews ?? []).map(preview => preview.torrent).filter((item): item is TorrentResult => !!item) : data?.torrents ?? []
    }, [data?.previews, data?.torrents, smart])
    const filters = { resolution: smartSearchResolution, batch: batchOnly, languages, dualAudio, seeded, tenBit, codecs, sources, maxSize, text: resultText }
    const shown = filterTorrents(found, filters, batchOnly && providerBatch)
    // "Recommended" follows auto-select: the Best match first, a film or the live action it leaves out last
    const [reading, setReading] = React.useState(NO_READING)
    const torrents = sortTorrents(shown, sort, torrent => {
        const key = torrentKey(torrent)
        return key === reading.best ? 0 : reading.otherShow.has(key) ? 2 : 1
    })
    const clearFilters = () => {
        setBatchOnly(false)
        setLanguages([])
        setDualAudio(false)
        setSeeded(false)
        setTenBit(false)
        setCodecs([])
        setSources([])
        setMaxSize(0)
        setResultText("")
        setSmartSearchResolution("")
        setSmartSearchBest(false)
    }

    // When a language finds nothing: multi-sub releases often hold it without naming it, and whole seasons are found by title
    const multiCount = torrents.length || !languages.length || languages.includes("multi") ? 0
        : filterTorrents(found, { ...filters, languages: ["multi"] }, batchOnly && providerBatch).length
    const searchWord = languages.map(language => LANGUAGE_SEARCH_WORD[language]).find(Boolean)
    const canSearchWithLanguage = !!searchWord && (smart || !globalFilter.toLowerCase().includes(searchWord.toLowerCase()))
    const searchWithLanguage = () => {
        if (!smart) return setGlobalFilter(`${globalFilter.trim()} ${searchWord}`)
        titleSearchWord.current = ` ${searchWord}`
        setSearchType(TorrentSearchKind.SIMPLE)
    }

    // Streams start in the app's player; without it a stream row cannot be chosen
    const canStream = IN_APP_PLAYER_READY
    // When the layout last moved under the finger: a tap into the search field once landed on a row that slid there
    const shiftAt = React.useRef(0)
    const markShift = React.useCallback(() => {
        shiftAt.current = Date.now()
    }, [])
    React.useEffect(() => {
        const shown = Keyboard.addListener("keyboardDidShow", markShift)
        const hidden = Keyboard.addListener("keyboardDidHide", markShift)
        return () => {
            shown.remove()
            hidden.remove()
        }
    }, [markShift])
    const rowsKey = torrents.map(torrentKey).join("\n")
    React.useEffect(markShift, [rowsKey, markShift])
    function choose(torrent: TorrentResult) {
        if (rowTapSettling(shiftAt.current, Date.now())) return
        if (kind === "download") {
            // by the key: several providers give no info hash, and one pick would stand for all of them
            const key = torrentKey(torrent)
            setPicked(prev => prev.some(item => torrentKey(item) === key) ? prev.filter(item => torrentKey(item) !== key) : [...prev, torrent])
            return
        }
        if (!canStream) return
        const episode = torrentSearchStreamEpisode
        if (!episode?.aniDBEpisode) {
            toast.error(t("Details for this episode are still missing, so it can't be streamed yet.", "Für diese Folge fehlen noch Angaben, deshalb kann sie nicht gestreamt werden."))
            return
        }
        const aniDBEpisode = episode.aniDBEpisode
        const start = () => {
            setAutoPlayTorrent(torrent, entry)
            const common = { torrent, mediaId: entry.mediaId, episodeNumber: episode.episodeNumber, aniDBEpisode, batchEpisodeFiles: undefined }
            if (kind === "debrid") startDebridStream({ ...common, chosenFileId: "" })
            else startTorrentStream({ ...common, chosenFileIndex: undefined })
            onDone()
        }
        // Torrent streams load through the phone's own connection; debrid streams come from the service
        if (kind === "debrid") start()
        else void metered.guard(start)
    }
    const noEpisodeData = kind !== "download" && !!torrentSearchStreamEpisode && !torrentSearchStreamEpisode.aniDBEpisode
    // One function for every card, so a card only draws again when its own torrent, reading or state changes
    const chooseRef = React.useRef(choose)
    React.useLayoutEffect(() => {
        chooseRef.current = choose
    })
    const onChoose = React.useCallback((torrent: TorrentResult) => chooseRef.current(torrent), [])

    // What the names say (group, resolution, codec …): the search's own readings, the rest read a few per turn
    const readOf = useTorrentReads(found, data?.torrentMetadata)
    // "Best match": the one auto-select would take from the shown results, with the user's profile and resolution
    const { data: profile } = useAutoSelectProfile()
    const preferredResolution = serverStatus?.torrentstreamSettings?.preferredResolution ?? ""
    const wantedEpisode = kind === "download" ? (smart && !batchOnly ? smartSearchEpisode : 0) : torrentSearchStreamEpisode?.episodeNumber ?? 0
    const startYear = entry.media?.startDate?.year ?? 0
    const format = entry.media?.format ?? ""
    // the anime's season by its titles: a pack of another season is no Best match and goes last
    const animeSeason = React.useMemo(() => seasonOfAnime([entry.media?.title?.romaji, entry.media?.title?.english, ...(entry.media?.synonyms ?? [])],
        downloadInfo?.absoluteOffset ?? 0), [entry.media?.title?.romaji, entry.media?.title?.english, entry.media?.synonyms, downloadInfo?.absoluteOffset])
    // the filtered list before sorting: a new sort order must not read again
    const shownKey = shown.map(torrentKey).join("\n")
    React.useEffect(() => {
        // after the frame that shows the cards: the rule reads every name once more
        const timer = setTimeout(() => setReading(profile && shownKey ? {
            best: bestMatchKey(shown, profile as unknown as AutoSelectProfile, wantedEpisode, preferredResolution, startYear, format, animeSeason),
            otherShow: new Set(otherShowKeys(shown, wantedEpisode, startYear, format, animeSeason)),
        } : NO_READING), 0)
        return () => clearTimeout(timer)
        // the joined keys stand for the shown list: a new array of the same torrents must not choose again
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shownKey, profile, wantedEpisode, preferredResolution, startYear, format, animeSeason])
    const best = reading.best

    const missing = downloadInfo?.episodesToDownload?.map(item => item.episodeNumber).sort((a, b) => a - b) ?? []
    const context = kind === "download"
        ? missing.length ? t(`Missing episodes: ${episodeList(missing)}`, `Fehlende Folgen: ${episodeList(missing)}`) : undefined
        : torrentSearchStreamEpisode ? t(`Episode ${torrentSearchStreamEpisode.episodeNumber}`, `Folge ${torrentSearchStreamEpisode.episodeNumber}`) : undefined
    const openExtensions = () => {
        onDone()
        router.push("/extensions")
    }

    // A new sort order fades the kept rows in again (swapIn) instead of mounting every card anew
    const sortSwap = useSharedValue(1)
    const shownSort = React.useRef(sort)
    React.useLayoutEffect(() => {
        if (shownSort.current === sort) return
        shownSort.current = sort
        sortSwap.value = 0
        sortSwap.value = withTiming(1, swapInTiming(isTablet))
    }, [sort, isTablet, sortSwap])
    const sortSwapStyle = useAnimatedStyle(() => ({ opacity: sortSwap.value, transform: [{ translateY: (1 - sortSwap.value) * SWAP_RISE }] }))

    const resultsTitle = isFetching && !isLoading ? t("Results · updating", "Treffer · wird aktualisiert")
        : torrents.length < found.length ? t(`Results · ${torrents.length} of ${found.length}`, `Treffer · ${torrents.length} von ${found.length}`)
            : found.length ? t(`Results · ${found.length}`, `Treffer · ${found.length}`) : t("Results", "Treffer")

    return <>
        {/* without a provider the sheet shows only the empty state, not the missing episodes */}
        {!!context && (providerExtensions === undefined || (providerExtensions?.length ?? 0) > 0) && <Text className="-mt-1 text-[15px] text-sm-text-muted">{context}</Text>}

        {!providerExtensions?.length && providerExtensions !== undefined ? <EmptyState title={t("No torrent source", "Keine Torrent-Quelle")}
            description={t("The app finds torrents through sources. Install one under Extensions.", "Torrents findet die App über Quellen. Installiere eine unter Erweiterungen.")}>
            {extensionsReady && <Button onPress={openExtensions}>{t("Open Extensions", "Erweiterungen öffnen")}</Button>}
        </EmptyState> : <>
            {/*
              * The search and its filters fold away above the results (closed at first, kept open or closed
              * for the next search), so the first screen shows cards. Closed, a line says what is searched and filtered.
              * .75rem between head, note and content.
              */}
            <SheetGroup className={TSP_GROUP} title={filterLabels.length ? t(`Filters · ${filterLabels.length}`, `Filter · ${filterLabels.length}`) : t("Filters", "Filter")}
                action={<TextAction expanded={filtersOpen} onPress={() => setFiltersOpen(!filtersOpen)}
                    accessibilityLabel={filtersOpen ? t("Hide filters", "Filter ausblenden") : t("Show filters", "Filter anzeigen")}
                    label={filtersOpen ? t("Hide", "Ausblenden") : t("Show", "Anzeigen")} />}>
                {!filtersOpen && <Text numberOfLines={2} className="-mt-1.5 text-[13px] leading-[19px] text-sm-text-muted">
                    {filtersLine(searched, filterLabels) || t("All results, no filter on.", "Alle Treffer, kein Filter aktiv.")}
                </Text>}
                {filtersOpen && <>
                    {(providerExtensions?.length ?? 0) > 0 && <FilterField label={t("Sources", "Quellen")}
                        note={(providerExtensions?.length ?? 0) > 1
                            ? t("All chosen sources are searched at the same time.", "Alle gewählten Quellen werden gleichzeitig durchsucht.")
                            : t("Add more torrent sources to search them all at once.", "Füge weitere Torrent-Quellen hinzu, um alle gleichzeitig zu durchsuchen.")}
                        action={extensionsReady ? <TextAction label={t("Add", "Hinzufügen")} onPress={openExtensions} /> : undefined}>
                        <Choices label={t("Sources", "Quellen")} showCheck chips={(providerExtensions ?? []).map(ext => ({ value: ext.id, label: ext.name }))}
                            selected={providers} onToggle={id => setSavedProviders(toggleProvider(providers, id))} />
                    </FilterField>}
                    <FilterField label={t("Search", "Suche")}>
                        {canSmart && <Tabs value={searchType} onValueChange={value => setSearchType(value as TorrentSearchKind)}
                            items={[{ value: TorrentSearchKind.SMART, label: t("Episode", "Folge") }, { value: TorrentSearchKind.SIMPLE, label: t("Title", "Titel") }]} />}
                        {!smart && <SearchField value={globalFilter} onChangeText={setGlobalFilter} onFocus={markShift} placeholder={t("Search torrents", "Torrents suchen")} />}
                        {smart && kind === "download" && !batchOnly && <EpisodeField label={t("Episode", "Folge")} value={String(smartSearchEpisode)}
                            onChange={value => setSmartSearchEpisode(Number(value) || 1)} />}
                    </FilterField>
                    <FilterField label={t("Resolution", "Auflösung")}>
                        <Choices label={t("Resolution", "Auflösung")} chips={[{ value: "", label: t("Any", "Alle") }, ...RESOLUTIONS.map(value => ({ value, label: `${value}p` }))]}
                            selected={[smartSearchResolution]} onToggle={value => setSmartSearchResolution(value)} />
                    </FilterField>
                    <FilterField label={t("Show only", "Nur anzeigen")}>
                        <Choices label={t("Show only", "Nur anzeigen")} showCheck chips={flags} selected={activeFlags} onToggle={toggleFlag} />
                    </FilterField>
                    <FilterField label={t("Language", "Sprache")}
                        note={t("Audio or subtitles, as the release name says. Untagged releases count as English.",
                            "Ton oder Untertitel, wie im Release-Namen angegeben. Releases ohne Angabe zählen als Englisch.")}>
                        <Choices label={t("Language", "Sprache")} showCheck chips={languageChips} selected={languages}
                            onToggle={value => setLanguages(toggled(languages, value as TorrentLanguage))} />
                    </FilterField>
                    {/* the rarer ones stay folded inside the open filters */}
                    <FilterField label={t("More filters", "Weitere Filter")}
                        action={<TextAction expanded={showMore} onPress={() => setShowMore(!showMore)}
                            label={showMore ? t("Hide", "Ausblenden") : moreOn ? t(`Show · ${moreOn} on`, `Anzeigen · ${moreOn} an`) : t("Show", "Anzeigen")} />}>
                        {showMore && <>
                            <FilterField label="Codec">
                                <Choices label="Codec" showCheck selected={codecs} chips={codecChips}
                                    onToggle={value => setCodecs(toggled(codecs, value as TorrentCodec))} />
                            </FilterField>
                            <FilterField label={t("Source", "Quelle")}>
                                <Choices label={t("Source", "Quelle")} showCheck selected={sources} chips={sourceChips}
                                    onToggle={value => setSources(toggled(sources, value as TorrentSource))} />
                            </FilterField>
                            <FilterField label={t("Maximum size", "Maximale Größe")}>
                                <Choices label={t("Maximum size", "Maximale Größe")} selected={[String(maxSize)]}
                                    chips={[{ value: "0", label: t("Any size", "Jede Größe") }, ...SIZES.map(bytes => ({ value: String(bytes), label: sizeLabel(bytes) }))]}
                                    onToggle={value => setMaxSize(Number(value))} />
                            </FilterField>
                        </>}
                    </FilterField>
                    {filterLabels.length > 0 && <View className="flex-row">
                        <TextAction label={t("Clear filters", "Filter zurücksetzen")} onPress={clearFilters} />
                    </View>}
                </>}
            </SheetGroup>

            {noEpisodeData && <Notice text={t("Details for this episode are still missing, so it can't be streamed yet.",
                "Für diese Folge fehlen noch Angaben, deshalb kann sie nicht gestreamt werden.")} />}

            {warnings.extensionDoesNotSupportAdult && <Notice text={t("This source does not search adult titles.", "Diese Quelle sucht keine Titel für Erwachsene.")} />}

            {/* the note sits under the head (PhoneSheetGroup), above the results */}
            <SheetGroup className={TSP_GROUP} title={resultsTitle} intro={kind === "debrid" && debridOn ? t("Cached torrents start at once.", "Zwischengespeicherte Torrents starten sofort.") : undefined}>
                {found.length > 0 && <>
                    <SearchField value={resultText} onChangeText={setResultText} onFocus={markShift} placeholder={t("Search results: group, HEVC, -720p…", "In Treffern suchen: Gruppe, HEVC, -720p …")} />
                    {/* one row that scrolls sideways: five sort chips took two rows before the first card */}
                    <ChipRow label={t("Sort by", "Sortieren nach")} chips={sorts} selected={[sort]} onSelect={value => setSort(value as TorrentSort)} />
                </>}
                {isLoading ? <LoadingRows label={t("Searching torrents", "Torrents werden gesucht")} />
                    : isError && !found.length ? <Notice text={t("The source did not answer.", "Die Quelle hat nicht geantwortet.")}>
                            <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void refetch()} />
                        </Notice>
                        : torrents.length === 0 && found.length > 0 ? <EmptyState title={t("No torrents match the filters", "Kein Torrent passt zu den Filtern")}
                                description={plural(t, found.length, ["The filters hide 1 result.", "The filters hide {0} results."], ["Die Filter blenden 1 Treffer aus.", "Die Filter blenden {0} Treffer aus."])
                                    + (multiCount > 0 ? plural(t, multiCount,
                                        [" 1 multi-sub release often holds more subtitle languages without naming them.", " {0} multi-sub releases often hold more subtitle languages without naming them."],
                                        [" 1 Multi-Sub-Release enthält oft weitere Untertitel-Sprachen, ohne sie zu nennen.", " {0} Multi-Sub-Releases enthalten oft weitere Untertitel-Sprachen, ohne sie zu nennen."]) : "")
                                    + (canSearchWithLanguage ? t(` Releases in a language are often only found with "${searchWord}" in the search.`,
                                        ` Releases in einer Sprache findet oft erst die Suche mit „${searchWord}“.`) : "")}>
                                {multiCount > 0 && <Button intent="secondary" onPress={() => setLanguages([...languages, "multi"])}>{t("Add Multi-Sub", "Multi-Sub hinzufügen")}</Button>}
                                {canSearchWithLanguage && <Button intent="secondary" onPress={searchWithLanguage}>{t(`Search with "${searchWord}"`, `Mit „${searchWord}“ suchen`)}</Button>}
                                <Button intent="secondary" onPress={clearFilters}>{t("Clear filters", "Filter zurücksetzen")}</Button>
                            </EmptyState>
                            : torrents.length === 0 ? <EmptyState title={t("No torrents found", "Keine Torrents gefunden")}
                                    description={autoRetrySeconds ? t(`Trying again in ${autoRetrySeconds} s.`, `Neuer Versuch in ${autoRetrySeconds} s.`)
                                        : smart ? t("Search by title finds more.", "Die Suche nach Titel findet mehr.") : undefined}>
                                    {smart && <Button intent="secondary" onPress={() => setSearchType(TorrentSearchKind.SIMPLE)}>{t("Search by title", "Nach Titel suchen")}</Button>}
                                </EmptyState>
                                // A new sort order rises in instead of the rows jumping to their new places in one frame
                                : <Animated.View entering={swapIn(isTablet)}><Animated.View style={sortSwapStyle} className="gap-0.5 overflow-hidden rounded-surface">
                                    {torrents.map(torrent => <TorrentCard key={torrentKey(torrent)} torrent={torrent} parsed={readOf(torrent)} t={t} language={language}
                                        mode={kind === "download" ? "pick" : "stream"} provider={providerName(torrent.provider)} best={best === torrentKey(torrent)}
                                        otherShow={reading.otherShow.has(torrentKey(torrent))}
                                        cached={!!torrent.infoHash && !!cached[torrent.infoHash]} checked={kind === "download" && picked.some(item => torrentKey(item) === torrentKey(torrent))}
                                        disabled={kind !== "download" && !canStream} onChoose={onChoose} />)}
                                </Animated.View></Animated.View>}
            </SheetGroup>
        </>}
        {metered.dialog}
    </>
}

/** The auto-select reading of the shown results before it is read: no Best match, none of another show */
const NO_READING: { best: string, otherShow: ReadonlySet<string> } = { best: "", otherShow: new Set() }

/** The sheet's groups are .75rem apart (the plain sheet group has .625rem) */
const TSP_GROUP = "gap-3"
