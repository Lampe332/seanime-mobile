import { useMangaSources } from "@/api/hooks/extensions.hooks"
import { useReconnectToHost } from "@/api/hooks/nakama.hooks"
import { TMDB_TOKEN_INVALID, useSaveTmdbToken, useTmdbStatus } from "@/api/hooks/tmdb.hooks"
import { Notice } from "@/components/shared/phone-kit"
import { toast } from "@/components/ui/toast/toast-store"
import { type Translate, useAppLanguage } from "@/lib/language/app-language"
import { openTab } from "@/lib/helpers/browser"
import { useNakamaStatus } from "@/features/nakama/nakama-manager"
import { useStoredMangaProviders } from "@/features/manga/logic/use-manga-selected-provider"
import { mangaSourceOptions } from "@/features/manga/logic/manga-source-name"
import { ConfirmSheet } from "@/features/settings/settings-confirm"
import { LinkRow, SettingsGroup, SettingSwitch } from "@/features/settings/settings-kit"
import { SelectRow } from "@/features/settings/settings-choice-rows"
import { TextSettingRow } from "@/features/settings/settings-text-row"
import { useSaveSetting, useSettingValue } from "@/features/settings/settings-values"
import { isUnencryptedHost } from "@/features/settings/logic/nakama-host"
import { atom, useAtom } from "jotai"
import React from "react"

/* Online streaming, Manga and Nakama */

export function SettingsOnlinestreamSection({ t }: { t: Translate }) {
    return <SettingsGroup title={t("Online streaming", "Online-Streaming")}
        note={t("Sources come from streaming extensions, which you install under Extensions.",
            "Die Quellen kommen aus Streaming-Erweiterungen, die du unter Erweiterungen installierst.")}>
        <SettingSwitch path="library.enableOnlinestream" label={t("Online streaming", "Online-Streaming")} defaultChecked
            note={t("Watch episodes from online sources (streaming extensions).", "Folgen aus Online-Quellen schauen (Streaming-Erweiterungen).")} />
        <SettingSwitch path="library.includeOnlineStreamingInLibrary" label={t("Online streaming titles in your anime lists", "Online-Streaming-Titel in deinen Anime-Listen")} defaultChecked
            note={t("Shows the titles you are watching online in your anime lists, even without files on this device.",
                "Zeigt Titel, die du online schaust, in deinen Anime-Listen, auch ohne Dateien auf diesem Gerät.")} />
    </SettingsGroup>
}

/** Sources before "Use … for every manga", for Undo while the app runs. */
const storedProvidersHistoryAtom = atom<Record<string, string> | null>(null)

export function SettingsMangaSection({ t }: { t: Translate }) {
    const save = useSaveSetting()
    const defaultProvider = useSettingValue("manga.defaultMangaProvider", "")
    const { data: extensions } = useMangaSources()
    const { storedProviders, overwriteStoredProviders, overwriteStoredProvidersWith } = useStoredMangaProviders(extensions)
    const [history, setHistory] = useAtom(storedProvidersHistoryAtom)
    const [confirm, setConfirm] = React.useState(false)
    const defaultExtension = extensions?.find(extension => extension.id === defaultProvider)
    const sources = mangaSourceOptions(extensions, t, useAppLanguage())
    const defaultName = sources.find(source => source.value === defaultProvider)?.label
    const options = [
        { value: "-", label: t("Automatic", "Automatisch") },
        ...sources,
        // the chosen source is gone or switched off: the row says so instead of showing its id
        ...(extensions && defaultProvider && !defaultExtension ? [{ value: defaultProvider, label: t("Unavailable extension", "Nicht verfügbare Erweiterung") }] : []),
    ]

    return <>
        <SettingsGroup title={t("Manga", "Manga")}>
            <SettingSwitch path="library.enableManga" label={t("Manga", "Manga")} defaultChecked
                note={t("Read manga, download chapters and track your progress.", "Manga lesen, Kapitel herunterladen und Fortschritt speichern.")} />
            <SettingSwitch path="manga.mangaAutoUpdateProgress" label={t("Update progress automatically", "Fortschritt automatisch speichern")} defaultChecked={false}
                note={t("Saves your progress when you reach the end of a chapter.", "Speichert den Fortschritt am Ende eines Kapitels.")} />
        </SettingsGroup>

        <SettingsGroup title={t("Source", "Quelle")}
            note={t("Sources come from manga extensions. Each manga keeps the source you chose for it.",
                "Die Quellen kommen aus Manga-Erweiterungen. Jeder Manga behält die Quelle, die du für ihn gewählt hast.")}>
            <SelectRow label={t("Default source", "Standardquelle")} value={defaultProvider || "-"} options={options} defaultValue="-"
                note={t("Used for every manga you open for the first time.", "Gilt für jeden Manga, den du zum ersten Mal öffnest.")}
                onChange={value => void save("manga.defaultMangaProvider", value === "-" ? "" : value)} />
            {!!defaultExtension && <LinkRow label={t(`Use ${defaultName} for every manga`, `${defaultName} für jeden Manga nutzen`)}
                note={t("Replaces the source you chose for each manga you opened.", "Ersetzt die Quelle, die du für jeden geöffneten Manga gewählt hast.")}
                onPress={() => setConfirm(true)} />}
            {!!history && <LinkRow label={t("Undo: restore the previous sources", "Rückgängig: vorherige Quellen wiederherstellen")}
                note={t("Possible until the app closes.", "Geht nur, bis du die App schließt.")}
                onPress={() => {
                    overwriteStoredProviders(history)
                    setHistory(null)
                    toast.success(t("The previous sources are back.", "Die vorherigen Quellen sind wiederhergestellt."))
                }} />}
        </SettingsGroup>
        <ConfirmSheet open={confirm} onOpenChange={setConfirm} title={t("Replace all sources?", "Alle Quellen ersetzen?")}
            text={t(`Every manga you opened will use ${defaultName}. You can undo this until the app closes.`,
                `Jeder geöffnete Manga nutzt dann ${defaultName}. Du kannst das rückgängig machen, bis du die App schließt.`)}
            action={t("Replace", "Ersetzen")}
            onConfirm={() => {
                if (!defaultExtension) return
                // a copy: the stored record is replaced, not changed in place (Hermes has structuredClone only on newer versions)
                const previous = { ...storedProviders }
                overwriteStoredProvidersWith(defaultExtension.id)
                setHistory(previous)
                toast.success(t("All sources replaced.", "Alle Quellen ersetzt."))
            }} />
    </>
}

/**
 * Nakama as a peer only: the app's server listens on 127.0.0.1, so no one could reach it as a host. The connection
 * row (connected to …, tap to connect again) reads the Nakama status of the Nakama manager.
 */
export function SettingsNakamaSection({ t }: { t: Translate }) {
    const save = useSaveSetting()
    const username = useSettingValue("nakama.username", "")
    const url = useSettingValue("nakama.remoteServerURL", "")
    const passcode = useSettingValue("nakama.remoteServerPassword", "")
    const isHost = useSettingValue("nakama.isHost", false)
    const enabled = useSettingValue("nakama.enabled", false)
    const notSet = t("Not set", "Nicht gesetzt")

    return <>
        <SettingsGroup title={t("Nakama", "Nakama")}
            note={t("Stream the anime library of Seanime on your PC or home server, or watch together.",
                "Die Anime-Bibliothek von Seanime auf deinem PC oder Home-Server streamen oder gemeinsam schauen.")}>
            <SettingSwitch path="nakama.enabled" label={t("Nakama", "Nakama")} defaultChecked={false}
                note={t("Connects this device to a Nakama host: Seanime on your PC or home server, whose library you can stream.", "Verbindet dieses Gerät mit einem Nakama-Host: Seanime auf deinem PC oder Home-Server, dessen Bibliothek du streamen kannst.")} />
            <TextSettingRow label={t("Name", "Name")} value={username} empty={t("Random", "Zufällig")} placeholder={t("Your name", "Dein Name")}
                note={t("How others see you. Leave empty for a random ID.", "So sehen dich andere. Leer lassen für eine zufällige ID.")}
                onApply={value => void save("nakama.username", value.trim())} />
        </SettingsGroup>

        <SettingsGroup title={t("Host", "Host")}
            note={t("The Seanime you join. Its owner gives you the address and the passcode.",
                "Das Seanime, dem du beitrittst. Adresse und Passwort bekommst du vom Besitzer.")}
            notice={isHost ? <Notice text={t("Host mode is on, so this device cannot join a host. Phones and tablets cannot host.",
                "Der Host-Modus ist an, deshalb kann dieses Gerät keinem Host beitreten. Handys und Tablets können nicht hosten.")} />
                : isUnencryptedHost(url) ? <Notice text={t("This address has no https://, so the passcode and the streams go over the network unencrypted. Use https:// if your host supports it.",
                    "Diese Adresse hat kein https://, deshalb gehen Passwort und Streams unverschlüsselt durchs Netzwerk. Nutze https://, wenn dein Host es unterstützt.")} /> : undefined}>
            {isHost && <SettingSwitch path="nakama.isHost" label={t("Host mode", "Host-Modus")} defaultChecked={false}
                note={t("Turn it off to join a host from this device.", "Schalte ihn aus, um von diesem Gerät einem Host beizutreten.")} />}
            <TextSettingRow label={t("Host address", "Host-Adresse")} value={url} empty={notSet} keyboardType="url" placeholder="https://… / room://…"
                note={t("The address of the Nakama host or a room link.", "Die Adresse des Nakama-Hosts oder ein Raum-Link.")}
                onApply={value => void save("nakama.remoteServerURL", value.trim())} />
            <TextSettingRow label={t("Host passcode", "Host-Passwort")} value={passcode} empty={notSet} secure display={() => "••••••"}
                note={t("The passcode the host set for guests.", "Das Passwort, das der Host für Gäste festgelegt hat.")}
                onApply={value => void save("nakama.remoteServerPassword", value)} />
            <SettingSwitch path="nakama.includeNakamaAnimeLibrary" disabled={isHost} label={t("Use the host's anime library", "Anime-Bibliothek des Hosts nutzen")} defaultChecked={false}
                note={t("If the host shares it, its anime show up in your library. Episodes on this device stay.",
                    "Wenn der Host sie teilt, erscheinen seine Anime in deiner Bibliothek. Folgen auf diesem Gerät bleiben.")} />
            {enabled && !!url && !isHost && <NakamaConnectionRow t={t} />}
        </SettingsGroup>
    </>
}

/** Whether the phone reached the host; a tap connects again, for example after the host was switched off. */
function NakamaConnectionRow({ t }: { t: Translate }) {
    const status = useNakamaStatus()
    const { mutate: reconnect, isPending } = useReconnectToHost()
    const connected = !!status?.isConnectedToHost
    const host = status?.hostConnectionStatus?.username
    // The state is the row's title: a value beside a two-line note would be cut off
    const label = isPending ? t("Connecting…", "Wird verbunden …")
        : connected ? host ? t(`Connected to ${host}`, `Verbunden mit ${host}`) : t("Connected", "Verbunden")
            : t("Not connected", "Nicht verbunden")
    return <LinkRow label={label} disabled={isPending} onPress={() => reconnect({})}
        note={connected ? t("Tap to connect again.", "Tippe, um neu zu verbinden.")
            : t("Check the address, the passcode and that the host is running. Tap to try again.",
                "Prüfe Adresse, Passwort und ob der Host läuft. Tippe, um es noch einmal zu versuchen.")} />
}

/** TMDB: the user's own read access token; without one TMDB stays off */
export function TmdbGroup({ t }: { t: Translate }) {
    const { data: status } = useTmdbStatus()
    const enabled = status?.enabled === true
    const save = useSaveTmdbToken(message => toast.error(message === TMDB_TOKEN_INVALID
        ? t("The TMDB token is not valid", "Der TMDB-Token ist ungültig")
        : t("TMDB could not be reached. Try again later.", "TMDB ist nicht erreichbar. Versuch es später noch einmal.")))
    const keep = (token: string | null) => save.mutate({ token }, { onSuccess: () => toast.success(t("Saved", "Gespeichert")) })
    // the row says what the token is for and where to get one
    const where = t("Get one for free at themoviedb.org: Settings, API, API Read Access Token.",
        "Du bekommst ihn kostenlos auf themoviedb.org: Einstellungen, API, API-Lesezugriffstoken.")
    return <SettingsGroup title="TMDB"
        note={t("Optional. Your own TMDB token adds more pictures and episode titles in the app language.",
            "Optional. Mit deinem eigenen TMDB-Token zeigt die App mehr Bilder und Folgentitel in der App-Sprache.") + " " + where}>
        {/* value stays "": the kept token never comes back into the app */}
        <TextSettingRow label={t("TMDB token", "TMDB-Token")} value="" secure
            empty={enabled ? "••••••" : t("Not set", "Nicht gesetzt")}
            sheetTitle={t("TMDB token", "TMDB-Token")} placeholder={t("Paste your token", "Token einfügen")}
            note={t("Optional. With your own TMDB read access token the app shows more pictures and episode titles in the app language.",
                "Optional. Mit deinem eigenen TMDB-Lesetoken zeigt die App mehr Bilder und Folgentitel in der App-Sprache.") + " " + where}
            onApply={value => {
                const token = value.trim()
                if (token) keep(token)
            }} />
        <LinkRow label={t("Get a token", "Token holen")} note="themoviedb.org" onPress={() => void openTab("https://www.themoviedb.org/settings/api")} />
        {enabled && <LinkRow label={t("Remove token", "Token entfernen")} tone="danger" chevron={false}
            disabled={save.isPending} onPress={() => keep(null)} />}
    </SettingsGroup>
}
