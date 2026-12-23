import { useHostPickerSources, useHostSourcesReady } from "@/aniyomi"
import { useListMangaProviderExtensions, useListOnlinestreamProviderExtensions } from "@/api/hooks/extensions.hooks"
import { useStremioAddons } from "@/api/hooks/stremio.hooks"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { tr, useTr } from "@/lib/app-language"
import { fillParts } from "@/lib/i18n/format"
import { usePathname } from "@/lib/navigation"
import { atomWithStorage } from "@/lib/storage"
import { useIsTabletScreen } from "@/lib/use-tablet-ui"
import { anilistPromptPendingAtom, isLoginModalOpenAtom } from "@/main/_atoms/server-status.atoms"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { __extensions_currentPageAtom } from "@/main/extensions/_lib/marketplace.atoms"
import { __anime_hiddenEntryViewsAtom, getAnimeEntryTabs, NOT_READY_VIEWS } from "@/main/entry/_lib/anime-entry-view"
import { accountAtom } from "@/lib/account/account-app"
import { type Href, router } from "expo-router"
import { atom, getDefaultStore, useAtom, useAtomValue, useSetAtom } from "jotai"
import Puzzle from "lucide-react-native/icons/puzzle"
import React from "react"
import { Platform, Pressable, View } from "react-native"
import { tour, type TourStep, useTourState } from "./tour"
import {
    accountTourAction, anilistPromptAction, linkSheetStep, marketplaceStepDone, type PickSheetExit, pickSheetExit, setupCardShown, tutorialAutoStarts, tutorialEnd,
    type TutorialRun, tutorialStepIds,
} from "./tour-logic"
import { TOUR_TARGETS, tourTargetData, waitForTourTarget, waitForTourTargetGone } from "./tour-targets"

/*
 * The first-run walkthrough of the Android app (web mobile-tutorial.tsx): how to get a marketplace link, add it and
 * pick sources from it, since the app ships without any. Texts follow the app language; button names are written
 * as the screen shows them. It opens the marketplace itself; its targets are registered there and by its sheets.
 */
export const mobileTutorialSeenAtom = atomWithStorage<boolean>("sea-mobile-tutorial-seen", false)
/** The account card was shown, in the setup tour or on its own after the update to 4.2.0 (accountTourAction) */
export const accountTourSeenAtom = atomWithStorage<boolean>("sea-account-tour-seen", false)

const TUTORIAL_ID = "mobile-tutorial"
/** The tour was put off ("Later", Back). Stored: it does not start by itself again, Home offers it (setupCardShown) */
const tutorialPutOffAtom = atomWithStorage<boolean>("sea-mobile-tutorial-put-off", false)
/** A source of the marketplace is installed while the "Pick your sources" sheet is open: the tour's card names Done */
const pickSourceInstalledAtom = atom(false)
/** The open "Pick your sources" sheet offers manga sources and shows another kind: the installed line points at "Read manga" */
const pickSourceMangaAtom = atom(false)

function P({ children, small }: { children: React.ReactNode, small?: boolean }) {
    return <Text className={cn(small ? "text-xs leading-[18px]" : "text-sm leading-[22px]", "text-sm-text-muted")}>{children}</Text>
}

/** A bold button name; `small` keeps the size of a small line (the Text default would make it larger) */
function B({ children, small }: { children: React.ReactNode, small?: boolean }) {
    return <Text className={cn("font-bold", small && "text-xs leading-[18px]")}>{children}</Text>
}

/**
 * The marketplace step names the button it points at: "Add marketplace" in the notice shown while the built-in
 * marketplace has no content sources, otherwise "Change" next to the marketplace in use.
 */
function MarketplaceStepText() {
    const [noSources] = React.useState(() => tourTargetData(TOUR_TARGETS.changeRepo) === "add")
    return <View className="gap-2">
        {noSources
            ? <P>{fillParts(tr("A marketplace is a list of sources. The built-in one has no streaming and no manga sources. Tap {0} to add one that does.",
                "Ein Marktplatz ist eine Liste von Quellen. Der eingebaute hat keine Streaming- und keine Manga-Quellen. Tippe auf {0}, um einen hinzuzufügen, der welche hat."),
                <B>{tr("Add marketplace", "Marktplatz hinzufügen")}</B>)}</P>
            : <P>{fillParts(tr("A marketplace is a list of sources. Tap {0} to add another one.",
                "Ein Marktplatz ist eine Liste von Quellen. Tippe auf {0}, um einen weiteren hinzuzufügen."), <B>{tr("Change", "Ändern")}</B>)}</P>}
        <Line small text={tr("You'll find this page later under {0}.", "Du findest diese Seite später unter {0}.")}
            names={[[tr("More", "Mehr"), tr("Extensions", "Erweiterungen")].join(" › ")]} />
    </View>
}

/** One sentence of a step, its {0}, {1}, … filled by bold button names. */
function Line({ text, names, small }: { text: string, names: React.ReactNode[], small?: boolean }) {
    return <P small={small}>{fillParts(text, ...names.map((name, i) => <B key={i} small={small}>{name}</B>))}</P>
}

/** Numbered lines of a step, in the order the screen shows them */
function Steps({ lines }: { lines: { text: string, names?: React.ReactNode[] }[] }) {
    return <View className="gap-1.5">
        {lines.map((line, i) => <View key={i} className="flex-row gap-1.5">
            <P>{`${i + 1}.`}</P>
            <View className="min-w-0 flex-1"><Line text={line.text} names={line.names ?? []} /></View>
        </View>)}
    </View>
}

/** The "Pick your sources" step (the tablet's card, a box in the phone's sheet): what to do there, and how to go on once a source is installed */
export function PickSourceStepText() {
    const installed = useAtomValue(pickSourceInstalledAtom)
    const manga = useAtomValue(pickSourceMangaAtom)
    const done = tr("Done", "Fertig")
    if (installed) return manga
        ? <Line text={tr("Installed. For manga, pick {0} above and install one there too. Otherwise tap {1} at the bottom.",
            "Installiert. Für Manga wähle oben {0} und installiere dort auch eine Quelle. Sonst tippe unten auf {1}.")}
            names={[tr("Read manga", "Manga lesen"), done]} />
        : <Line text={tr("Installed. Tap {0} at the bottom.", "Installiert. Tippe unten auf {0}.")} names={[done]} />
    // a row's install button is the download icon on its right (extensions-phone-source-picker.tsx)
    return <Line text={tr("Tap the download button on one source, then {0}.", "Tippe bei einer Quelle auf den Download-Knopf, dann auf {0}.")} names={[done]} />
}

/**
 * How to start watching: the bar's Home or Search, an anime's "Episodes & playback", its online tab (named as the page
 * names it: "Online" next to other streaming tabs, otherwise "Online streaming") and the source and server fields.
 */
function WatchStepText() {
    const serverStatus = useServerStatus()
    const storedHidden = useAtomValue(__anime_hiddenEntryViewsAtom)
    const onlineTab = getAnimeEntryTabs(tr, {}, serverStatus, [...storedHidden, ...NOT_READY_VIEWS])
        .find(tab => tab.value === "onlinestream")?.label ?? tr("Online", "Online")
    return <Steps lines={[
        // Search is not always in the bar (the phone's Home has it as a magnifier at the top)
        { text: tr("Open an anime: tap one under {0}, or use the search (the magnifier).", "Öffne einen Anime: Tippe unter {0} auf einen oder nutze die Suche (Lupe)."),
            names: [tr("[tab] Home", "Start")] },
        { text: tr("Tap {0}, then the {1} tab.", "Tippe auf {0}, dann auf den Reiter {1}."), names: [tr("Episodes & playback", "Folgen & Wiedergabe"), onlineTab] },
        // the server names come from the source ("Auto", "GG-SUB", …), so the step names none
        { text: tr("Pick your source in the {0} field. Leave {1} as it is.", "Wähle im Feld {0} deine Quelle. {1} kannst du so lassen."),
            names: [tr("Source", "Quelle"), tr("Server", "Server")] },
        { text: tr("Tap an episode. If it doesn't play, pick another source.", "Tippe auf eine Folge. Startet sie nicht, wähle eine andere Quelle.") },
    ]} />
}

/** The optional account (Settings › Account): what it syncs, that it is end-to-end encrypted and where to find it */
function accountStep(): TourStep {
    return {
        id: "account",
        title: tr("Sync between your devices", "Zwischen deinen Geräten synchronisieren"),
        content: <View className="gap-2">
            <P>{tr("An account is optional. Create one with your email and a password, and your settings, watch positions, history, playlists and extensions stay in sync across your devices.",
                "Ein Konto ist freiwillig. Erstelle eins mit E-Mail und Passwort, dann bleiben Einstellungen, Wiedergabepositionen, Verlauf, Playlists und Erweiterungen auf allen deinen Geräten gleich.")}</P>
            <Line text={tr("Find it under {0}.", "Du findest es unter {0}.")}
                names={[[tr("More", "Mehr"), tr("Settings", "Einstellungen"), tr("Account", "Konto")].join(" › ")]} />
            <P small>{tr("Everything is end-to-end encrypted. The key stays on your devices, so our server can't read your data. Your AniList lists stay with AniList.",
                "Alles ist Ende-zu-Ende-verschlüsselt. Der Schlüssel bleibt auf deinen Geräten, unser Server kann deine Daten nicht lesen. Deine AniList-Listen bleiben bei AniList.")}</P>
        </View>,
        disableBack: true,
        ignoreOutsideClick: true,
        // a device already signed in needs no card
        condition: () => !getDefaultStore().get(accountAtom).signedIn,
        conditionFailBehavior: "skip",
    }
}

/** The account card on its own, for users who knew the setup tour before it had that card (accountTourAction) */
export function getAccountTourSteps(): TourStep[] {
    return [{ ...accountStep(), hero: "intro" }]
}

/**
 * "Where do I get a link?" opens seanimemobile.com/#start-market in the in-app browser: the site's setup step with the
 * marketplace link. On Android it has "Add to app", which comes back with the link filled in (app-links-handler.ts);
 * elsewhere there is only "Copy link". The site is English only, so its buttons keep their English names.
 */
function GetLinkStepText() {
    const open = { text: tr("Tap {0}. A page with a marketplace link opens.", "Tippe auf {0}. Eine Seite mit einem Marktplatz-Link öffnet sich."),
        names: [tr("Where do I get a link?", "Woher bekomme ich einen Link?")] }
    const paste = tr("Paste link", "Link einfügen")
    if (Platform.OS === "android") return <View className="gap-2">
        <Steps lines={[open, { text: tr("Tap {0} there.", "Tippe dort auf {0}."), names: ["Add to app"] }]} />
        <Line small text={tr("Copied a link instead? Come back and tap {0}.", "Du hast stattdessen einen Link kopiert? Komm zurück und tippe auf {0}.")} names={[paste]} />
    </View>
    return <View className="gap-2">
        <Steps lines={[
            open,
            { text: tr("Tap {0} there and go back.", "Tippe dort auf {0} und geh zurück."), names: ["Copy link"] },
            { text: tr("Tap {0}.", "Tippe auf {0}."), names: [paste] },
        ]} />
        <Line small text={tr("Already have a link? Just tap {0}.", "Du hast schon einen Link? Tippe einfach auf {0}.")} names={[paste]} />
    </View>
}

export function getMobileTutorialSteps({ tablet = false, ...run }: TutorialRun & { tablet?: boolean } = {}): TourStep[] {
    const steps: TourStep[] = [
        {
            id: "welcome",
            title: tr("Welcome to Seanime Mobile", "Willkommen bei Seanime Mobile"),
            content: <P>{tr("Seanime Mobile starts empty. No anime or manga sources are built in. You add them yourself. I'll show you how: get a link, add it, pick a source.",
                "Seanime Mobile startet leer. Es sind keine Anime- oder Manga-Quellen eingebaut. Du fügst sie selbst hinzu. Ich zeige dir, wie: Link holen, hinzufügen, Quelle wählen.")}</P>,
            // "Later" (and Back) leave the tour open: Home keeps a card that starts it again (tourEndIsSeen)
            skipLabel: tr("Later", "Später"),
            nextLabel: tr("Show me", "Zeig's mir"),
            hero: "intro",
            ignoreOutsideClick: true,
        },
        {
            id: "add-marketplace",
            target: TOUR_TARGETS.changeRepo,
            title: tr("Add a marketplace", "Marktplatz hinzufügen"),
            content: <MarketplaceStepText />,
            placement: "bottom",
            // the tour opens the marketplace itself; its tab once more when the page is up, in case it opened on its first tab
            prepare: async () => {
                const store = getDefaultStore()
                store.set(__extensions_currentPageAtom, "marketplace")
                router.navigate("/extensions?tab=marketplace" as Href)
                await waitForTourTarget(TOUR_TARGETS.marketplaceTab, 5000, () => false)
                store.set(__extensions_currentPageAtom, "marketplace")
            },
            allowTargetInteraction: true,
            advanceOnTargetClick: true,
            hideNextButton: true,
            ignoreOutsideClick: true,
            // the button counts once the marketplace has loaded or failed, which takes up to 12 s (MARKETPLACE_TIMEOUT_MS)
            waitForTargetMs: 15000,
        },
        {
            // 5a, the field is empty: the sheet's two buttons, the card names the one that leads to a link
            id: "get-link",
            target: TOUR_TARGETS.linkHelp,
            title: tr("Get a marketplace link", "Marktplatz-Link holen"),
            content: <GetLinkStepText />,
            // the card stands above the sheet, not on its title and field
            cardTarget: TOUR_TARGETS.repoSheet,
            // the whole sheet takes taps (field, Paste link, Add); the ring stays on "Where do I get a link?"
            openTarget: TOUR_TARGETS.repoSheet,
            placement: "top",
            spotlightPadding: 4,
            allowTargetInteraction: true,
            hideNextButton: true,
            ignoreOutsideClick: true,
            waitForTargetMs: 5000,
        },
        {
            // 5b, the field holds a link (useMarketplaceLinkStep moves between the two)
            id: "add-link",
            target: TOUR_TARGETS.repoSave,
            title: tr("Add the link", "Link hinzufügen"),
            content: <Line text={tr("Link found. Tap {0}.", "Link gefunden. Tippe auf {0}.")} names={[tr("Add", "Hinzufügen")]} />,
            cardTarget: TOUR_TARGETS.repoSheet,
            openTarget: TOUR_TARGETS.repoSheet,
            placement: "top",
            spotlightPadding: 4,
            disableBack: true,
            allowTargetInteraction: true,
            advanceOnTargetClick: true,
            hideNextButton: true,
            ignoreOutsideClick: true,
            waitForTargetMs: 5000,
        },
        {
            // the "Pick your sources" sheet opens after Add; its own two buttons lead on (usePickSourceStep)
            id: "pick-source",
            target: TOUR_TARGETS.pickSheet,
            title: tr("Pick a source", "Quelle wählen"),
            content: <PickSourceStepText />,
            // beside the tablet's side sheet; the phone's sheet fills the height, so the sheet shows the text itself
            placement: "left",
            cardHidden: !tablet,
            spotlightPadding: 4,
            // wait for the link sheet to close
            prepare: () => waitForTourTargetGone(TOUR_TARGETS.repoSheet),
            disableBack: true,
            allowTargetInteraction: true,
            hideControls: true,
            ignoreOutsideClick: true,
            waitForTargetMs: 10000,
            targetNotFoundBehavior: "skip",
        },
        accountStep(),
        {
            id: "watch",
            title: tr("How to watch", "So schaust du"),
            content: <WatchStepText />,
            disableBack: true,
            ignoreOutsideClick: true,
        },
        {
            id: "done",
            title: tr("All set", "Alles bereit"),
            content: <Line text={tr("To see this tour again, open {0}, then {1}, and tap the three dots.",
                "Du willst die Tour noch einmal sehen? Öffne {0}, dann {1}, und tippe auf die drei Punkte.")} names={[tr("More", "Mehr"), tr("Extensions", "Erweiterungen")]} />,
            nextLabel: run.fromExtensions ? tr("Done", "Fertig") : tr("Go to Home", "Zur Startseite"),
            hero: "celebrate",
            disableBack: true,
            ignoreOutsideClick: true,
        },
    ]
    const ids = tutorialStepIds(run)
    return steps.filter(step => ids.includes(step.id))
}

export function useStartMobileTutorial() {
    const setSeen = useSetAtom(mobileTutorialSeenAtom)
    const setAccountTourSeen = useSetAtom(accountTourSeenAtom)
    const tablet = useIsTabletScreen()
    return React.useCallback((options?: Omit<TutorialRun, "accountSeen">) => {
        const run: TutorialRun = { ...options, accountSeen: getDefaultStore().get(accountTourSeenAtom) }
        tour.start(getMobileTutorialSteps({ ...run, tablet }), TUTORIAL_ID, (reason, at, total) => {
            const store = getDefaultStore()
            const end = tutorialEnd(run, reason, at, total)
            // "Later" or Back keep it open, Home shows a card that starts it again; a tour seen before stays seen
            if (end.seen) setSeen(true)
            store.set(tutorialPutOffAtom, !end.seen && !store.get(mobileTutorialSeenAtom))
            // the tour has the account card
            if (end.accountSeen) setAccountTourSeen(true)
            if (end.goTo === "home") router.navigate("/")
            else if (end.goTo === "anime") router.navigate(`/entry?id=${run.animeId}&tab=onlinestream` as Href)
        })
    }, [setSeen, setAccountTourSeen, tablet])
}

/**
 * The "Add marketplace" sheet says whether its field holds a marketplace link: the tour's card moves between "get-link"
 * (5a) and "add-link" (5b). Nothing happens outside those two cards or while the tour is between steps. The sheet a link
 * from outside opened ("Add to app") pulls the tour onto its card from any other step, so no card points behind the sheet.
 * A link that is the marketplace already set (`alreadyAdded`) leaves the sheet: `onAlreadyAdded` swaps it for the sources.
 */
export function useMarketplaceLinkStep(open: boolean, hasLink: boolean, fromOutside = false, alreadyAdded = false, onAlreadyAdded?: () => void) {
    const { active, tourId, steps, currentIndex, status } = useTourState()
    const current = active && tourId === TUTORIAL_ID && status === "idle" ? steps[currentIndex]?.id : undefined
    const leaveSheet = React.useEffectEvent(() => onAlreadyAdded?.())
    React.useEffect(() => {
        if (!open) return
        const to = linkSheetStep(current, hasLink, fromOutside, alreadyAdded)
        if (to === "pick-source") leaveSheet()
        if (to) tour.goTo(to)
    }, [open, hasLink, fromOutside, alreadyAdded, current])
}

/** The marketplace step with a marketplace of the user's own already set: straight on to its sources, once per tour run */
export function useMarketplaceDoneStep(ownMarketplace: boolean, pickable: boolean, openPicker: () => void) {
    const { active, tourId, steps, currentIndex, status } = useTourState()
    const running = active && tourId === TUTORIAL_ID
    const current = running && status === "idle" ? steps[currentIndex]?.id : undefined
    // once per tour run: "Add another marketplace" in the picker brings the tour back here without a new jump
    const done = React.useRef(false)
    const showSources = React.useEffectEvent(() => openPicker())
    React.useEffect(() => {
        if (!running) done.current = false
    }, [running])
    React.useEffect(() => {
        if (done.current || !marketplaceStepDone(current, ownMarketplace, pickable)) return
        done.current = true
        showSources()
        tour.goTo("pick-source")
    }, [current, ownMarketplace, pickable])
}

/**
 * The "Pick your sources" sheet on the tour's card for it: the card learns whether a source is installed, and `leave`
 * moves the tour when the sheet is left (pickSheetExit). Outside that card nothing happens.
 */
export function usePickSourceStep(open: boolean, installed: boolean, offersManga = false) {
    const { active, tourId, steps, currentIndex } = useTourState()
    const onStep = open && active && tourId === TUTORIAL_ID && steps[currentIndex]?.id === "pick-source"
    // the phone's step has no card: the sheet shows its text in a line of its own
    const showsText = onStep && !!steps[currentIndex]?.cardHidden
    const setInstalled = useSetAtom(pickSourceInstalledAtom)
    const setManga = useSetAtom(pickSourceMangaAtom)
    React.useEffect(() => {
        setInstalled(open && installed)
        setManga(open && offersManga)
    }, [open, installed, offersManga, setInstalled, setManga])
    const leave = React.useCallback((how: PickSheetExit) => {
        if (!onStep) return
        const to = pickSheetExit(how, installed)
        if (to === "next") tour.next()
        else if (to === "get-link") tour.goTo("get-link")
        // ends unseen: Home keeps the card that starts the tour again
        else tour.stop()
    }, [onStep, installed])
    return { onStep, showsText, leave }
}

/** What there is to watch or read from: streaming and manga sources (APK ones too), streaming addons, or another way (own files, torrents, debrid) */
function useSetupState() {
    const serverStatus = useServerStatus()
    const streaming = useListOnlinestreamProviderExtensions()
    const manga = useListMangaProviderExtensions()
    const addons = useStremioAddons()
    const apkSources = useHostPickerSources()
    const apkSourcesReady = useHostSourcesReady()
    return {
        loaded: !!serverStatus?.settings && streaming.isSuccess && manga.isSuccess && !addons.isPending && apkSourcesReady,
        sources: (streaming.data?.length ?? 0) + (manga.data?.length ?? 0) + (addons.data?.filter(addon => addon.enabled).length ?? 0) + apkSources.length,
        otherWay: !!serverStatus?.settings?.library?.libraryPath || !!serverStatus?.torrentstreamSettings?.enabled || !!serverStatus?.debridSettings?.enabled,
    }
}

/** The empty Home: `missing` when there is nothing to watch or read from yet, `start` takes the tour up where something is missing */
export function useSetupSources() {
    const startTutorial = useStartMobileTutorial()
    const { loaded, sources, otherWay } = useSetupState()
    return { missing: loaded && sources === 0 && !otherWay, start: () => startTutorial({ resume: true }) }
}

/**
 * Home, after the setup tour was put off ("Later", Back) or ended without a source: one tap takes it up again. The card
 * stays, also over app starts, until a source is installed (setupCardShown).
 */
export function SetupSourcesCard({ className }: { className?: string }) {
    const t = useTr()
    const { active } = useTourState()
    const startTutorial = useStartMobileTutorial()
    const putOff = useAtomValue(tutorialPutOffAtom)
    const seen = useAtomValue(mobileTutorialSeenAtom)
    const setup = useSetupState()
    if (!setupCardShown({ putOff, seen, tourActive: active, ...setup })) return null
    return (
        <View className={className}>
            <Pressable accessibilityRole="button" onPress={() => startTutorial({ resume: true })}
                className="min-h-14 w-full justify-center rounded-surface bg-sm-surface px-4 py-3 active:bg-sm-surface-control">
                <Text className="font-semibold">{t("No sources yet", "Noch keine Quellen")}</Text>
                <Text className="text-sm text-sm-accent">{t("Set up sources", "Quellen einrichten")}</Text>
            </Pressable>
        </View>
    )
}

/** An anime's online tab without a source: the way to one (a marketplace first if none is set), then back to the anime */
export function SetupSourceButton({ animeId }: { animeId: number }) {
    const t = useTr()
    const startTutorial = useStartMobileTutorial()
    return <Button leftIcon={<Puzzle size={18} color="#fff" />} onPress={() => startTutorial({ animeId })}>{t("Set up a source", "Quelle einrichten")}</Button>
}

/**
 * Starts the tutorial after the first login on the Android app, until it counts as seen or was put off. Users who
 * already have a streaming extension (e.g. after an update) are marked as done silently. Who knew the tutorial before
 * it had the account card (the update from 4.1.0) gets that card once on its own.
 */
export function MobileTutorialListener() {
    const serverStatus = useServerStatus()
    const [seen, setSeen] = useAtom(mobileTutorialSeenAtom)
    const [accountTourSeen, setAccountTourSeen] = useAtom(accountTourSeenAtom)
    const account = useAtomValue(accountAtom)
    const { active } = useTourState()
    const onHome = usePathname() === "/"
    const startTutorial = useStartMobileTutorial()
    const { data: streamingExtensions, isSuccess } = useListOnlinestreamProviderExtensions()
    const started = React.useRef(false)
    // an open AniList login sheet (e.g. after signing out) blocks the tutorial until it's dealt with
    const [loginModalOpen, setLoginModalOpen] = useAtom(isLoginModalOpenAtom)
    const [anilistPromptPending, setAnilistPromptPending] = useAtom(anilistPromptPendingAtom)

    const hasStreamingSource = isSuccess && !!streamingExtensions?.length
    const screenFree = !loginModalOpen && !!serverStatus?.settings && !!serverStatus?.user
    const putOff = useAtomValue(tutorialPutOffAtom)
    const ready = tutorialAutoStarts({ seen, putOff, loaded: isSuccess, hasStreamingSource, screenFree })
    const { otherWay } = useSetupState()
    const anilistAction = anilistPromptAction({
        pending: anilistPromptPending,
        loaded: isSuccess && !!serverStatus?.settings && !!serverStatus?.user,
        signedIn: !!serverStatus?.user && !serverStatus.user.isSimulated,
        tourActive: active,
        // put off: "Set up sources" is the next step on Home, the sign-in comes once there is something to watch
        tutorialWillStart: !hasStreamingSource && (putOff ? !otherWay : !seen),
        onHome,
    })
    const accountAction = accountTourAction({ tutorialSeen: seen, accountTourSeen, accountLoaded: account.loaded, signedIn: account.signedIn })

    React.useEffect(() => {
        if (accountAction === "mark-seen") setAccountTourSeen(true)
    }, [accountAction, setAccountTourSeen])

    React.useEffect(() => {
        // on Home only: an anime's short run ends without this card and must not get it over its episodes
        if (accountAction !== "show" || !onHome || !screenFree || active || started.current) return
        const timer = setTimeout(() => {
            started.current = true
            tour.start(getAccountTourSteps(), "account-tour", () => setAccountTourSeen(true))
        }, 1500)
        return () => clearTimeout(timer)
    }, [accountAction, onHome, screenFree, active, setAccountTourSeen])

    // the AniList sheet from "Get started" waits for the setup tour (done, skipped or put off)
    React.useEffect(() => {
        if (anilistAction === "drop") {
            setAnilistPromptPending(false)
            return
        }
        if (anilistAction !== "open") return
        const timer = setTimeout(() => {
            setLoginModalOpen(true)
            setAnilistPromptPending(false)
        }, 600)
        return () => clearTimeout(timer)
    }, [anilistAction, setAnilistPromptPending, setLoginModalOpen])

    React.useEffect(() => {
        if (!seen && hasStreamingSource) setSeen(true)
    }, [seen, hasStreamingSource, setSeen])

    React.useEffect(() => {
        if (!ready || active || started.current) return
        // after a moment on screen, as the web waited for a free screen at its next 1.5 s check
        const timer = setTimeout(() => {
            started.current = true
            startTutorial()
        }, 1500)
        return () => clearTimeout(timer)
    }, [ready, active, startTutorial])

    return null
}
