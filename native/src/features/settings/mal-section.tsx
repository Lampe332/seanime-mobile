// geschrieben nach: Bauplan MAL Teil A, S5; Muster settings-trackers.tsx (ConnectedRows, Hinweis "abgemeldet")
import { type ListService, MAL_ENDPOINTS, type MalStatus, useChooseListService, useLogoutMal, useMalStatus, useMalUnmatched, useStartMalLogin } from "@/api/hooks/mal.hooks"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import type { Translate } from "@/lib/language/app-language"
import { haptic } from "@/lib/device/feedback"
import { openInAppBrowser } from "@/lib/helpers/browser"
import { ConfirmSheet } from "@/features/settings/settings-confirm"
import { InfoRow, LinkRow, SettingsGroup } from "@/features/settings/settings-kit"
import { SelectRow } from "@/features/settings/settings-choice-rows"
import { discardText, LIST_SERVICE_NAMES, listServiceLocked, malFallback, malPageOf, malRedirectUri, malRowState, malStartFailureText, switchText, switchTitle, unmatchedLabel, waitingOf } from "@/features/settings/logic/settings-mal"
import { useQueryClient } from "@tanstack/react-query"
import * as WebBrowser from "expo-web-browser"
import React from "react"
import { ScrollView, View } from "react-native"

/*
 * Settings › Tracking services, above the trackers: which service the lists come from and the MyAnimeList account.
 * Connect opens MyAnimeList in the browser; the way back (`<scheme>://auth/mal`) finishes in app-links-handler.ts. Closing
 * the browser without an answer leaves everything as it was. A build without MAL's client ID shows neither group (the choice only while MAL is still chosen).
 */

export function MalSection({ t }: { t: Translate }) {
    const { data } = useMalStatus()
    const status = data ?? malFallback()
    const state = malRowState(status)
    const [switchTo, setSwitchTo] = React.useState<ListService | null>(null)
    const [discard, setDiscard] = React.useState<{ to: ListService, waiting: number } | null>(null)
    const choose = useChooseListService()

    const run = (to: ListService, discardWaiting: boolean) => choose.mutate({ service: to, discardWaiting }, {
        onSuccess: () => toast.success(t("Your lists now come from {0}", "Deine Listen kommen jetzt von {0}").replace("{0}", LIST_SERVICE_NAMES[to])),
        onError: error => {
            const waiting = waitingOf(error)
            if (waiting !== null && !discardWaiting) return setDiscard({ to, waiting })
            toast.error(t("The list service could not be changed. Try again.", "Der Listendienst konnte nicht gewechselt werden. Versuch es noch einmal."))
        },
    })

    // without MAL in the build the choice only shows while MAL is still chosen, so the way back to AniList stays
    const choiceShown = status.available || status.listService === "mal"

    return <>
        {choiceShown && <SettingsGroup title={t("List service", "Listendienst")}
            note={listServiceLocked(status)
                ? t("Connect MyAnimeList below to use its lists.", "Verbinde unten MyAnimeList, um dessen Listen zu nutzen.")
                : t("Where your lists come from and where your changes go. The other list stays as it is.", "Woher deine Listen kommen und wohin deine Änderungen gehen. Die andere Liste bleibt, wie sie ist.")}>
            <SelectRow label={t("Lists from", "Listen von")} value={status.listService}
                disabled={listServiceLocked(status) || choose.isPending}
                options={[{ value: "anilist", label: "AniList" }, { value: "mal", label: "MyAnimeList" }]}
                onChange={value => {
                    const to = value as ListService
                    if (to !== status.listService) setSwitchTo(to)
                }} />
        </SettingsGroup>}
        {/* the account only with MAL in the build; without it the choice above is the way back to AniList */}
        {status.available && <SettingsGroup title="MyAnimeList">
            {state === "connected"
                ? <ConnectedMalRows t={t} status={status} />
                : <ConnectMalRow t={t} signedOut={state === "signedOut"} />}
        </SettingsGroup>}

        <ConfirmSheet open={switchTo !== null} onOpenChange={open => !open && setSwitchTo(null)}
            title={switchTo ? switchTitle(t, switchTo) : ""} text={switchTo ? switchText(t, switchTo) : ""}
            action={t("Switch", "Wechseln")}
            onConfirm={() => {
                const to = switchTo
                setSwitchTo(null)
                if (to) run(to, false)
            }} />
        <ConfirmSheet open={discard !== null} onOpenChange={open => !open && setDiscard(null)} danger
            title={t("Discard changes?", "Änderungen verwerfen?")} text={discard ? discardText(t, discard.waiting) : ""}
            action={t("Switch and discard", "Wechseln und verwerfen")}
            onConfirm={() => {
                const next = discard
                setDiscard(null)
                if (next) run(next.to, true)
            }} />
    </>
}

/** Not connected or signed out by MyAnimeList: Connect opens the sign-in in the browser */
function ConnectMalRow({ t, signedOut }: { t: Translate, signedOut: boolean }) {
    const queryClient = useQueryClient()
    const start = useStartMalLogin()
    const [opening, setOpening] = React.useState(false)

    const connect = () => {
        haptic("tick")
        const redirectUri = malRedirectUri()
        setOpening(true)
        start.mutate({ redirectUri }, {
            onSuccess: async answer => {
                if (!answer?.url) {
                    setOpening(false)
                    return void toast.error(malStartFailureText(t, null))
                }
                try {
                    // the answer comes back through the link handler; a closed browser leaves the row as it was
                    await WebBrowser.openAuthSessionAsync(answer.url, redirectUri, { toolbarColor: "#0f0f14", secondaryToolbarColor: "#0f0f14", showTitle: true })
                } catch {
                    toast.error(t("The browser could not be opened.", "Der Browser konnte nicht geöffnet werden."))
                } finally {
                    setOpening(false)
                    void queryClient.invalidateQueries({ queryKey: [MAL_ENDPOINTS.GetMalStatus.key] })
                }
            },
            onError: error => {
                setOpening(false)
                toast.error(malStartFailureText(t, error))
            },
        })
    }

    return <>
        {signedOut && <InfoRow label={t("Signed out", "Abgemeldet")}
            note={t("MyAnimeList signed you out. Sign in again to keep your lists.", "MyAnimeList hat dich abgemeldet. Melde dich neu an, um deine Listen zu behalten.")} />}
        <LinkRow label={signedOut ? t("Sign in again", "Neu anmelden") : t("Connect", "Verbinden")} tone="accent"
            disabled={opening || start.isPending}
            note={signedOut ? undefined : t("Opens MyAnimeList in the browser. Afterwards you can use your lists from there.", "Öffnet MyAnimeList im Browser. Danach kannst du deine Listen von dort nutzen.")}
            onPress={connect} />
    </>
}

function ConnectedMalRows({ t, status }: { t: Translate, status: MalStatus }) {
    const logout = useLogoutMal()
    const [confirm, setConfirm] = React.useState(false)
    const [unmatchedOpen, setUnmatchedOpen] = React.useState(false)

    return <>
        <InfoRow label={t("Connected as {0}", "Verbunden als {0}").replace("{0}", status.username ?? "MyAnimeList")} />
        {status.unmatched > 0 && <LinkRow label={unmatchedLabel(t, status.unmatched)}
            note={t("They are left out of your lists here.", "Sie fehlen hier in deinen Listen.")} onPress={() => setUnmatchedOpen(true)} />}
        <LinkRow label={t("Disconnect", "Trennen")} tone="danger" chevron={false} disabled={logout.isPending} onPress={() => setConfirm(true)} />
        <ConfirmSheet open={confirm} onOpenChange={setConfirm} danger
            title={t("Disconnect {0}?", "{0} trennen?").replace("{0}", "MyAnimeList")}
            text={status.listService === "mal"
                ? t("Your lists come from AniList again. Changes not sent yet are dropped. Your MyAnimeList list stays as it is.", "Deine Listen kommen wieder von AniList. Noch nicht gesendete Änderungen fallen weg. Deine MyAnimeList-Liste bleibt, wie sie ist.")
                : t("Your MyAnimeList list stays as it is.", "Deine MyAnimeList-Liste bleibt, wie sie ist.")}
            action={t("Disconnect", "Trennen")}
            onConfirm={() => {
                setConfirm(false)
                logout.mutate(undefined)
            }} />
        <UnmatchedSheet t={t} open={unmatchedOpen} onOpenChange={setUnmatchedOpen} />
    </>
}

/** The titles of the MyAnimeList list without an AniList counterpart, each with its page on MyAnimeList */
function UnmatchedSheet({ t, open, onOpenChange }: { t: Translate, open: boolean, onOpenChange: (open: boolean) => void }) {
    const { data, isLoading, isError } = useMalUnmatched(open)
    return <Sheet open={open} onOpenChange={onOpenChange} title={t("Not on AniList", "Nicht auf AniList")}
        description={t("These titles of your MyAnimeList list have no match on AniList, so the app leaves them out.", "Diese Titel deiner MyAnimeList-Liste haben keine Entsprechung auf AniList, darum lässt die App sie weg.")}>
        <ScrollView style={{ maxHeight: 420 }}>
            {isLoading ? <InfoRow label={t("Loading…", "Wird geladen …")} />
                : isError || !data ? <InfoRow label={t("Could not load the titles", "Die Titel konnten nicht geladen werden")} />
                    : data.length === 0 ? <InfoRow label={t("Every title is on AniList", "Jeder Titel ist auf AniList")} />
                        : <View>
                            {data.map(title => <LinkRow key={`${title.kind}-${title.malId}`} label={title.title ?? String(title.malId)}
                                value={title.kind === "MANGA" ? t("Manga", "Manga") : t("Anime", "Anime")}
                                onPress={() => void openInAppBrowser(malPageOf(title))} />)}
                        </View>}
        </ScrollView>
        <Text className="px-1 pt-2 text-[13px] text-sm-text-subtle">{t("Opens the title on MyAnimeList.", "Öffnet den Titel auf MyAnimeList.")}</Text>
    </Sheet>
}
