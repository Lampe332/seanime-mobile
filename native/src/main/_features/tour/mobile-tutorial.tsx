import { useListMangaProviderExtensions, useListOnlinestreamProviderExtensions } from "@/api/hooks/extensions.hooks"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { tr, useTr } from "@/lib/app-language"
import { fillParts } from "@/lib/i18n/format"
import { atomWithStorage } from "@/lib/storage"
import { useIsTabletScreen } from "@/lib/use-tablet-ui"
import { anilistPromptPendingAtom, isLoginModalOpenAtom } from "@/main/_atoms/server-status.atoms"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { __extensions_currentPageAtom } from "@/main/extensions/_lib/marketplace.atoms"
import { __anime_hiddenEntryViewsAtom, getAnimeEntryTabs, NOT_READY_VIEWS } from "@/main/entry/_lib/anime-entry-view"
import { accountAtom } from "@/lib/account/account-app"
import { atom, getDefaultStore, useAtom, useAtomValue, useSetAtom } from "jotai"
import React from "react"
import { Pressable, View } from "react-native"
import { tour, type TourStep, useTourState } from "./tour"
import { accountTourAction, anilistPromptAction, linkSheetStep, marketplaceStepDone, type PickSheetExit, pickSheetExit, setupCardShown, tourEndIsSeen, tutorialAutoStarts } from "./tour-logic"
import { TOUR_TARGETS, tourTargetData, waitForTourTarget, waitForTourTargetGone } from "./tour-targets"

/*
 * The first-run walkthrough of the Android app (web mobile-tutorial.tsx): how to get a marketplace link, add it and
 * pick sources from it, since the app ships without any. Texts follow the app language; button names are written
 * as the screen shows them. Its targets are registered by the bar, the Menu, the Extensions tab and its marketplace.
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
    return noSources
        ? <P>{fillParts(tr("A marketplace is a list of sources. The built-in one has no streaming and no manga sources. Tap {0} to add one that does.",
            "Ein Marktplatz ist eine Liste von Quellen. Der eingebaute hat keine Streaming- und keine Manga-Quellen. Tippe auf {0}, um einen mit Quellen einzutragen."),
            <B>{tr("Add marketplace", "Marktplatz hinzufügen")}</B>)}</P>
        : <P>{fillParts(tr("A marketplace is a list of sources. Tap {0} to add another one.",
            "Ein Marktplatz ist eine Liste von Quellen. Tippe auf {0}, um einen weiteren einzutragen."), <B>{tr("Change", "Ändern")}</B>)}</P>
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
            "Installiert. Für Manga wähle oben {0} und installiere dort auch eine. Sonst tippe unten auf {1}.")}
            names={[tr("Read manga", "Manga lesen"), done]} />
        : <Line text={tr("Installed. Tap {0} at the bottom.", "Installiert. Tippe unten auf {0}.")} names={[done]} />
    return <Steps lines={[
            { text: tr("What you want to do and your language are already set. Change them only if you like.",
                "Was du machen willst und deine Sprache sind schon eingestellt. Ändere sie nur, wenn du willst.") },
            // the sources start below the fold on a phone; a row's install button is the download icon on its right (extensions-phone-source-picker.tsx)
            { text: tr("Scroll down to the sources and tap the download button on the right of one. Any one is fine to start.",
                "Scrolle nach unten zu den Quellen und tippe bei einer rechts auf den Download-Knopf. Für den Anfang passt jede.") },
            { text: tr("Then tap {0} at the bottom.", "Tippe danach unten auf {0}."), names: [done] },
        ]} />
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
        { text: tr("Pick your source in the {0} field. Leave {1} as it is.", "Wähle im Feld {0} deine Quelle. {1} lässt du, wie er ist."),
            names: [tr("Source", "Quelle"), tr("Server", "Server")] },
        { text: tr("Tap an episode. If it doesn't play, pick another source.", "Tippe auf eine Folge. Spielt sie nicht, wähle eine andere Quelle.") },
    ]} />
}

/** The optional account (Settings › Account): what it syncs, that it is end-to-end encrypted and where to find it */
function accountStep(): TourStep {
    return {
        id: "account",
        title: tr("Sync between your devices", "Zwischen deinen Geräten synchronisieren"),
        content: <View className="gap-2">
            <P>{tr("An account is optional. Create one with your email and a password, and your settings, watch positions, history, playlists and extensions stay in sync across your devices.",
                "Ein Konto ist freiwillig. Leg eins mit E-Mail und Passwort an, dann bleiben Einstellungen, Wiedergabe-Positionen, Verlauf, Playlists und Erweiterungen auf deinen Geräten gleich.")}</P>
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

export function getMobileTutorialSteps({ fromExtensions = false, tablet = false } = {}): TourStep[] {
    const steps: TourStep[] = [
        {
            id: "welcome",
            title: tr("Welcome to Seanime Mobile", "Willkommen bei Seanime Mobile"),
            content: <P>{tr("Seanime Mobile starts empty. No anime or manga sources are built in. You add them yourself. I'll show you how in 3 steps: get a link, add it, pick a source.",
                "Seanime Mobile startet leer. Es sind keine Anime- oder Manga-Quellen eingebaut. Du fügst sie selbst hinzu. Ich zeige dir das in 3 Schritten: Link holen, hinzufügen, Quelle wählen.")}</P>,
            // "Later" (and Back) leave the tour open: Home keeps a card that starts it again (tourEndIsSeen)
            skipLabel: tr("Later", "Später"),
            nextLabel: tr("Show me", "Zeig's mir"),
            hero: "intro",
            ignoreOutsideClick: true,
        },
        {
            id: "menu",
            target: TOUR_TARGETS.menu,
            title: tr("Open the menu", "Menü öffnen"),
            // the tablet shows the menu in the rail on the left: the card sits beside it (T2)
            content: tablet
                ? <Line text={tr("Tap {0} on the left.", "Tippe links auf {0}.")} names={[tr("More", "Mehr")]} />
                : <Line text={tr("Tap {0} at the bottom.", "Tippe unten auf {0}.")} names={[tr("More", "Mehr")]} />,
            placement: tablet ? "right" : "top",
            allowTargetInteraction: true,
            advanceOnTargetClick: true,
            hideNextButton: true,
            ignoreOutsideClick: true,
            waitForTargetMs: 5000,
        },
        {
            id: "extensions",
            target: TOUR_TARGETS.menuExtensions,
            title: tr("Extensions", "Erweiterungen"),
            content: <Line text={tr("Tap {0}. This is where your sources are.", "Tippe auf {0}. Hier findest du deine Quellen.")} names={[tr("Extensions", "Erweiterungen")]} />,
            placement: "left",
            allowTargetInteraction: true,
            advanceOnTargetClick: true,
            hideNextButton: true,
            ignoreOutsideClick: true,
            spotlightPadding: 4,
            waitForTargetMs: 5000,
        },
        {
            id: "add-marketplace",
            target: TOUR_TARGETS.changeRepo,
            title: tr("Add a marketplace", "Marktplatz hinzufügen"),
            content: <MarketplaceStepText />,
            placement: "bottom",
            // the tour opens the Marketplace tab itself; once more when the page is up, in case it opened on its first tab
            prepare: async () => {
                const store = getDefaultStore()
                store.set(__extensions_currentPageAtom, "marketplace")
                await waitForTourTarget(TOUR_TARGETS.marketplaceTab, 5000, () => false)
                store.set(__extensions_currentPageAtom, "marketplace")
            },
            allowTargetInteraction: true,
            advanceOnTargetClick: true,
            hideNextButton: true,
            ignoreOutsideClick: true,
            waitForTargetMs: 10000,
        },
        {
            // 5a, the field is empty: the sheet's two buttons, the card names the one that leads to a link
            id: "get-link",
            target: TOUR_TARGETS.linkHelp,
            title: tr("Get a marketplace link", "Marktplatz-Link holen"),
            // "Where do I get a link?" opens seanimemobile.com/#start-market in the in-app browser: the site's setup step with
            // the marketplace link and its "Copy link" button (the site is English only, so the button keeps its English name)
            content: <View className="gap-2">
                <Steps lines={[
                    { text: tr("Tap {0}. A page with a marketplace link opens.", "Tippe auf {0}. Eine Seite mit einem Marktplatz-Link öffnet sich."),
                        names: [tr("Where do I get a link?", "Woher bekomme ich einen Link?")] },
                    { text: tr("Tap {0} there and go back.", "Tippe dort auf {0} und geh zurück."), names: ["Copy link"] },
                    { text: tr("Tap {0}.", "Tippe auf {0}."), names: [tr("Paste link", "Link einfügen")] },
                ]} />
                <Line small text={tr("Already have a link? Just tap {0}.", "Du hast schon einen Link? Tippe einfach auf {0}.")} names={[tr("Paste link", "Link einfügen")]} />
            </View>,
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
            content: <Line text={tr("You can restart this tour any time: {0}, {1}, menu with the three dots.",
                "Du kannst diese Tour jederzeit neu starten: {0}, {1}, Menü mit den drei Punkten.")} names={[tr("More", "Mehr"), tr("Extensions", "Erweiterungen")]} />,
            nextLabel: tr("Done", "Fertig"),
            hero: "celebrate",
            disableBack: true,
            ignoreOutsideClick: true,
        },
    ]
    // Started on the Extensions tab itself, the way there is skipped.
    return fromExtensions ? steps.filter(step => step.id !== "menu" && step.id !== "extensions") : steps
}

export function useStartMobileTutorial() {
    const setSeen = useSetAtom(mobileTutorialSeenAtom)
    const setAccountTourSeen = useSetAtom(accountTourSeenAtom)
    const tablet = useIsTabletScreen()
    return React.useCallback((options?: { fromExtensions?: boolean }) => {
        tour.start(getMobileTutorialSteps({ ...options, tablet }), TUTORIAL_ID, (reason, at, total) => {
            // "Later" or Back keep it open, Home shows a card that starts it again
            if (!tourEndIsSeen(reason, at, total)) {
                getDefaultStore().set(tutorialPutOffAtom, true)
                return
            }
            setSeen(true)
            // the tour has the account card
            setAccountTourSeen(true)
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

/**
 * Home, after the setup tour was put off ("Later", Back): one tap starts it. The card stays, also over app starts, until
 * a streaming or manga source is installed (setupCardShown).
 */
export function SetupSourcesCard({ className }: { className?: string }) {
    const t = useTr()
    const { active } = useTourState()
    const startTutorial = useStartMobileTutorial()
    const putOff = useAtomValue(tutorialPutOffAtom)
    const streaming = useListOnlinestreamProviderExtensions()
    const manga = useListMangaProviderExtensions()
    const shown = setupCardShown({
        putOff, tourActive: active, loaded: streaming.isSuccess && manga.isSuccess,
        sources: (streaming.data?.length ?? 0) + (manga.data?.length ?? 0),
    })
    if (!shown) return null
    return (
        <View className={className}>
            <Pressable accessibilityRole="button" onPress={() => startTutorial()}
                className="min-h-14 w-full max-w-[480px] justify-center rounded-surface bg-sm-surface px-4 py-3 active:bg-sm-surface-control">
                <Text className="font-semibold">{t("No sources yet", "Noch keine Quellen")}</Text>
                <Text className="text-sm text-sm-accent">{t("Set them up", "Jetzt einrichten")}</Text>
            </Pressable>
        </View>
    )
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
    const anilistAction = anilistPromptAction({
        pending: anilistPromptPending,
        loaded: isSuccess && !!serverStatus?.settings && !!serverStatus?.user,
        signedIn: !!serverStatus?.user && !serverStatus.user.isSimulated,
        tourActive: active,
        tutorialWillStart: !seen && !putOff && !hasStreamingSource,
    })
    const accountAction = accountTourAction({ tutorialSeen: seen, accountTourSeen, accountLoaded: account.loaded, signedIn: account.signedIn })

    React.useEffect(() => {
        if (accountAction === "mark-seen") setAccountTourSeen(true)
    }, [accountAction, setAccountTourSeen])

    React.useEffect(() => {
        if (accountAction !== "show" || !screenFree || active || started.current) return
        const timer = setTimeout(() => {
            started.current = true
            tour.start(getAccountTourSteps(), "account-tour", () => setAccountTourSeen(true))
        }, 1500)
        return () => clearTimeout(timer)
    }, [accountAction, screenFree, active, setAccountTourSeen])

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
