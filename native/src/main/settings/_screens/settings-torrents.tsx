import { useServerMutation, useServerQuery } from "@/api/client/requests"
import type { SaveDebridSettings_Variables, SaveTorrentstreamSettings_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Models_DebridSettings, Models_TorrentstreamSettings } from "@/api/generated/types"
import { useAnimeListTorrentProviderExtensions } from "@/api/hooks/extensions.hooks"
import { Notice, TextAction } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { useReleaseFocusOnLeave } from "@/components/ui/core/page-focus"
import { cn } from "@/components/ui/core/styling"
import { toast } from "@/components/ui/toast/toast-store"
import { Muted, Text } from "@/components/ui/text/text"
import { type Translate, useTr } from "@/lib/app-language"
import { setFieldBlock } from "@/lib/keyboard-room"
import { useThemeColors } from "@/lib/theme/appearance"
import { accentInput } from "@/lib/theme/tokens"
import { serverStatusAtom } from "@/main/_atoms/server-status.atoms"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { AutoSelectGroup } from "@/main/settings/_screens/settings-auto-select"
import { enqueue, LinkRow, LocalSwitch, pendingAtom, saveFailed, type SelectOption, SelectRow, SettingsGroup, usePending, useSaveSetting, useSettingValue } from "@/main/settings/_components/settings-kit"
import { debridProviderPatch, debridSwitchPatch, keyCheckDetail, keyRefused, limitOptions, planRestricted, type SettingsSectionId } from "@/main/settings/_lib/settings-phone"
import { useQueryClient } from "@tanstack/react-query"
import { useAtomValue, useStore } from "jotai"
import React from "react"
import { Keyboard, TextInput, type TextInputInstance, View } from "react-native"
import { keepsFocusOnSubmit } from "@/main/settings/_lib/settings-focus"

/*
 * Torrents & debrid (settings-phone-torrents.tsx): the torrent search provider, torrent streaming, auto-select, downloads
 * with the built-in client and a debrid service. Torrent streaming and debrid are their own settings rows on the server
 * (PATCH /torrentstream/settings, PATCH /debrid/settings with the whole row); a change is saved at once as the stored row
 * plus the change. Left out (desktop only): the client's host and port, the stream URL address for desktop players, the
 * cache folder, IPv6, slow seeding and accelerated startup.
 */

type Kind = "torrentstream" | "debrid"
/** `stopSeedingWhenFinished` is the app's own field of the row (4.2.0, core/torrent/torrent.ts), not one of the server's type */
type TorrentstreamRow = Models_TorrentstreamSettings & { stopSeedingWhenFinished?: boolean }
type Row<K extends Kind> = K extends "torrentstream" ? TorrentstreamRow : Models_DebridSettings

const STATUS_FIELD = { torrentstream: "torrentstreamSettings", debrid: "debridSettings" } as const
const SAVE = { torrentstream: API_ENDPOINTS.TORRENTSTREAM.SaveTorrentstreamSettings, debrid: API_ENDPOINTS.DEBRID.SaveDebridSettings }
const LIST_FIELDS = new Set(["enabled", "provider", "includeInLibrary", "includeDebridStreamInLibrary"])

/** Saves fields of the torrent streaming or debrid row on top of the stored row; resolves to the stored row, or null. */
function useSaveRow<K extends Kind>(kind: K) {
    const t = useTr()
    const qc = useQueryClient()
    const store = useStore()
    const { begin, end } = usePending()
    const { mutateAsync } = useServerMutation<Row<K>, SaveTorrentstreamSettings_Variables | SaveDebridSettings_Variables>({
        endpoint: SAVE[kind].endpoint,
        method: SAVE[kind].methods[0],
        mutationKey: [SAVE[kind].key, "settings-phone"],
        // No default toast or console output: the request carries the debrid API key
        onError: () => {},
    })
    return React.useCallback(async (patch: Partial<Row<K>>): Promise<Row<K> | null> => {
        const entries = Object.fromEntries(Object.entries(patch).map(([field, value]) => [`${kind}:${field}`, value]))
        begin(entries)
        try {
            const saved = await enqueue(() => {
                const stored = store.get(serverStatusAtom)?.[STATUS_FIELD[kind]]
                // Fields still being saved by an earlier change go along, so this save cannot undo them
                const pending = Object.fromEntries(Object.entries(store.get(pendingAtom))
                    .filter(([key]) => key.startsWith(`${kind}:`)).map(([key, value]) => [key.slice(kind.length + 1), value]))
                const settings = { ...stored, ...pending, ...patch } as Models_TorrentstreamSettings & Models_DebridSettings
                return mutateAsync({ settings })
            })
            const status = store.get(serverStatusAtom)
            if (saved && status) {
                const next = { ...status, [STATUS_FIELD[kind]]: saved }
                store.set(serverStatusAtom, next)
                qc.setQueryData([API_ENDPOINTS.STATUS.GetStatus.key], next)
            }
            // these fields decide whether streamed titles are in the anime lists (core/library/home.ts streamingInLists)
            if (saved && Object.keys(patch).some(field => LIST_FIELDS.has(field))) {
                for (const key of [API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key, API_ENDPOINTS.ANIME_ENTRIES.GetMissingEpisodes.key]) {
                    void qc.invalidateQueries({ queryKey: [key] })
                }
            }
            return (saved ?? null) as Row<K> | null
        }
        catch (error) {
            if (kind === "debrid" && keyRefused(error)) {
                toast.error(t("The service did not accept the API key, so it was not saved.", "Der Dienst hat den API-Schlüssel nicht angenommen, deshalb wurde er nicht gespeichert."))
            }
            else saveFailed(t)
            return null
        }
        finally {
            end(entries)
        }
    }, [begin, end, kind, mutateAsync, qc, store, t])
}

/** A field of the row as shown: the value being saved, else the stored one. */
export function useRowValue<K extends Kind, F extends keyof Row<K>>(kind: K, field: F, fallback: Row<K>[F]): Row<K>[F] {
    const status = useServerStatus()
    const pending = useAtomValue(pendingAtom)
    const key = `${kind}:${String(field)}`
    if (key in pending) return pending[key] as Row<K>[F]
    const stored = (status?.[STATUS_FIELD[kind]] as Row<K> | undefined)?.[field]
    return (stored ?? fallback) as Row<K>[F]
}

function RowSwitch<K extends Kind>({ kind, field, label, note, sub, defaultChecked }: {
    kind: K
    field: keyof Row<K> & string
    label: string
    note?: string
    sub?: boolean
    /** The row's value on a fresh app (core/start/without-server.ts) */
    defaultChecked?: boolean
}) {
    const save = useSaveRow(kind)
    const value = useRowValue(kind, field as keyof Row<K>, false as Row<K>[keyof Row<K>])
    return <LocalSwitch label={label} note={note} checked={!!value} sub={sub} defaultChecked={defaultChecked}
        onCheckedChange={checked => void save({ [field]: checked } as Partial<Row<K>>)} />
}

function resolutionOptions(t: Translate): SelectOption[] {
    return [
        {
            value: "-", label: t("Highest", "Höchste"),
            note: t("The best quality on offer. Needs the most data.", "Die beste angebotene Qualität. Braucht die meisten Daten."),
        },
        { value: "1080", label: "1080p" },
        { value: "720", label: "720p" },
        { value: "480", label: "480p", note: t("Smallest files, for slow or mobile connections.", "Kleinste Dateien, für langsame oder mobile Verbindungen.") },
    ]
}

export function SettingsTorrentsSection({ t, onOpen, onOpenExtensions }: {
    t: Translate
    onOpen: (id: SettingsSectionId) => void
    /** null while the Extensions screen (2.11) is not ready */
    onOpenExtensions: (() => void) | null
}) {
    return <>
        <ProvidersGroup t={t} onOpenExtensions={onOpenExtensions} />
        <StreamingGroup t={t} />
        <AutoSelectGroup t={t} />
        <DownloadsGroup t={t} onOpen={onOpen} />
        <DebridGroup t={t} />
    </>
}

/**
 * The search provider for torrents, from the installed torrent provider extensions ("main" ones, as on the desktop page).
 * There is no "None" on phones: the torrent search searches the first installed provider when the stored one is "none"
 * (earlier Android versions stored it themselves) or no longer installed, and that is the provider shown here.
 */
function ProvidersGroup({ t, onOpenExtensions }: { t: Translate, onOpenExtensions: (() => void) | null }) {
    const save = useSaveSetting()
    const stored = useSettingValue("library.torrentProvider", "")
    const { data: extensions, isLoading, isError, refetch } = useAnimeListTorrentProviderExtensions()
    const providers = (extensions ?? []).filter(extension => extension?.settings?.type === "main")
        .map(extension => ({ value: extension.id, label: extension.name })).sort((a, b) => a.label.localeCompare(b.label))
    const searched = (extensions ?? []).find(extension => extension.id === stored) ?? extensions?.[0]
    const value = searched?.id ?? ""
    const shown = providers.some(option => option.value === value) || !searched ? providers : [...providers, { value, label: searched.name }]

    return <SettingsGroup title={t("Torrent sources", "Torrent-Quellen")}
        note={t("Torrent sources are extensions that search torrent sites for you.", "Torrent-Quellen sind Erweiterungen, die Torrent-Seiten für dich durchsuchen.")}>
        {isError && !extensions
            ? <Notice text={t("Your extensions could not be loaded.", "Deine Erweiterungen konnten nicht geladen werden.")}>
                <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void refetch()} />
            </Notice>
            : !isLoading && !providers.length
            ? <Notice text={t("No torrent source is installed. You can install one under Extensions.",
                "Keine Torrent-Quelle installiert. Du kannst eine unter Erweiterungen installieren.")}>
                {!!onOpenExtensions && <TextAction label={t("Open Extensions", "Erweiterungen öffnen")} onPress={onOpenExtensions} />}
            </Notice>
            : <SelectRow label={t("Default source", "Standard-Quelle")} value={value} options={shown} disabled={isLoading}
                note={t("Searched when you look for torrents of an episode.", "Wird durchsucht, wenn du Torrents für eine Folge suchst.")}
                onChange={next => void save("library.torrentProvider", next)} />}
    </SettingsGroup>
}

/** Torrent streaming: plays an episode while its torrent downloads. */
function StreamingGroup({ t }: { t: Translate }) {
    const save = useSaveRow("torrentstream")
    const enabled = useRowValue("torrentstream", "enabled", false)
    const autoSelect = useRowValue("torrentstream", "autoSelect", false)
    const resolution = useRowValue("torrentstream", "preferredResolution", "")

    return <SettingsGroup title={t("Streaming torrents", "Torrents streamen")}
        note={t("Torrents use your connection's data, mobile data too. The app stores streamed data temporarily while you watch.",
            "Torrents verbrauchen dein Datenvolumen, auch mobile Daten. Gestreamte Daten speichert die App beim Schauen vorübergehend.")}>
        <RowSwitch kind="torrentstream" field="enabled" label={t("Torrent streaming", "Torrent-Streaming")} defaultChecked={false}
            note={t("Play episodes from torrents while they download.", "Folgen aus Torrents abspielen, während sie heruntergeladen werden.")} />
        {enabled && <>
            <RowSwitch kind="torrentstream" field="autoSelect" label={t("Auto-select the best torrent", "Besten Torrent automatisch wählen")} defaultChecked
                note={t("Picks a torrent for you instead of showing the list.", "Wählt einen Torrent für dich, statt die Liste zu zeigen.")} sub />
            {autoSelect && <SelectRow label={t("Preferred resolution", "Bevorzugte Auflösung")} value={resolution || "-"} options={resolutionOptions(t)} sub
                note={t("The quality the automatic choice looks for first.", "Die Qualität, nach der die automatische Wahl zuerst sucht.")} defaultValue="-"
                onChange={next => void save({ preferredResolution: next === "-" ? "" : next })} />}
            <RowSwitch kind="torrentstream" field="preloadNextStream" label={t("Preload the next episode", "Nächste Folge vorab laden")} defaultChecked={false}
                note={t("Starts downloading it in the background. Experimental, uses more data.", "Lädt sie im Hintergrund. Experimentell, braucht mehr Daten.")} sub />
            <RowSwitch kind="torrentstream" field="includeInLibrary" label={t("Torrent streaming titles in your anime lists", "Torrent-Streaming-Titel in deinen Anime-Listen")} defaultChecked={false}
                note={t("Shows the titles you are streaming in your anime lists.", "Zeigt gestreamte Titel in deinen Anime-Listen.")} sub />
        </>}
    </SettingsGroup>
}

/** Downloads with the built-in torrent client (the only client on a phone). */
function DownloadsGroup({ t, onOpen }: { t: Translate, onOpen: (id: SettingsSectionId) => void }) {
    const save = useSaveSetting()
    const libraryPath = useSettingValue("library.libraryPath", "")
    const libraryPaths = useSettingValue<string[] | null>("library.libraryPaths", []) ?? []
    const download = useSettingValue("torrent.seanimeDownloadLimit", 0)
    const upload = useSettingValue("torrent.seanimeUploadLimit", 0)
    const active = useSettingValue("torrent.seanimeMaxActiveDownloads", 0) || 3
    const noFolder = !libraryPath.trim() && !libraryPaths.length
    const unlimited = t("Unlimited", "Unbegrenzt")

    return <SettingsGroup title={t("Downloads", "Downloads")}
        note={t("Downloaded torrents are saved to your local library folder.", "Heruntergeladene Torrents landen in deinem lokalen Bibliotheksordner.")}
        notice={noFolder && <Notice text={t("No library folder is set yet. Choose one before you download.",
            "Es ist noch kein Bibliotheksordner festgelegt. Wähle einen, bevor du etwas herunterlädst.")}>
            <TextAction label={t("Open Local library", "Lokale Bibliothek öffnen")} onPress={() => onOpen("library")} />
        </Notice>}>
        <SelectRow label={t("Download limit", "Download-Limit")} value={String(download)} defaultValue="0"
            note={t("The top speed for downloads. A limit leaves room for other apps.", "Die Höchstgeschwindigkeit für Downloads. Ein Limit lässt anderen Apps Platz.")}
            options={limitOptions([0, 512, 1024, 2048, 5120, 10240, 20480], download, unlimited)}
            onChange={next => void save("torrent.seanimeDownloadLimit", Number(next))} />
        <SelectRow label={t("Upload limit", "Upload-Limit")} value={String(upload)} defaultValue="0"
            note={t("Sharing back is part of how torrents work. A low limit saves data.", "Teilen gehört zu Torrents dazu. Ein niedriges Limit spart Daten.")}
            options={limitOptions([0, 64, 128, 256, 512, 1024, 2048], upload, unlimited)}
            onChange={next => void save("torrent.seanimeUploadLimit", Number(next))} />
        <SelectRow label={t("Downloads at the same time", "Gleichzeitige Downloads")} value={String(active)} defaultValue="3"
            options={Array.from(new Set([1, 2, 3, 4, 5, active])).sort((a, b) => a - b).map(n => ({ value: String(n), label: String(n) }))}
            note={t("The others wait for their turn. A stream never waits.", "Die anderen warten, bis sie dran sind. Ein Stream wartet nie.")}
            onChange={next => void save("torrent.seanimeMaxActiveDownloads", Number(next))} />
        <RowSwitch kind="torrentstream" field="stopSeedingWhenFinished" label={t("Stop sharing when finished", "Teilen beenden, wenn fertig")} defaultChecked={false}
            note={t("Pauses a download once it is complete instead of sharing it on.", "Pausiert einen Download, sobald er fertig ist, statt ihn weiter zu teilen.")} />
    </SettingsGroup>
}

/** Values the server accepts (debrid/client/repository.go InitializeProvider). */
const DEBRID_PROVIDERS = [
    { value: "torbox", label: "TorBox" },
    { value: "realdebrid", label: "Real-Debrid" },
    { value: "alldebrid", label: "AllDebrid" },
    { value: "premiumize", label: "Premiumize" },
    { value: "offcloud", label: "Offcloud" },
]

type KeyCheck = { state: "idle" | "checking" | "ok" } | { state: "failed", detail: string }

/**
 * Debrid: provider, API key, streaming. Saving never fails for a wrong key: the server stores the row and only logs that the
 * provider could not sign in (InitializeProvider; TorBox and Real-Debrid do not even check the key there). So the key is
 * checked afterwards by asking the provider for its torrent list (GET /debrid/torrents), whose error shows in the group.
 */
function DebridGroup({ t }: { t: Translate }) {
    const save = useSaveRow("debrid")
    const status = useServerStatus()
    const stored = status?.debridSettings
    const enabled = useRowValue("debrid", "enabled", false)
    const provider = useRowValue("debrid", "provider", "")
    const autoSelect = useRowValue("debrid", "streamAutoSelect", false)
    const resolution = useRowValue("debrid", "streamPreferredResolution", "")
    const providerName = DEBRID_PROVIDERS.find(item => item.value === provider)?.label ?? provider
    const check = useKeyCheck(stored)
    const failed = check.result.state === "failed" ? check.result.detail : null
    /*
     * The last group of the page: turned off, its rows went at once, the page at its end was cut short and slid down, and
     * a quick next tap hit "Downloads at the same time" (stress test 4.5.0 N2). The group keeps the room it had while the
     * page stays open; turned on again it gives it back to the rows.
     */
    const [height, setHeight] = React.useState(0)
    const [room, setRoom] = React.useState(0)
    const [wasEnabled, setWasEnabled] = React.useState(!!enabled)
    if (wasEnabled !== !!enabled) {
        setWasEnabled(!!enabled)
        setRoom(enabled ? 0 : height)
    }

    return <View style={{ minHeight: room }} onLayout={event => {
        const next = event.nativeEvent.layout.height
        setHeight(previous => previous === next ? previous : next)
    }}><SettingsGroup title={t("Debrid", "Debrid")}
        note={t("A paid service that downloads torrents for you and streams them from its servers.",
            "Ein kostenpflichtiger Dienst, der Torrents für dich herunterlädt und von seinen Servern streamt.")}>
        {/* On only with a provider: without one debrid cannot run, the switch says so instead (choosing None turns it off) */}
        <LocalSwitch label={t("Debrid service", "Debrid-Dienst")} checked={!!enabled} defaultChecked={false}
            note={t("Stream and download through your debrid account.", "Über dein Debrid-Konto streamen und herunterladen.")}
            onCheckedChange={checked => {
                const patch = debridSwitchPatch(checked, provider)
                if (patch) void save(patch)
                else toast.error(t("Choose a source first.", "Wähle zuerst eine Quelle."))
            }} />
        <SelectRow label={t("Service", "Dienst")} value={provider || "-"} sub defaultValue="-"
            note={t("The service your account is with. None turns debrid off.", "Der Dienst, bei dem dein Konto ist. Keiner schaltet Debrid aus.")}
            options={[{ value: "-", label: t("None", "Keiner") }, ...DEBRID_PROVIDERS]}
            onChange={next => void save(debridProviderPatch(next))} />
        {enabled && <>
            {!!provider && <ApiKeyField t={t} providerName={providerName} hasKey={!!stored?.apiKey} check={check.result}
                onSave={async key => !!await save({ apiKey: key })} />}
            {/* like the TMDB token: a saved key goes with its own row (stress test 4.5.0 N1) */}
            {!!provider && !!stored?.apiKey && <LinkRow label={t("Remove key", "Schlüssel entfernen")} tone="danger" chevron={false} sub
                onPress={() => void save({ apiKey: "" })} />}
            {failed !== null && <Notice text={planRestricted(failed)
                ? t(`${providerName} knows the key, but your plan does not include API access, which the app needs.`,
                    `${providerName} kennt den Schlüssel, aber dein Tarif enthält keinen API-Zugang, den die App braucht.`)
                : t(`${providerName} did not accept the API key, or could not be reached.`, `${providerName} hat den API-Schlüssel nicht angenommen oder war nicht erreichbar.`)}>
                {/* The raw answer only when it says something beyond the plan (settings audit daa7b8c: no cut-off raw JSON) */}
                {!!failed && !planRestricted(failed) && <Muted className="w-full px-2 text-[13px] leading-[19px]">{failed}</Muted>}
                <TextAction label={t("Check again", "Erneut prüfen")} onPress={check.run} />
            </Notice>}
            <RowSwitch kind="debrid" field="streamAutoSelect" label={t("Auto-select the best torrent", "Besten Torrent automatisch wählen")} defaultChecked={false}
                note={t("Picks a torrent your debrid service already has instead of showing the list.", "Wählt einen Torrent, den dein Debrid-Dienst schon hat, statt die Liste zu zeigen.")} sub />
            {autoSelect && <SelectRow label={t("Preferred resolution", "Bevorzugte Auflösung")} value={resolution || "-"} options={resolutionOptions(t)} sub
                note={t("The quality the automatic choice looks for first.", "Die Qualität, nach der die automatische Wahl zuerst sucht.")} defaultValue="-"
                onChange={next => void save({ streamPreferredResolution: next === "-" ? "" : next })} />}
            <RowSwitch kind="debrid" field="includeDebridStreamInLibrary" label={t("Debrid streaming titles in your anime lists", "Debrid-Streaming-Titel in deinen Anime-Listen")} defaultChecked={false}
                note={t("Shows the titles you are streaming in your anime lists.", "Zeigt gestreamte Titel in deinen Anime-Listen.")} sub />
        </>}
    </SettingsGroup></View>
}

/** A short fingerprint of the key for the query key, so the key itself never sits in the query cache */
function fingerprint(key: string) {
    let hash = 5381
    for (let i = 0; i < key.length; i++) hash = ((hash << 5) + hash + key.charCodeAt(i)) | 0
    return hash
}

/**
 * Checks the stored key when the area opens and whenever the server's enabled flag, provider or key changes (a query keyed
 * by them); "Check again" asks once more. No error toast: the result shows in the group.
 */
function useKeyCheck(stored: Models_DebridSettings | undefined) {
    const ready = !!stored?.enabled && !!stored.provider && !!stored.apiKey
    const key = stored?.apiKey ?? ""
    const { isFetching, isError, isSuccess, error, refetch } = useServerQuery<unknown>({
        endpoint: API_ENDPOINTS.DEBRID.DebridGetTorrents.endpoint,
        method: API_ENDPOINTS.DEBRID.DebridGetTorrents.methods[0],
        queryKey: [API_ENDPOINTS.DEBRID.DebridGetTorrents.key, "settings-key-check", stored?.provider, fingerprint(key)],
        enabled: ready,
        retry: false,
        gcTime: 0,
        refetchOnWindowFocus: false,
        muteError: true,
    })
    const result: KeyCheck = !ready ? { state: "idle" }
        : isFetching ? { state: "checking" }
            : isError ? { state: "failed", detail: keyCheckDetail(error, key) }
                : isSuccess ? { state: "ok" } : { state: "idle" }
    return { result, run: () => void refetch() }
}

/** The key is typed into an empty password field and saved with its own button; the stored key is never put back on screen. */
function ApiKeyField({ t, providerName, hasKey, check, onSave }: {
    t: Translate
    providerName: string
    hasKey: boolean
    check: KeyCheck
    onSave: (key: string) => Promise<boolean>
}) {
    const colors = useThemeColors()
    const [draft, setDraft] = React.useState("")
    const [saving, setSaving] = React.useState(false)
    const field = React.useRef<TextInputInstance>(null)
    useReleaseFocusOnLeave(field)
    // the whole row (field, hint, save button) stays above the keyboard, not only the text box (tablet run 4.5.0 R2)
    const row = React.useRef<React.ComponentRef<typeof View>>(null)
    React.useEffect(() => {
        const input = field.current
        setFieldBlock(input, row)
        return () => setFieldBlock(input, null)
    }, [])
    const note = check.state === "checking" ? t("Checking the key…", "Schlüssel wird geprüft …")
        : check.state === "ok" ? t(`Connected to ${providerName}.`, `Mit ${providerName} verbunden.`)
            : hasKey ? t("A key is saved. Enter a new one to replace it.", "Ein Schlüssel ist gespeichert. Gib einen neuen ein, um ihn zu ersetzen.")
                : t(`Find it in your ${providerName} account settings.`, `Du findest ihn in den Kontoeinstellungen von ${providerName}.`)
    const submit = async () => {
        const key = draft.trim()
        if (!key || saving) return
        setSaving(true)
        const ok = await onSave(key)
        setSaving(false)
        if (ok) setDraft("")
    }
    return (
        <View ref={row} className="gap-2 bg-sm-surface-raised py-3 pl-8 pr-4">
            <Text className="text-base">{t("API key", "API-Schlüssel")}</Text>
            <TextInput {...accentInput} ref={field} value={draft} onChangeText={setDraft} secureTextEntry autoComplete="off" autoCapitalize="none" autoCorrect={false}
                accessibilityLabel={t("API key", "API-Schlüssel")} returnKeyType="done" submitBehavior="submit"
                onSubmitEditing={() => {
                    // C-F9: Enter of a hardware keyboard keeps the focus in the field; blurred, Android gave it to "Home" in the rail
                    if (!keepsFocusOnSubmit(Keyboard.isVisible())) field.current?.blur()
                    void submit()
                }}
                placeholder={hasKey ? t("Saved key", "Gespeicherter Schlüssel") : t("Paste your API key", "API-Schlüssel einfügen")}
                placeholderTextColor={colors.smTextSubtle}
                className={cn("min-h-[52px] rounded-surface bg-sm-surface-control px-4 font-sans text-base text-sm-text", check.state === "failed" && "border-2 border-sm-danger")} />
            <Text accessibilityLiveRegion="polite" className="text-[13px] leading-[19px] text-sm-text-muted">{note}</Text>
            <View className="flex-row">
                <Button disabled={!draft.trim() || saving} loading={saving} onPress={() => void submit()}>
                    {saving ? t("Saving…", "Wird gespeichert …") : t("Save key", "Schlüssel speichern")}
                </Button>
            </View>
        </View>
    )
}
