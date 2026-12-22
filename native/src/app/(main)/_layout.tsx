import { useRefreshAnimeCollection } from "@/api/hooks/anilist.hooks"
import { useMalStatus } from "@/api/hooks/mal.hooks"
import { type MoreMenuProps, NavBar, NavMenu, type NavMenuAction, NavRail, useNavBarHeight, useNavItems } from "@/components/navigation/app-navigation"
import { MoreSheet } from "@/components/navigation/more-sheet"
import { CoverFlightHost } from "@/components/shared/cover-flight"
import { PageCrossfadeContext, renderPage } from "@/components/ui/core/page-transition"
import { useRouter } from "@/lib/navigation"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { accentGlow } from "@/lib/theme/palette"
import { useIsTabletScreen, useTabletLayout } from "@/lib/use-tablet-ui"
import { isLoginModalOpenAtom } from "@/main/_atoms/server-status.atoms"
import { LibraryStatus } from "@/main/_features/anime-library/_containers/library-status"
import { LibraryExplorerPhone } from "@/main/_features/library-explorer/library-explorer-phone"
import { ContentGate } from "@/main/_features/content-gate/content-gate"
import { PageWarmData } from "@/main/_hooks/page-warm-data"
import { MediaPreviewModal } from "@/main/_features/media/_containers/media-preview-phone"
import { MobileAnilistLogin } from "@/main/_features/navigation/anilist-login-mobile"
import { AnilistSignInAgain } from "@/main/_features/anilist-sync/anilist-sync"
import { AnilistAccountsSheet } from "@/main/_features/anilist-accounts/anilist-accounts-sheet"
import { ExternalPlayerWatchedPrompt } from "@/main/_features/external-player/external-player-watched-prompt"
import { MobileTutorialListener } from "@/main/_features/tour/mobile-tutorial"
import { __plugin_sidebarItemsAtom, PluginManager } from "@/main/_features/plugin/plugin-manager"
import { NativePlayer } from "@/main/_features/player/native-player"
import { pagesHiddenUnderPlayer, turnsIntoFull } from "@/main/_features/player/player-chrome"
import { PageInsets, RealInsets } from "@/main/_features/player/page-insets"
import { holdPageWindow, useRealWindow } from "@/main/_features/player/page-window"
import { player_fullscreenAtom, player_leavingAtom } from "@/main/_features/player/player.atoms"
import { player_boxLiveAtom } from "@/main/_features/player/player-box"
import { MangaReader } from "@/main/manga/_containers/chapter-reader/manga-reader"
import { MangaPreferencesSync, MangaSourceRefreshSync } from "@/main/manga/_lib/manga-preferences-sync"
import { useAnimeCollectionLoader } from "@/main/_hooks/anilist-collection-loader"
import { useAnimeLibraryCollectionLoader, useMangaCollectionLoader } from "@/main/_hooks/collection-loaders"
import { useDailyExtensionUpdateCheck } from "@/main/extensions/_lib/use-extension-updates"
import { useCurrentUser, useServerStatus } from "@/main/_hooks/use-server-status"
import { nakamaModalOpenAtom, NakamaManager, useNakamaStatus } from "@/main/_features/nakama/nakama-manager"
import { nakamaBadge } from "@/main/_features/nakama/nakama-status"
import { useMiscEventListeners } from "@/main/_listeners/misc-events.listeners"
import { useAnimeCollectionListener } from "@/main/_listeners/anilist-collection.listeners"
import { useAuthEventListeners } from "@/main/_listeners/auth.listeners"
import { useExtensionListener } from "@/main/_listeners/extensions.listeners"
import { useInvalidateQueriesListener } from "@/main/_listeners/invalidate-queries.listeners"
import { useMangaListener } from "@/main/_listeners/manga.listeners"
import { MobileUpdateModal, MobileUpdatePanel } from "@/main/_features/update/mobile-update"
import { AccountPrompts } from "@/main/_features/account/account-prompts"
import { GlobalPlaylistManager } from "@/main/_features/playlists/_containers/global-playlist-manager"
import { MobilePlaylists } from "@/main/_features/playlists/_components/mobile-playlists"
import { ServerDataWrapper } from "@/main/server-data-wrapper"
import { useAtom, useAtomValue, useSetAtom } from "jotai"
import { usePathname } from "expo-router"
import { TabList, Tabs, TabSlot, TabTrigger } from "expo-router/ui"
import { customizeInHomeHead, menuPageAtom } from "@/lib/nav/more-panel"
import { SETTINGS_OVERVIEW_TAB, settingsHref } from "@/main/settings/_lib/settings-phone"
import { __home_settingsModalOpen } from "@/main/_features/home/home-settings-sheet"
import { glassBlurTarget, useGlass } from "@/components/ui/glass/glass-surface"
import { LIQUID_READABLE, surfaceBlurs, surfaceLiquid } from "@/lib/theme/glass-rules"
import { LiquidGlassHost, liquidGlassSupported } from "../../../modules/liquid-glass"
import { usePart } from "@/lib/theme/use-ui-settings"
import { useNavBarNew } from "@/lib/nav/nav-frame"
import { navPillGlass, navPillReset, pillScrim, setNavPillShown, TABLET_GROUND, useNavPillCompact } from "@/lib/nav/nav-pill"
import { BlurTargetView } from "expo-blur"
import React from "react"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import { sheetMotion } from "@/lib/motion"
import { showNavigationBarAtom, showStatusBarAtom } from "@/lib/status-bar-setting"
import { applySystemBars, systemBarsHidden } from "@/lib/system-bars"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { type LayoutChangeEvent, Platform, View } from "react-native"

/*
 * The app's frame (web app/(main)/layout + the native bar of UIBottomNav.kt): every main screen is a tab of one headless
 * tab navigator, so the bar or rail stays while moving between them, as in the old app. The bar shows the user's entries
 * (useNavItems), the Menu the rest; the hidden TabList registers every screen of the group.
 * Phone: the bar over the bottom edge. Tablet (smaller screen side ≥ 600dp, window ≥ 600dp wide): the rail on the left,
 * on the shared ground with its brand tint easing out from the top (tablet.css).
 */

export default function MainLayout() {
    return (
        <ServerDataWrapper>
            <PageInsets>
                <MainFrame />
            </PageInsets>
        </ServerDataWrapper>
    )
}

/** The pages' room. Holding them changes these values and removes none: a width taken away again stayed on this native view,
 * so after fullscreen a turned tablet cut the pages off (PC1) */
const PAGES_FREE = { flexGrow: 1, flexShrink: 1, flexBasis: 0, height: "100%", overflow: "visible" } as const

function MainFrame() {
    const pathname = usePathname()
    const router = useRouter()
    const { rail, shortRail } = useTabletLayout()
    const ground = accentGlow(TABLET_GROUND, undefined, usePalette())
    const items = useNavItems()
    const [menuOpen, setMenuOpen] = React.useState(false)
    // a page opened from outside (a notification, a link) must not lie under the More panel
    const [menuPath, setMenuPath] = React.useState(pathname)
    if (menuPath !== pathname) {
        setMenuPath(pathname)
        setMenuOpen(false)
    }
    const user = useCurrentUser()
    const [loginModal, setLoginModal] = useAtom(isLoginModalOpenAtom)
    // Data loaders of the web main layout: library, AniList and manga collections in their atoms
    useAnimeLibraryCollectionLoader()
    useAnimeCollectionLoader()
    useMangaCollectionLoader()
    // extension updates: at most one check a day at start, the Menu shows the count (extension-updates.ts)
    useDailyExtensionUpdateCheck()
    // Signing out sits in Settings › App › Account; signing in is the More panel's profile head ("Sign in to AniList") while
    // no account is stored, no longer a "Sign in" row of its own under it as well (4.2.0 E, profileHeadOpens)
    const menuActions: NavMenuAction[] = []
    // A phone head too narrow for the title and all of Home's icons hands "Customize" to More (customizeInHomeHead);
    // it opens Home and its sheet there
    const { width: windowWidth, height: windowHeight } = useRealWindow()
    // the fullscreen player covers the pages: they keep their last size (held, clipped) until the phone is upright again,
    // so nothing of theirs lays out, mounts or loads anew for the turn; a hold that outlives fullscreen (the window stays
    // landscape) lets go after a moment
    const playerHolds = useAtomValue(player_fullscreenAtom)
    // on its way out the player's cover stays while the pages come back beneath it
    const playerLeaving = useAtomValue(player_leavingAtom)
    // a phone turned with the box shown is fullscreen from its first sideways render on (player-chrome turnsIntoFull)
    const boxShown = useAtomValue(player_boxLiveAtom)
    const isTablet = useIsTabletScreen()
    const sideways = windowWidth > windowHeight
    const [wasSideways, setWasSideways] = React.useState(sideways)
    React.useEffect(() => {
        // a frame later: by then the player itself says it is fullscreen
        const frame = requestAnimationFrame(() => setWasSideways(sideways))
        return () => cancelAnimationFrame(frame)
    }, [sideways])
    const playerFullscreen = playerHolds || (boxShown && turnsIntoFull("box", isTablet, sideways, wasSideways))
    const playerCovers = playerFullscreen || playerLeaving
    const [pagesHidden, setPagesHidden] = React.useState(false)
    const hidePages = pagesHiddenUnderPlayer(pagesHidden, playerFullscreen && !playerLeaving, windowWidth, windowHeight)
    if (hidePages !== pagesHidden) setPagesHidden(hidePages)
    const [pagesSize, setPagesSize] = React.useState<{ width: number, height: number } | null>(null)
    const onPagesLayout = React.useCallback((e: LayoutChangeEvent) => {
        const { width, height } = e.nativeEvent.layout
        setPagesSize(old => old && old.width === width && old.height === height ? old : { width, height })
    }, [])
    React.useEffect(() => {
        if (playerCovers || !pagesHidden) return
        const timer = setTimeout(() => setPagesHidden(false), 1500)
        return () => clearTimeout(timer)
    }, [playerCovers, pagesHidden])
    // so they hear nothing of the turn either: all opened pages rendering anew held the way back up by more than a second
    // (page-window.ts, page-insets.tsx). A window that is wide without the player's fullscreen is theirs again
    const pagesHeld = playerCovers || hidePages
    React.useLayoutEffect(() => holdPageWindow(pagesHeld || (boxShown && !isTablet && !sideways)), [pagesHeld, boxShown, isTablet, sideways])
    // the root's bars listen to the held window (useKeepSystemBarsHidden), a turn can bring a bar back
    const bars = systemBarsHidden(useAtomValue(showStatusBarAtom), useAtomValue(showNavigationBarAtom), playerHolds)
    const keepBars = React.useEffectEvent(() => applySystemBars({ statusBar: bars.statusBar, navigationBar: bars.navigationBar }))
    React.useEffect(() => keepBars(), [sideways])
    // PL5 1: Android draws every view under the fullscreen player each frame, so the bars' fade redrew the whole page
    // (its icon paths) under the video. Once the player has settled full, the pages and rail are not drawn (opacity 0
    // skips them); they come back with the first step out of fullscreen
    const [pagesCovered, setPagesCovered] = React.useState(false)
    React.useEffect(() => {
        if (!playerFullscreen) return
        const timer = setTimeout(() => setPagesCovered(true), 500)
        return () => {
            clearTimeout(timer)
            setPagesCovered(false)
        }
    }, [playerFullscreen])
    const pagesUnseen = playerFullscreen && pagesCovered && !playerLeaving
    // PL5 1: with the player in its box on the page, the page (and a plain bar) draw from a hardware layer, so a frame
    // of the bars' fade composites them as one picture instead of redrawing them
    const boxLive = boxShown && !playerFullscreen
    const setCustomizeHome = useSetAtom(__home_settingsModalOpen)
    if (!customizeInHomeHead({ rail, windowWidth })) {
        menuActions.unshift({ id: "customize-home", label: "Customize Home", icon: "grip", onPress: () => {
            if (pathname !== "/") router.push("/")
            setCustomizeHome(true)
        } })
    }
    // Nakama opens its sheet from the Menu while it is turned on; a host shows its connected devices (main-sidebar.tsx)
    const serverStatus = useServerStatus()
    const nakamaStatus = useNakamaStatus()
    const setNakamaOpen = useSetAtom(nakamaModalOpenAtom)
    const nakamaPeers = nakamaBadge(nakamaStatus)
    if (serverStatus?.settings?.nakama?.enabled) {
        menuActions.push({ id: "nakama", label: nakamaPeers ? `Nakama · ${nakamaPeers}` : "Nakama", icon: "nakama", onPress: () => setNakamaOpen(true) })
    }
    // "Refresh AniList" always closes the sidebar list (main-sidebar.tsx); a second tap while it runs does nothing
    const { mutate: refreshAnimeCollection, isPending: isRefreshingAnimeCollection } = useRefreshAnimeCollection()
    // with "Lists from: MyAnimeList" the same route reads the MAL list again (core/anilist rawCollection), so it says so
    const { data: malStatus } = useMalStatus()
    // a guest has no AniList to refresh (lists-phone.tsx hides its button the same way)
    if (user && !user.isSimulated) {
        menuActions.push({ id: "refresh-anilist", label: malStatus?.listService === "mal" ? "Refresh MyAnimeList" : "Refresh AniList", icon: "refresh", onPress: () => { if (!isRefreshingAnimeCollection) refreshAnimeCollection() } })
    }
    // A plugin's own page has its Menu entry (main-sidebar.tsx usePluginSidebarItems)
    const pluginPages = useAtomValue(__plugin_sidebarItemsAtom)
    for (const item of pluginPages) {
        menuActions.push({ id: `plugin-${item.extensionId}`, label: item.label || item.extensionId, icon: "extensions", onPress: () => router.push(`/webview?id=${encodeURIComponent(item.extensionId)}`) })
    }
    // The server's toasts (and the Nakama host's in the app's language)
    useMiscEventListeners()
    // The rest of the web main layout's listeners: queries the server says changed (extensions, AniList, manga downloads,
    // named queries) and a lost AniList login; without them an installed extension stayed missing until a manual refresh
    useAnimeCollectionListener()
    useExtensionListener()
    useMangaListener()
    useInvalidateQueriesListener()
    useAuthEventListeners()

    const go = (href: string) => {
        setMenuOpen(false)
        if (href !== pathname) router.push(href)
    }
    // the page the More panel opened keeps More lit in the New bar until the user leaves it (Stresstest 13/22)
    const setMenuPage = useSetAtom(menuPageAtom)
    React.useEffect(() => {
        setMenuPage(page => page && (pathname === page || pathname.startsWith(page + "/")) ? page : null)
    }, [pathname, setMenuPage])
    const openFromMenu = (href: string) => {
        const path = href.split("?")[0]
        setMenuPage(path)
        // Stresstest 14: Settings from More always opens on the overview, not on the area left open last (the screen stays mounted)
        go(href === "/settings" ? settingsHref(SETTINGS_OVERVIEW_TAB) : href)
    }
    // glass level B (4.6.0 package 4b): the pages are the blur source of the phone bar and the sheet scrim
    const glass = useGlass()
    const glassSource = glass.blurs
    const glassBar = surfaceBlurs(glass.level, "bar") && !rail
    // the pages' holders are the same views at every glass level (package 13b): swapping View for BlurTargetView or the
    // liquid holder rebuilt every page and dropped the navigation back to Settings
    // glass level C (package 13a): the phone bar's liquid glass is drawn by the pages' own layer; else level A (glass-rules)
    const liquidBar = !rail && surfaceLiquid(glass.level, "bar", Number(Platform.Version), liquidGlassSupported)
    const liquidHeight = useNavBarHeight() + useSafeAreaInsets().bottom
    const liquidFlow = useMotionMode() !== "reduced"
    // 13c: the open More panel is the shader's second glass surface (its frame comes from NavMenu)
    const liquidPanel = liquidBar && surfaceLiquid(glass.level, "morePanel", Number(Platform.Version), liquidGlassSupported)
    const [panelRect, setPanelRect] = React.useState<number[] | null>(null)
    const lightGlass = usePalette().mode === "light"
    // the native glass of the New sheet grows, leaves and dims the page in step with the sheet (Kritik 8, 15, 29);
    // the Classic panel's glass stands at once as before: [x, y, w, h, radius, originX, inMs, outMs, scaleIn, scaleOut, dim]
    const sheetGlass = sheetMotion(useMotionMode(), rail, lightGlass)
    const moreSheetOn = usePart("more") === "new"
    const panelGlass = panelRect && (moreSheetOn
        ? [...panelRect, sheetGlass.originX, sheetGlass.inMs, sheetGlass.outMs, sheetGlass.scaleIn, sheetGlass.scaleOut, rail ? 0 : sheetGlass.dim]
        : [...panelRect, 1, 0, 0, 1, 1, 0])
    // part "navigation-bar" (package 7), its one switch point: New floats the phone's bar as iOS 27's pill, which shrinks
    // while a page scrolls down (nav-pill.ts); the liquid glass draws the pill instead of the strip
    // On the tablet New keeps the rail and floats it as iOS 27's sidebar instead (package 7b, plan decision 11)
    const navNew = useNavBarNew()
    const pill = !rail && navNew
    const compact = useNavPillCompact() && pill
    React.useEffect(() => setNavPillShown(pill), [pill])
    const pillInset = useSafeAreaInsets().bottom
    const themeColors = useThemeColors()
    const pillWindow = windowWidth
    React.useEffect(() => navPillReset(), [pathname])
    const navProps = {
        items,
        pathname,
        menuOpen,
        onNavigate: (item: { href: string | null }) => {
            if (!item.href) return
            setMenuPage(null)
            go(item.href)
        },
        onMenu: () => setMenuOpen(open => !open),
    }

    const moreSheet = usePart("more") === "new"
    const moreProps: MoreMenuProps = {
        liquid: liquidPanel,
        onLiquidRect: setPanelRect,
        open: menuOpen,
        onClose: () => setMenuOpen(false),
        pathname,
        onOpen: openFromMenu,
        onSignIn: () => setLoginModal(true),
        rail,
        barItems: items,
        actions: menuActions,
        header: <MobileUpdatePanel />,
    }

    return (
        // Back goes to the page the user came from (the old app's WebView history), not always to Home
        <Tabs style={{ flex: 1 }} options={{ backBehavior: "history" }}>
            <View className="flex-1 flex-row bg-background" renderToHardwareTextureAndroid={boxLive}
                style={[rail && ground ? { backgroundImage: ground } : undefined, pagesUnseen ? { opacity: 0 } : undefined]}>
                {rail && <NavRail {...navProps} short={shortRail} floating={navNew} />}
                <BlurTargetView ref={glassSource ? glassBlurTarget : undefined} onLayout={hidePages ? undefined : onPagesLayout}
                    style={hidePages && pagesSize ? { ...PAGES_FREE, flexGrow: 0, flexShrink: 0, flexBasis: pagesSize.width, height: pagesSize.height, overflow: "hidden" } : PAGES_FREE}>
                    <LiquidGlassHost barHeight={liquidHeight} active={liquidBar && !playerFullscreen} flow={liquidFlow} light={lightGlass}
                        readable={lightGlass ? LIQUID_READABLE.light : LIQUID_READABLE.dark}
                        panel={liquidPanel && menuOpen && panelGlass ? panelGlass : undefined}
                        pill={pill ? navPillGlass(pillInset, pillWindow) : undefined} compact={compact} style={{ flex: 1 }}>
                    <ContentGate pathname={pathname}>
                        {/* every page rises in once as it comes; a left page stays mounted and lets go of its native
                            views after the switch (renderPage, page-transition.tsx) */}
                        <PageCrossfadeContext.Provider value={navNew}>
                            <TabSlot renderFn={renderPage} detachInactiveScreens={false} />
                        </PageCrossfadeContext.Provider>
                        <PageWarmData />
                    </ContentGate>
                    {/* Stresstest 6 (R21a): one still scrim of the page ground under the floating pill (no blur), so page text
                        does not read through the bar; inside the pages' layer, so the liquid glass sees it as page */}
                    {pill && <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: liquidHeight + 32,
                        backgroundImage: pillScrim(themeColors.background) }} />}
                    </LiquidGlassHost>
                </BlurTargetView>
            </View>
            {/* The one player (E3, r22): full over everything (its own z-order), else the box on its anime page or the mini
                player – both under the bar, menu and sheets that follow */}
            <RealInsets><NativePlayer /></RealInsets>
            <LibraryStatus />
            {/* the fullscreen player's picture lies over the bar by elevation only, yet the S22 drew the bar over the video
                (4.5.0); under fullscreen the bar is not drawn at all. The holder always exists, so only its opacity changes
                (no view moves, nothing lays out) */}
            {!rail && <View collapsable={false} pointerEvents="box-none" renderToHardwareTextureAndroid={boxLive && !glassBar && !liquidBar}
                style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, opacity: playerCovers ? 0 : 1 }}>
                <NavBar {...navProps} blurTarget={glassBar ? glassBlurTarget : undefined} liquid={liquidBar} pill={pill} compact={compact} />
            </View>}
            {/* a tapped cover flying into its page and back, over the page and the bar */}
            <CoverFlightHost />
            {/* part "more" (package 9), its one switch point: New is the iOS 27 sheet over the pill, Classic the panel */}
            {moreSheet
                ? <MoreSheet {...moreProps} pill={pill} />
                : <NavMenu {...moreProps} />}
            <MobileUpdateModal />
            {/* the account's import question and the approval of a new device */}
            <AccountPrompts />
            <MediaPreviewModal />
            <LibraryExplorerPhone />
            {/* Manga: source preferences from the server, the source refresh job, the reader over page and bar (2.8) */}
            <MangaPreferencesSync />
            <MangaSourceRefreshSync />
            <MangaReader />
            <NakamaManager />
            <GlobalPlaylistManager />
            <MobilePlaylists />
            <MobileAnilistLogin open={!!(loginModal && user?.isSimulated)} onOpenChange={setLoginModal} />
            {/* "Sign in again" after AniList turned the sign-in away (toast and sync hint) */}
            <AnilistSignInAgain />
            <AnilistAccountsSheet />
            {/* "Mark episode N as watched?" after another player app */}
            <ExternalPlayerWatchedPrompt />
            {/* the setup tour on the first start (2.16) */}
            <MobileTutorialListener />
            {/* plugins: screen events, tray, action lists, dialogs, the "fixed" windows, the extension prompt (2.17) */}
            <PluginManager />
            <TabList style={{ display: "none" }}>
                <TabTrigger name="index" href="/" />
                <TabTrigger name="lists" href="/lists" />
                <TabTrigger name="discover" href="/discover" />
                <TabTrigger name="search" href="/search" />
                <TabTrigger name="android-downloads" href="/android-downloads" />
                <TabTrigger name="building-blocks" href="/building-blocks" />
                <TabTrigger name="entry" href="/entry" />
                <TabTrigger name="schedule" href="/schedule" />
                <TabTrigger name="history" href="/history" />
                <TabTrigger name="wrapped" href="/wrapped" />
                <TabTrigger name="updates" href="/updates" />
                <TabTrigger name="settings" href="/settings" />
                <TabTrigger name="manga/index" href="/manga" />
                <TabTrigger name="manga/entry" href="/manga/entry" />
                <TabTrigger name="extensions" href="/extensions" />
                <TabTrigger name="scan-summaries" href="/scan-summaries" />
                <TabTrigger name="custom-sources" href="/custom-sources" />
                <TabTrigger name="source-browse" href="/source-browse" />
                <TabTrigger name="studio" href="/studio" />
                <TabTrigger name="staff" href="/staff" />
                <TabTrigger name="medialinks" href="/medialinks" />
                <TabTrigger name="webview" href="/webview" />
            </TabList>
        </Tabs>
    )
}
