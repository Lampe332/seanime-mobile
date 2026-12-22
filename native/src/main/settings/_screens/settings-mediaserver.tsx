// geschrieben nach: settings-account.tsx (Anmeldeformular, PasswordField) und settings-more.tsx (Nakama, Host-Warnung)

import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { type MediaServerKind, type MediaServerStatus, failureStands, readingFinished, useCheckPlexSignIn, useChoosePlexServer, useMediaServerLogin, useMediaServerLogout, useMediaServerRefresh, useMediaServerStatus, useSaveMediaServerSettings, useStartPlexSignIn } from "@/api/hooks/mediaserver.hooks"
import { Notice, TextAction } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { useReleaseFocusOnLeave } from "@/components/ui/core/page-focus"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { plural, type Translate } from "@/lib/app-language"
import { haptic } from "@/lib/feedback"
import { openInAppBrowser } from "@/lib/helpers/browser"
import { useThemeColors } from "@/lib/theme/appearance"
import { accentInput } from "@/lib/theme/tokens"
import { ChoiceRows, ConfirmSheet, InfoRow, LinkRow, LocalSwitch, SettingsGroup } from "@/main/settings/_components/settings-kit"
import { useStaggeredCount } from "@/main/settings/_components/use-staggered-count"
import { checkServerAddress } from "@/main/settings/_lib/mediaserver-host"
import { MediaServerMatchSheet } from "@/main/entry/_containers/entry-actions/media-server-match-sheet"
import { type MatchSubject, subjectOfLeftOut, subjectOfUnmatched } from "@/main/entry/_lib/media-server-match"
import { useQueryClient } from "@tanstack/react-query"
import Eye from "lucide-react-native/icons/eye"
import EyeOff from "lucide-react-native/icons/eye-off"
import React from "react"
import { Keyboard, Pressable, TextInput, type TextInputInstance, View } from "react-native"

/*
 * Settings › Media server. Signed out: address, username and password, then Sign in. Signed in: the server, the user,
 * how many series it has and how many of them were matched, when it was last read, Read again, the series that were not
 * matched (tapping one opens "Change match" with its suggestion picked) and Sign out. The password only goes to the server: the field is emptied after signing in and it
 * is never kept. Jellyfin, Emby or Silo (through Silo's Jellyfin compatible API); the kind changes words and checks, Emby also how the core asks.
 * Plex has no password: "Sign in with Plex" confirms a PIN in the browser, then one server of the account is chosen.
 */

const FIELD = "min-h-[52px] rounded-surface bg-sm-surface-raised px-4 py-3 font-sans text-base text-sm-text"

/** The core's answer status of a failed call (server-settings.ts `failureOf`) */
const statusOf = (error: unknown) => (error as { response?: { status?: unknown } } | null)?.response?.status
/** The core's own sentence (English); only used to tell its 400 answers apart */
const coreMessageOf = (error: unknown) => (error as { response?: { data?: { error?: unknown } } } | null)?.response?.data?.error

/** The words for a failed sign-in or reading; never the server's own text, never the password */
function failureText(t: Translate, error: unknown, kind: MediaServerKind): string {
    const silo = kind === "silo"
    switch (statusOf(error)) {
        case 422:
            if (kind === "plex") return t("Plex did not accept the sign-in. Sign in with Plex again.", "Plex hat die Anmeldung nicht angenommen. Melde dich noch einmal mit Plex an.")
            if (coreMessageOf(error) === "This is a Jellyfin server. Choose Jellyfin as the server type.")
                return t("This is a Jellyfin server. Choose Jellyfin as the server type.", "Das ist ein Jellyfin-Server. Wähle Jellyfin als Serverart.")
            if (coreMessageOf(error) === "This looks like an Emby server. Choose Emby as the server type.")
                return t("This looks like an Emby server. Choose Emby as the server type.", "Das sieht nach einem Emby-Server aus. Wähle Emby als Serverart.")
            return silo
                ? t("Wrong username or password. For a Silo profile write name#profile.",
                    "Falscher Nutzername oder falsches Passwort. Für ein Silo-Profil schreib name#profil.")
                : t("Wrong username or password.", "Falscher Nutzername oder falsches Passwort.")
        case 429:
            return t("Too many sign-in attempts. Wait a minute and try again.", "Zu viele Anmeldeversuche. Warte eine Minute und versuch es noch einmal.")
        case 504:
            if (kind === "plex") return t("The Plex server cannot be reached right now. Check that it is running and in the same network.",
                "Der Plex-Server ist gerade nicht erreichbar. Prüfe, ob er läuft und im selben Netz ist.")
            return t("The server did not answer. Check the address and that the server is running.",
                "Der Server hat nicht geantwortet. Prüfe die Adresse und ob der Server läuft.")
        case 502:
            if (kind === "plex") return t("Plex answered with an error. Try again.", "Plex hat mit einem Fehler geantwortet. Versuch es noch einmal.")
            if (kind === "emby") return t("No Emby server answered at this address. Use the address with port, 8096 by default.",
                "Unter dieser Adresse hat kein Emby-Server geantwortet. Gib die Adresse mit Port an, Standard ist 8096.")
            return silo
                ? t("No Silo server answered at this address. Turn on the Jellyfin compatible API in Silo's admin settings and use its port, 8096 by default.",
                    "Unter dieser Adresse hat kein Silo-Server geantwortet. Schalte in den Admin-Einstellungen von Silo die Jellyfin-kompatible API ein und nimm ihren Port, Standard ist 8096.")
                : t("No Jellyfin server answered at this address.", "Unter dieser Adresse hat kein Jellyfin-Server geantwortet.")
        case 400:
            if (coreMessageOf(error) === "Enter the password") return t("Enter the password.", "Gib das Passwort ein.")
            return t("This address does not work. The server name is missing, for example http://192.168.1.20:8096.",
                "Diese Adresse geht nicht. Der Servername fehlt, zum Beispiel http://192.168.1.20:8096.")
        case 410:
            return t("The Plex sign-in timed out. Try again.", "Die Plex-Anmeldung ist abgelaufen. Versuch es noch einmal.")
        case 404:
            if (kind === "plex") return t("No Plex server found in this account.", "In diesem Konto wurde kein Plex-Server gefunden.")
            return t("The request to the server failed. Try again.", "Die Anfrage an den Server ist fehlgeschlagen. Versuch es noch einmal.")
        default:
            return t("The request to the server failed. Try again.", "Die Anfrage an den Server ist fehlgeschlagen. Versuch es noch einmal.")
    }
}

/** Why the last reading failed (source.ts `problem`); the series from before stay */
function problemText(t: Translate, problem: string): string {
    if (problem === "unreachable") return t("The server did not answer the last refresh. The series you already have stay.",
        "Der Server hat beim letzten Aktualisieren nicht geantwortet. Deine bisherigen Serien bleiben.")
    if (problem === "rejected") return t("The server no longer accepts this sign-in. Sign out and sign in again.",
        "Der Server nimmt diese Anmeldung nicht mehr an. Melde dich ab und wieder an.")
    return t("The server could not be refreshed. The series you already have stay.", "Der Server konnte nicht aktualisiert werden. Deine bisherigen Serien bleiben.")
}

function readAgo(t: Translate, readAt: number | null, now: number): string {
    if (readAt === null) return t("Not yet", "Noch nicht")
    const minutes = Math.max(0, Math.floor((now - readAt) / 60_000))
    if (minutes < 1) return t("Just now", "Gerade eben")
    if (minutes < 60) return plural(t, minutes, ["1 min ago", "{0} min ago"], ["vor 1 Min.", "vor {0} Min."])
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return plural(t, hours, ["1 h ago", "{0} h ago"], ["vor 1 Std.", "vor {0} Std."])
    const days = Math.floor(hours / 24)
    return plural(t, days, ["1 day ago", "{0} days ago"], ["vor 1 Tag", "vor {0} Tagen"])
}

/** The library and an open anime page read the server's series again (as Nakama does when the host changes) */
function useReloadLibrary() {
    const queryClient = useQueryClient()
    return () => {
        void queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key] })
        void queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.ANIME_ENTRIES.GetAnimeEntry.key] })
    }
}

export function SettingsMediaServerSection({ t }: { t: Translate }) {
    const { data: status, isLoading, isError, refetch } = useMediaServerStatus()

    return <>
        <SettingsGroup title={t("Media server", "Medienserver")}
            note={t("Watch the series on your own media server in this app. Jellyfin, Emby, Silo and Plex are supported. Silo and Plex are in beta.",
                "Schau die Serien deines eigenen Medienservers in dieser App. Jellyfin, Emby, Silo und Plex werden unterstützt. Silo und Plex sind in der Beta.")}>
            {isLoading ? <InfoRow label={t("Loading…", "Wird geladen …")} />
                : isError || !status ? <LinkRow label={t("Could not load the media server", "Medienserver konnte nicht geladen werden")} chevron={false}
                    note={t("Tap to try again.", "Tippe, um es noch einmal zu versuchen.")} onPress={() => void refetch()} />
                    : status.signedIn ? <ServerRows t={t} status={status} />
                        : <InfoRow label={t("Not signed in", "Nicht angemeldet")} />}
        </SettingsGroup>
        {status && !status.signedIn && <SignInForm t={t} initialKind={status.kind} />}
        {status?.signedIn && <SignedIn t={t} status={status} />}
    </>
}

/** The four kinds of server; the names stay as they are in every language */
const KIND_OPTIONS: { value: MediaServerKind, label: string }[] = [
    { value: "jellyfin", label: "Jellyfin" }, { value: "emby", label: "Emby" }, { value: "silo", label: "Silo (Beta)" }, { value: "plex", label: "Plex (Beta)" },
]
const kindLabel = (kind: MediaServerKind) => KIND_OPTIONS.find(option => option.value === kind)?.label ?? "Jellyfin"

function ServerRows({ t, status }: { t: Translate, status: MediaServerStatus }) {
    return <>
        <InfoRow label={t("Server type", "Serverart")} value={kindLabel(status.kind)} />
        <InfoRow label={t("Server", "Server")} value={status.serverName || status.url} />
        <InfoRow label={t("User", "Nutzer")} value={status.username} />
    </>
}

/** Radio rows under a small heading (the server type, the Plex server); locked while signing in */
function RadioRows<T extends string>({ label, options, value, onChange, disabled }: {
    label: string, options: { value: T, label: string }[], value: T | null, onChange: (value: T) => void, disabled: boolean
}) {
    const colors = useThemeColors()
    return <ChoiceRows label={label}>
        {/* the group's spoken name says it already */}
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden className="bg-sm-surface-raised px-4 pb-1 pt-3">
            <Text className="text-[13px] font-semibold text-sm-text-muted">{label}</Text>
        </View>
        {options.map(option => {
            const selected = option.value === value
            return <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={option.label}
                accessibilityState={{ checked: selected, disabled }} disabled={disabled}
                onPress={() => {
                    if (selected) return
                    haptic("tick")
                    onChange(option.value)
                }}
                className={cn("min-h-14 w-full flex-row items-center gap-3 bg-sm-surface-raised px-4 py-3 active:bg-sm-surface-control", disabled && "opacity-60")}>
                <View className="h-5 w-5 items-center justify-center rounded-full border-2" style={{ borderColor: selected ? colors.smAccent : colors.smTextSubtle }}>
                    {selected && <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colors.smAccent }} />}
                </View>
                <Text className={cn("flex-1 text-base", selected && "font-semibold")}>{option.label}</Text>
            </Pressable>
        })}
    </ChoiceRows>
}

/** Jellyfin, Emby, Silo or Plex at the top of the sign-in */
function ServerKindChoice({ t, kind, onChange, disabled }: { t: Translate, kind: MediaServerKind, onChange: (kind: MediaServerKind) => void, disabled: boolean }) {
    return <RadioRows label={t("Server type", "Serverart")} options={KIND_OPTIONS} value={kind} onChange={onChange} disabled={disabled} />
}

/** What was typed but not sent yet, kept while the app runs: leaving the page dropped it (stress test 4.5.0 N4). Never the password. */
const signInDraft: { kind?: MediaServerKind, address: string, username: string } = { address: "", username: "" }

function SignInForm({ t, initialKind }: { t: Translate, initialKind: MediaServerKind }) {
    const colors = useThemeColors()
    const reloadLibrary = useReloadLibrary()
    const { mutate: login, isPending, error, reset } = useMediaServerLogin()
    // the kind from before stays picked after signing out (server-settings.ts `signOutOfServer`)
    const [kind, setKind] = React.useState<MediaServerKind>(signInDraft.kind ?? initialKind)
    const silo = kind === "silo"
    const [address, setAddress] = React.useState(signInDraft.address)
    const [username, setUsername] = React.useState(signInDraft.username)
    const [password, setPassword] = React.useState("")
    React.useEffect(() => {
        signInDraft.kind = kind
        signInDraft.address = address
        signInDraft.username = username
    }, [kind, address, username])
    const [shown, setShown] = React.useState(false)
    const [addressLeft, setAddressLeft] = React.useState(false)
    // "Sign in" was tapped with a field missing: the empty ones are marked until they are filled
    const [tried, setTried] = React.useState(false)
    // Settings stays mounted under the next page: the field lets go of the keyboard then (page-focus.ts)
    const addressRef = React.useRef<TextInputInstance>(null)
    const usernameRef = React.useRef<TextInputInstance>(null)
    const passwordRef = React.useRef<TextInputInstance>(null)
    useReleaseFocusOnLeave(addressRef)
    const checked = checkServerAddress(address)
    const addressWrong = addressLeft && (tried || !!address.trim()) && !checked.ok
    const usernameMissing = tried && !username.trim()
    const passwordMissing = tried && silo && !password
    // Silo turns an empty password away, so the button waits for one
    const ready = checked.ok && !!username.trim() && (!silo || !!password) && !isPending
    const PasswordIcon = shown ? EyeOff : Eye

    function edit(set: (value: string) => void) {
        return (value: string) => {
            set(value)
            if (error) reset()
        }
    }

    // the fields keep what was typed; a shown error belonged to the other kind
    function choose(next: MediaServerKind) {
        // Plex has no field: the keyboard of the address field would stay open over its button (stress test 4.5.0 C-F6)
        if (next === "plex") Keyboard.dismiss()
        setKind(next)
        if (error) reset()
    }

    function submit() {
        setAddressLeft(true)
        setTried(true)
        if (!checked.ok) return addressRef.current?.focus()
        if (!username.trim()) return usernameRef.current?.focus()
        if (silo && !password) return passwordRef.current?.focus()
        if (!ready) return
        login({ kind, url: checked.url, username: username.trim(), password }, {
            onSuccess: () => {
                setPassword("")
                Object.assign(signInDraft, { kind: undefined, address: "", username: "" })
                reloadLibrary()
            },
        })
    }

    // the password form first: the settings search takes the group's note from the first "Sign in" it meets
    return kind !== "plex" ? <View className="gap-6">
        <SettingsGroup title={t("Sign in", "Anmelden")}
            note={silo
                ? t("The address of your Silo server and your Silo user. Silo's Jellyfin compatible API must be on. The password only goes to the server and is not saved.",
                    "Die Adresse deines Silo-Servers und dein Silo-Nutzer. Die Jellyfin-kompatible API von Silo muss an sein. Das Passwort geht nur an den Server und wird nicht gespeichert.")
                : kind === "emby"
                    ? t("The address of your Emby server and your Emby user. The password only goes to the server and is not saved.",
                        "Die Adresse deines Emby-Servers und dein Emby-Nutzer. Das Passwort geht nur an den Server und wird nicht gespeichert.")
                    : t("The address of your Jellyfin server and your Jellyfin user. The password only goes to the server and is not saved.",
                        "Die Adresse deines Jellyfin-Servers und dein Jellyfin-Nutzer. Das Passwort geht nur an den Server und wird nicht gespeichert.")}>
            <ServerKindChoice t={t} kind={kind} onChange={choose} disabled={isPending} />
            <View className="gap-2 bg-sm-surface px-0 py-1">
                <TextInput {...accentInput} ref={addressRef} value={address} onChangeText={edit(setAddress)} onBlur={() => setAddressLeft(true)} editable={!isPending}
                    placeholder={t("e.g. http://192.168.1.20:8096", "z. B. http://192.168.1.20:8096")} placeholderTextColor={colors.smTextSubtle}
                    accessibilityLabel={t("Server address", "Serveradresse")} autoCapitalize="none" autoCorrect={false} autoComplete="url" textContentType="URL"
                    keyboardType="url" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => usernameRef.current?.focus()} className={cn(FIELD, addressWrong && "border-2 border-sm-danger")} />
                {addressWrong && <Text accessibilityRole="alert" className="px-1 text-[13px] leading-[19.5px] text-sm-danger">
                    {t("This is not a server address. Write it like http://192.168.1.20:8096 or https://jellyfin.example.com.",
                        "Das ist keine Serveradresse. Schreib sie wie http://192.168.1.20:8096 oder https://jellyfin.example.com.")}
                </Text>}
                <TextInput {...accentInput} ref={usernameRef} value={username} onChangeText={edit(setUsername)} editable={!isPending}
                    placeholder={t("Username", "Nutzername")} placeholderTextColor={colors.smTextSubtle} accessibilityLabel={t("Username", "Nutzername")}
                    accessibilityHint={silo ? t("For a profile write name#profile.", "Für ein Profil schreibst du name#profil.") : undefined}
                    autoCapitalize="none" autoCorrect={false} autoComplete="username" textContentType="username" returnKeyType="next"
                    submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} className={cn(FIELD, usernameMissing && "border-2 border-sm-danger")} />
                {silo && <Text importantForAccessibility="no" className="px-1 text-[13px] leading-[19.5px] text-sm-text-subtle">
                    {t("For a profile write name#profile.", "Für ein Profil schreibst du name#profil.")}
                </Text>}
                <View className="justify-center">
                    <TextInput {...accentInput} ref={passwordRef} value={password} onChangeText={edit(setPassword)} editable={!isPending}
                        placeholder={t("Password", "Passwort")} placeholderTextColor={colors.smTextSubtle} accessibilityLabel={t("Password", "Passwort")}
                        autoCapitalize="none" autoCorrect={false} spellCheck={false} secureTextEntry={!shown} autoComplete="current-password" textContentType="password"
                        returnKeyType="go" onSubmitEditing={submit} className={cn(FIELD, "pr-14", (passwordMissing || statusOf(error) === 422) && "border-2 border-sm-danger")} />
                    <Pressable accessibilityRole="button" accessibilityLabel={shown ? t("Hide password", "Passwort ausblenden") : t("Show password", "Passwort anzeigen")}
                        onPress={() => setShown(value => !value)} className="absolute right-1 h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
                        <PasswordIcon size={20} color={colors.smTextMuted} />
                    </Pressable>
                </View>
                {!!error && <Text accessibilityRole="alert" className="px-1 text-[13px] leading-[19.5px] text-sm-danger">{failureText(t, error, kind)}</Text>}
            </View>
        </SettingsGroup>
        {/* below the fields, so it never pushes them down while the address is typed */}
        {checked.ok && checked.unencrypted && <Notice text={t("This address has no https://, so your password goes over the network unencrypted. Use https:// if your server supports it.",
            "Diese Adresse hat kein https://, deshalb geht dein Passwort unverschlüsselt durchs Netzwerk. Nutze https://, wenn dein Server es unterstützt.")} />}
        <Button intent="primary" disabled={isPending} loading={isPending} onPress={submit}>
            {isPending ? t("Signing in…", "Wird angemeldet …") : t("Sign in", "Anmelden")}
        </Button>
    </View> : <PlexSignIn t={t} kind={kind} onKindChange={choose} />
}

const PLEX_POLL_MS = 2000
const PLEX_POLL_LIMIT_MS = 10 * 60_000
/** Stands for the core's 410 when the 10 minutes of asking ran out here */
const PLEX_TIMED_OUT = { response: { status: 410 } }
/** An empty answer of the core; shows the general "try again" words */
const PLEX_NO_ANSWER = { response: {} }

/**
 * "Sign in with Plex": a PIN, its page in the browser, a check every 2 s (at most 10 minutes; Cancel or leaving the page
 * stops it, an expired PIN is the core's 410), then a server of the account (a single one is taken at once).
 */
function PlexSignIn({ t, kind, onKindChange }: { t: Translate, kind: MediaServerKind, onKindChange: (kind: MediaServerKind) => void }) {
    const { mutate: startPin, isPending: starting } = useStartPlexSignIn()
    const { mutateAsync: checkPin } = useCheckPlexSignIn()
    const { mutate: chooseServer, isPending: choosing } = useChoosePlexServer()
    const [pinId, setPinId] = React.useState<number | null>(null)
    // the page to confirm on, for opening it again when the browser was closed too early
    const [authUrl, setAuthUrl] = React.useState("")
    const [servers, setServers] = React.useState<{ id: string, name: string }[] | null>(null)
    const [picked, setPicked] = React.useState<string | null>(null)
    const [failure, setFailure] = React.useState<unknown>(null)
    const waiting = pinId !== null

    React.useEffect(() => {
        if (pinId === null) return
        const asked = pinId
        let stopped = false
        let timer: ReturnType<typeof setTimeout> | undefined
        const until = Date.now() + PLEX_POLL_LIMIT_MS
        // a declaration, not an arrow: the search index walks arrows as row factories and this one calls itself
        async function ask() {
            if (stopped) return
            if (Date.now() > until) {
                setPinId(null)
                setFailure(PLEX_TIMED_OUT)
                return
            }
            try {
                const answer = await checkPin({ pinId: asked })
                if (stopped) return
                if (!answer) {
                    setPinId(null)
                    setFailure(PLEX_NO_ANSWER)
                    return
                }
                if (answer.state === "servers") {
                    setPinId(null)
                    setServers(answer.servers)
                    const only = answer.servers.length === 1 ? answer.servers[0].id : null
                    if (only) {
                        setPicked(only)
                        chooseServer({ serverId: only }, {
                            onError: error => {
                                setPicked(null)
                                setFailure(error)
                            },
                        })
                    }
                    return
                }
            }
            catch (error) {
                if (stopped) return
                // 504 is a network that is gone for a moment: the PIN stays valid, so the next round asks again
                if (statusOf(error) !== 504) {
                    setPinId(null)
                    setFailure(error)
                    return
                }
            }
            timer = setTimeout(() => void ask(), PLEX_POLL_MS)
        }
        timer = setTimeout(() => void ask(), PLEX_POLL_MS)
        return () => {
            stopped = true
            clearTimeout(timer)
        }
    }, [pinId, checkPin, chooseServer])

    function begin() {
        setFailure(null)
        setServers(null)
        setPicked(null)
        startPin(undefined, {
            onSuccess: pin => {
                if (!pin) {
                    setFailure(PLEX_NO_ANSWER)
                    return
                }
                setPinId(pin.pinId)
                setAuthUrl(pin.authUrl)
                openInAppBrowser(pin.authUrl)
            },
            onError: error => setFailure(error),
        })
    }

    function cancel() {
        setPinId(null)
        setServers(null)
        setPicked(null)
    }

    function pick(serverId: string) {
        setPicked(serverId)
        setFailure(null)
        chooseServer({ serverId }, {
            onError: error => {
                setPicked(null)
                setFailure(error)
            },
        })
    }

    return <View className="gap-6">
        <SettingsGroup title={t("Sign in", "Anmelden")}
            note={t("You sign in with a PIN on the Plex website in your browser. This app never sees your Plex password.",
                "Du meldest dich im Browser auf der Plex-Website mit einer PIN an. Diese App sieht dein Plex-Passwort nie.")}>
            <ServerKindChoice t={t} kind={kind} onChange={onKindChange} disabled={starting || waiting || choosing} />
            {waiting && <InfoRow label={t("Confirm the sign-in in the browser. This page continues by itself.", "Bestätige die Anmeldung im Browser. Hier geht es dann von selbst weiter.")} />}
            {waiting && !!authUrl && <LinkRow label={t("Open the Plex page again", "Plex-Seite erneut öffnen")} onPress={() => openInAppBrowser(authUrl)} />}
            {!!servers?.length && <RadioRows label={t("Choose your server", "Wähle deinen Server")}
                options={servers.map(server => ({ value: server.id, label: server.name }))} value={picked} onChange={pick} disabled={choosing} />}
            {servers?.length === 0 && <InfoRow label={t("Your Plex account has no server.", "Dein Plex-Konto hat keinen Server.")}
                note={t("Set up a Plex Media Server first, then sign in again.", "Richte zuerst einen Plex Media Server ein und melde dich dann noch einmal an.")} />}
            {!!failure && <View className="bg-sm-surface px-0 py-1">
                <Text accessibilityRole="alert" className="px-1 text-[13px] leading-[19.5px] text-sm-danger">{failureText(t, failure, "plex")}</Text>
            </View>}
        </SettingsGroup>
        {waiting || !!servers?.length
            ? <Button intent="secondary" disabled={choosing} onPress={cancel}>{t("Cancel", "Abbrechen")}</Button>
            : <Button intent="primary" disabled={starting} loading={starting} onPress={begin}>{t("Sign in with Plex", "Mit Plex anmelden")}</Button>}
    </View>
}

function SignedIn({ t, status }: { t: Translate, status: MediaServerStatus }) {
    const reloadLibrary = useReloadLibrary()
    const refresh = useMediaServerRefresh()
    const logout = useMediaServerLogout()
    const [confirmOut, setConfirmOut] = React.useState(false)
    const [matching, setMatching] = React.useState<MatchSubject | null>(null)
    const [matchOpen, setMatchOpen] = React.useState(false)
    // The time "last read" is counted from; it moves on with each answer
    const [now, setNow] = React.useState(() => Date.now())
    // and once a minute while the page is open, so "5 min ago" does not stand still
    React.useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 60_000)
        return () => clearInterval(timer)
    }, [])
    const reading = refresh.isPending || status.reading
    // a reading in the background (after signing in, or due) ends: the library and an open anime page show its series
    const wasReading = React.useRef(status.reading)
    React.useEffect(() => {
        if (readingFinished(wasReading.current, status.reading)) reloadLibrary()
        wasReading.current = status.reading
    }, [status.reading, reloadLibrary])
    const failure = refresh.error && failureStands(status, refresh.submittedAt) ? failureText(t, refresh.error, status.kind) : status.problem ? problemText(t, status.problem) : ""
    const signInExpired = refresh.error && failureStands(status, refresh.submittedAt) ? statusOf(refresh.error) === 422 : status.problem === "rejected"

    function readAgain() {
        refresh.mutate(undefined, {
            onSuccess: () => reloadLibrary(),
            onSettled: () => setNow(Date.now()),
        })
    }

    function signOut() {
        setConfirmOut(false)
        // the form that follows starts with this server and user, so signing in again only takes the password
        if (status.kind !== "plex") Object.assign(signInDraft, { kind: status.kind, address: status.url, username: status.username })
        logout.mutate(undefined, { onSuccess: () => reloadLibrary() })
    }

    return <>
        <SettingsGroup title={t("Series", "Serien")}
            notice={failure && !reading ? <Notice text={failure}>
                {signInExpired && <TextAction label={t("Sign out", "Abmelden")} disabled={logout.isPending} onPress={() => setConfirmOut(true)} />}
            </Notice> : undefined}>
            {status.series === 0 && !reading
                ? <InfoRow label={t("No series yet", "Noch keine Serien")}
                    note={status.kind === "silo"
                        ? t("The server showed no series to this user. Add some in Silo, then refresh.",
                            "Der Server hat diesem Nutzer keine Serien gezeigt. Füge in Silo welche hinzu und aktualisiere dann.")
                        : status.kind === "emby"
                            ? t("The server showed no series to this user. Add some in Emby, then refresh.",
                                "Der Server hat diesem Nutzer keine Serien gezeigt. Füge in Emby welche hinzu und aktualisiere dann.")
                            : status.kind === "plex"
                                ? t("The server showed no series to this user. Add some in Plex, then refresh.",
                                    "Der Server hat diesem Nutzer keine Serien gezeigt. Füge in Plex welche hinzu und aktualisiere dann.")
                                : t("The server showed no series to this user. Add some in Jellyfin, then refresh.",
                                    "Der Server hat diesem Nutzer keine Serien gezeigt. Füge in Jellyfin welche hinzu und aktualisiere dann.")} />
                : <>
                    <InfoRow label={t("Series on the server", "Serien auf dem Server")} value={String(status.series)} />
                    <InfoRow label={t("Matched", "Zugeordnet")} value={String(status.matched)} />
                    <InfoRow label={t("Not matched", "Nicht zugeordnet")} value={String(status.unmatched.length)} />
                    {/* always there, like "Not matched": the settings search offers it (settings-search-index.ts) */}
                    <InfoRow label={t("Left out", "Ausgelassen")} value={String(status.leftOutSeries)} />
                </>}
            <InfoRow label={t("Last refreshed", "Zuletzt aktualisiert")} value={readAgo(t, status.lastReadAt, now)} />
            <LinkRow label={reading ? t("Refreshing…", "Wird aktualisiert …") : t("Refresh", "Aktualisieren")} chevron={false} disabled={reading || logout.isPending}
                note={t("Loads the series from the server and updates your library.", "Lädt die Serien vom Server und aktualisiert deine Bibliothek.")}
                onPress={readAgain} />
        </SettingsGroup>

        {status.unmatched.length > 0 && <SettingsGroup title={t("Not matched", "Nicht zugeordnet")}
            note={t("No AniList entry was found for these series, so they do not show up in your library.",
                "Für diese Serien wurde kein AniList-Eintrag gefunden, deshalb fehlen sie in deiner Bibliothek.")}>
            <SeriesRows t={t} items={status.unmatched} render={show => <LinkRow key={show.seriesId} label={show.year ? `${show.name} (${show.year})` : show.name}
                note={show.suggestion ? t(`Suggestion: ${show.suggestion.title}`, `Vorschlag: ${show.suggestion.title}`) : t("No suggestion", "Kein Vorschlag")}
                onPress={() => { setMatching(subjectOfUnmatched(show)); setMatchOpen(true) }} />} />
        </SettingsGroup>}
        {/* shown even when empty: the settings search leads here, and the note says what the group is for */}
        <SettingsGroup title={t("Left out", "Ausgelassen")}
            note={t("Series you marked as \"Belongs to nothing\". They stay out of your library.",
                "Serien, die du mit „Gehört zu nichts“ markiert hast. Sie erscheinen nicht in deiner Bibliothek.")}>
            {status.leftOut.length === 0
                ? <InfoRow label={t("No series left out", "Keine Serie ausgelassen")} />
                : <SeriesRows t={t} items={status.leftOut} render={item => <LinkRow key={item.itemId} label={item.year ? `${item.name} (${item.year})` : item.name}
                    note={item.seasonName !== null ? leftSeasonName(t, item) : t("Whole series", "Ganze Serie")}
                    onPress={() => { setMatching(subjectOfLeftOut(item)); setMatchOpen(true) }} />} />}
        </SettingsGroup>
        {/* kept in state: the series leaves its group once saved, the sheet stays until it closes */}
        {!!matching && <MediaServerMatchSheet subject={matching} open={matchOpen} onOpenChange={setMatchOpen} />}

        <ProgressSwitch status={status} t={t} />

        <SettingsGroup>
            <LinkRow label={logout.isPending ? t("Signing out…", "Wird abgemeldet …") : t("Sign out", "Abmelden")} tone="danger" chevron={false}
                disabled={logout.isPending || refresh.isPending}
                note={t("The server's series leave your library. Your matches stay.", "Die Serien des Servers verschwinden aus deiner Bibliothek. Deine Zuordnungen bleiben.")}
                onPress={() => setConfirmOut(true)} />
        </SettingsGroup>
        <ConfirmSheet open={confirmOut} onOpenChange={setConfirmOut} danger
            title={t("Sign out of the media server?", "Vom Medienserver abmelden?")}
            text={t("The server's series leave your library until you sign in again.", "Die Serien des Servers verschwinden aus deiner Bibliothek, bis du dich wieder anmeldest.")}
            action={t("Sign out", "Abmelden")} onConfirm={signOut} />
    </>
}

const PREVIEW_SERIES = 8

/**
 * The first series of a long list and a row that shows the rest, which then mount a few per frame: a server of ~134
 * series mounted every row with the page, one 110 ms frame on the S22.
 */
function SeriesRows<T>({ t, items, render }: { t: Translate, items: readonly T[], render: (item: T) => React.ReactNode }) {
    const [all, setAll] = React.useState(false)
    const shown = useStaggeredCount(all ? items.length : Math.min(items.length, PREVIEW_SERIES), PREVIEW_SERIES, 16)
    return <>
        {items.slice(0, shown).map(render)}
        {!all && items.length > PREVIEW_SERIES &&
            <LinkRow label={t(`Show all ${items.length}`, `Alle ${items.length} anzeigen`)} tone="accent" chevron={false} onPress={() => setAll(true)} />}
    </>
}

/** The left-out season of a "Left out" row, by its name on the server or else its number */
function leftSeasonName(t: Translate, item: MediaServerStatus["leftOut"][number]): string {
    if (item.seasonName) return item.seasonName
    const index = item.seasons.find(season => season.id === item.itemId)?.index ?? "?"
    return t(`Season ${index}`, `Staffel ${index}`)
}

/** Whether a playing server episode tells its server start, position and end (core/jellyfin/playback.ts asks it every time) */
function ProgressSwitch({ status, t }: { status: MediaServerStatus, t: Translate }) {
    const save = useSaveMediaServerSettings()
    return <SettingsGroup title={t("Progress", "Fortschritt")}>
        <LocalSwitch label={t("Report progress to the server", "Fortschritt an den Server melden")}
            note={t("Tells the server how far you have watched its episodes, so it can show them under Continue Watching and mark them as played. AniList is updated as before.",
                "Meldet dem Server, wie weit du seine Folgen geschaut hast. So zeigt er sie unter „Weiterschauen“ und markiert sie als gesehen. AniList wird wie bisher aktualisiert.")}
            checked={status.sendProgress} disabled={save.isPending} onCheckedChange={value => save.mutate({ sendProgress: value })} />
    </SettingsGroup>
}
