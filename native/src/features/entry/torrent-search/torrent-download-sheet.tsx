import type { AnimeEntry, TorrentResult } from "@/api/types"
import { useAddDebridTorrents } from "@/api/hooks/debrid.hooks"
import { useDownloadTorrents, useTorrentFileList } from "@/api/hooks/torrent-client.hooks"
import { Notice, PickRow, RowGroup, TextAction } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { Sheet, SheetGroup } from "@/components/ui/sheet/sheet"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { type Translate, useAppLanguage } from "@/lib/language/app-language"
import { MENU_ENTRIES } from "@/lib/nav/nav-items"
import { useRouter } from "@/lib/nav/navigation"
import { useServerStatus } from "@/state/use-server-status"
import { useMeteredGuard } from "@/features/entry/torrent-search/metered-guard"
import {
    chosenBytes,
    defaultFileChoice,
    fileChoiceRequest,
    fileRowsOf,
    spaceStateOf,
    wantsFileChoice,
} from "@/features/entry/torrent-search/logic/file-choice"
import { sizeText, torrentFacts, torrentKey } from "@/features/entry/torrent-search/logic/torrent-facts"
import { canSmartSelect, downloadError, episodeList, getDefaultDestination } from "@/features/entry/torrent-search/logic/torrent-search-phone"
import { useTorrentReads } from "@/features/entry/torrent-search/logic/use-torrent-reads"
import { TorrentCard } from "@/features/entry/torrent-search/torrent-card"
import { TorrentFileChoice } from "@/features/entry/torrent-search/torrent-file-choice"
import { Paths } from "expo-file-system"
import React from "react"
import { View } from "react-native"

/** The phone's free storage (expo-file-system, a quick synchronous read, as the Downloads tab shows it); null: not known */
function readFreeSpace(): number | null {
    try {
        return Paths.availableDiskSpace
    }
    catch {
        return null
    }
}

/** Destination and episode choice, then the download through the app's own torrent client (or the debrid service). */
export function TorrentDownloadSheet({ entry, torrents: shown, t, onBack, onDone }: {
    entry: AnimeEntry
    torrents: TorrentResult[] | null
    t: Translate
    onBack: () => void
    onDone: () => void
}) {
    const language = useAppLanguage()
    const serverStatus = useServerStatus()
    const router = useRouter()
    const torrents = shown ?? []
    const library = serverStatus?.settings?.library
    const libraryPath = library?.libraryPath || library?.libraryPaths?.[0] || ""
    const destination = getDefaultDestination(entry, libraryPath)
    const missing = entry.downloadInfo?.episodesToDownload?.map(item => item.episodeNumber) ?? []
    const media = entry.media
    const smartSelect = canSmartSelect(torrents, media, missing)
    const [onlyMissing, setOnlyMissing] = React.useState(true)
    // a debrid download into a folder needs the server: without it only the torrent client downloads
    const debridOn = false
    const [viaDebrid, setViaDebrid] = React.useState(false)
    const metered = useMeteredGuard(t)
    const settingsReady = MENU_ENTRIES.some(e => e.id === "settings" && e.ready)
    const readOf = useTorrentReads(torrents)
    // one batch torrent lists its files to choose from (the stream's file chooser's list)
    const only = torrents.length === 1 ? torrents[0] : undefined
    const onlyRead = only ? readOf(only) : undefined
    const batchByName = React.useMemo(() => !!only && torrentFacts(only, onlyRead, t, language).batch, [only, onlyRead, t, language])
    const choosing = !viaDebrid && wantsFileChoice(torrents, batchByName)
    const fileList = useTorrentFileList(only, !!shown && choosing)
    const rows = React.useMemo(() => fileRowsOf(fileList.data), [fileList.data])
    // the choice a list starts from (the missing episodes, else every file); a new list starts again from its own
    const missingKey = missing.join(",")
    const episodeCount = media?.episodes ?? 0
    const absoluteOffset = entry.downloadInfo?.absoluteOffset ?? 0
    const startChoice = React.useMemo(() => rows.length ? defaultFileChoice(rows, missingKey ? missingKey.split(",").map(Number) : [], smartSelect, { episodeCount, absoluteOffset }) : null,
        [rows, missingKey, smartSelect, episodeCount, absoluteOffset])
    const [picks, setPicks] = React.useState<{ from: Set<number> | null, chosen: Set<number> } | null>(null)
    const chosen = picks && picks.from === startChoice ? picks.chosen : startChoice
    const setChosen = (next: Set<number>) => setPicks({ from: startChoice, chosen: next })
    const listWaiting = choosing && fileList.isLoading
    const listed = choosing && !!chosen && rows.length > 0
    const chosenSize = listed ? chosenBytes(rows, chosen) : 0
    // a no-break space: when the button needs a second line, the size stays whole
    const startSize = sizeText(chosenSize, language).replace(" ", "\u00A0")
    const free = listed ? readFreeSpace() : null
    const noRoom = listed && spaceStateOf(chosenSize, free) === "full"
    const toDownloads = () => {
        onDone()
        router.push("/android-downloads?kind=torrents")
    }
    const { mutate, isPending } = useDownloadTorrents(toDownloads,
        failure => toast.error(downloadError(String(failure.response?.data?.error ?? failure.message ?? ""), t)))
    const { mutate: addToDebrid, isPending: isAddingToDebrid } = useAddDebridTorrents(toDownloads)
    const debrid = debridOn && viaDebrid

    function start() {
        if (!torrents.length || !media || !destination) return
        // The debrid service downloads the torrent and the server fetches the finished files from it
        if (debrid) return addToDebrid({ torrents, destination, media })
        if (listWaiting || (listed && (chosen.size === 0 || noRoom))) return
        void metered.guard(() => mutate({
            torrents,
            destination,
            // the files left out go by the request's own `deselect` (client.ts choiceOf)
            ...(listed ? fileChoiceRequest(rows, chosen)
                : { smartSelect: { enabled: smartSelect && onlyMissing, missingEpisodeNumbers: smartSelect && onlyMissing ? missing : [] } }),
            media,
        }))
    }

    return <Sheet title={t("Download", "Herunterladen")} open={!!shown} onOpenChange={open => !open && onBack()}
        footer={<View className="flex-1 gap-2">
            {/* why the button is off, right above it: under a long file list nobody saw it */}
            {!destination && <Notice text={t("Pick a library folder first. Downloads are saved there and show up on the anime page.",
                "Wähle zuerst einen Bibliotheksordner. Downloads werden dort gespeichert und erscheinen auf der Anime-Seite.")}>
                {settingsReady && <TextAction label={t("Choose a folder", "Ordner wählen")} onPress={() => {
                    onDone()
                    router.push("/settings?tab=library")
                }} />}
            </Notice>}
            <View className="flex-row gap-2">
                <Button intent="secondary" size="lg" wrapperClassName="flex-1" onPress={onBack}>{t("Back", "Zurück")}</Button>
                <Button size="lg" wrapperClassName="flex-[2]" labelLines={2} loading={isPending || isAddingToDebrid}
                    disabled={!destination || isPending || isAddingToDebrid || listWaiting || (listed && (chosen.size === 0 || noRoom))}
                    onPress={start}>{listed && chosenSize > 0 ? t(`Download · ${startSize}`, `Herunterladen · ${startSize}`) : t("Start download", "Download starten")}</Button>
            </View>
        </View>}>
        <SheetGroup title={torrents.length === 1 ? t("Torrent", "Torrent") : t(`${torrents.length} torrents`, `${torrents.length} Torrents`)}>
            <RowGroup>
                {torrents.map(torrent => <TorrentCard key={torrentKey(torrent)} torrent={torrent} parsed={readOf(torrent)} t={t} language={language} mode="show" />)}
            </RowGroup>
        </SheetGroup>
        {debridOn && <SheetGroup title={t("Download with", "Herunterladen mit")}>
            <RowGroup>
                <PickRow radio checked={!viaDebrid} onPress={() => setViaDebrid(false)}
                    label={t("Torrent client", "Torrent-Client")} note={t("Loads from other people's devices", "Lädt von den Geräten anderer Nutzer")} />
                <PickRow radio checked={viaDebrid} onPress={() => setViaDebrid(true)}
                    label={t("Debrid service", "Debrid-Dienst")} note={t("Faster, also without seeders", "Schneller, auch ohne Seeder")} />
            </RowGroup>
        </SheetGroup>}
        {choosing && <TorrentFileChoice t={t} rows={rows} chosen={chosen} onChange={setChosen} loading={listWaiting} failed={fileList.isError}
            onRetry={() => void fileList.refetch()} free={free} />}
        {/* without a list to choose from: the whole torrent or only the missing episodes, as before */}
        {smartSelect && !debrid && !listed && !listWaiting && <SheetGroup title={t("Episodes", "Folgen")}>
            <RowGroup>
                <PickRow radio checked={onlyMissing} onPress={() => setOnlyMissing(true)}
                    label={t("Only the episodes you are missing", "Nur fehlende Folgen")} note={episodeList(missing.slice().sort((a, b) => a - b))} />
                <PickRow radio checked={!onlyMissing} onPress={() => setOnlyMissing(false)} label={t("Everything in the torrent", "Alles im Torrent")} />
            </RowGroup>
        </SheetGroup>}
        {!!destination && <SheetGroup title={t("Saved to", "Speicherort")}
            note={debrid
                ? t("The debrid service downloads the torrent, then the files are saved here. Progress is under Downloads › Torrents.",
                    "Der Debrid-Dienst lädt den Torrent, danach werden die Dateien hier gespeichert. Den Fortschritt siehst du unter Downloads › Torrents.")
                : t("Torrents download over your connection. On mobile data the app asks first. Progress is under Downloads › Torrents.",
                    "Torrents laden über deine Verbindung. Bei mobilen Daten fragt die App vorher. Den Fortschritt siehst du unter Downloads › Torrents.")}>
            <View className="rounded-surface-sm bg-sm-surface-raised px-4 py-3"><Text className="text-sm leading-[20px]">{destination}</Text></View>
        </SheetGroup>}
        {metered.dialog}
    </Sheet>
}
