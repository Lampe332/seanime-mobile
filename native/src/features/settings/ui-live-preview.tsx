import { useAnimeLibrary } from "@/api/hooks/anime-collection.hooks"
import { NavBar } from "@/components/navigation/nav-bar"
import { NavRail } from "@/components/navigation/nav-rail"
import { useNavBarHeight, useNavItems } from "@/components/navigation/use-nav-items"
import { cn } from "@/components/ui/core/styling"
import { useGlass } from "@/components/ui/glass/glass-surface"
import { Muted, Text } from "@/components/ui/text/text"
import { type Translate } from "@/lib/language/app-language"
import { useNavBarNew } from "@/lib/nav/nav-frame"
import { navPillGlass, pillScrim, TABLET_GROUND } from "@/lib/nav/nav-pill"
import { type PagePreview, PagePreviewContext } from "@/lib/nav/page-preview"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { LIQUID_READABLE, surfaceBlurs, surfaceLiquid } from "@/lib/theme/glass-rules"
import { accentGlow } from "@/lib/theme/palette"
import { uiPartsAtom } from "@/lib/theme/ui-settings"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { HomeScreen } from "@/features/home/home-screen"
import { AnimeEntryPage } from "@/features/entry/anime-entry-page"
import { ListsPhone } from "@/features/lists/lists-phone"
import { SettingsGroup } from "@/features/settings/settings-kit"
import type { SettingsPageFocus } from "@/features/settings/logic/settings-focus"
import { pageForChangedParts, pageForGroup, PREVIEW_PAGES, type PreviewPage, previewAnimeId, previewBox, previewInsets, previewLive, previewPathname } from "@/features/settings/logic/ui-preview"
import { BlurTargetView } from "expo-blur"
import { useIsFocused } from "expo-router"
import { useAtomValue } from "jotai"
import React from "react"
import { AppState, Platform, Pressable, StatusBar, useWindowDimensions, View } from "react-native"
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context"
import { LiquidGlassHost, liquidGlassSupported } from "../../../modules/liquid-glass"

/*
 * The live preview on top of Settings → UI. It renders the app's real pages (Home, the anime page of the title in
 * Continue watching, My lists) with the user's own data from the same hooks and cache, inside the same frame the main
 * layout gives them (bar or pill, rail, the page holder with the liquid glass), at the window's size scaled down to
 * the card. Nothing in it can be touched or focused by a screen reader, and its router goes nowhere
 * (lib/nav/page-preview.ts). It renders only while Settings shows and after the area came in (ui-preview.ts previewLive).
 */

/** How long the area takes to come in before the page renders, so opening Settings → UI stays smooth */
const ENTER_DELAY_MS = 350
/** The tablet's preview column */
export const PREVIEW_COLUMN_WIDTH = 320

export function UiLivePreview({ t, column = false, focus }: { t: Translate, column?: boolean, focus?: SettingsPageFocus | null }) {
    const window = useWindowDimensions()
    const colors = useThemeColors()
    const focused = useIsFocused()
    const [appActive, setAppActive] = React.useState(AppState.currentState === "active")
    React.useEffect(() => {
        const sub = AppState.addEventListener("change", state => setAppActive(state === "active"))
        return () => sub.remove()
    }, [])
    const [entered, setEntered] = React.useState(false)
    React.useEffect(() => {
        const timer = setTimeout(() => setEntered(true), ENTER_DELAY_MS)
        return () => clearTimeout(timer)
    }, [])
    const live = previewLive({ focused, appActive, entered })

    const { data: collection } = useAnimeLibrary()
    const animeId = previewAnimeId(collection)
    const [page, setPage] = React.useState<PreviewPage>("home")
    const shown: PreviewPage = page === "anime" && animeId == null ? "home" : page

    // one part switched that lives on another page brings that page
    const parts = useAtomValue(uiPartsAtom)
    const lastParts = React.useRef(parts)
    React.useEffect(() => {
        if (lastParts.current === parts) return
        const next = pageForChangedParts(lastParts.current, parts, shown, animeId != null)
        lastParts.current = parts
        if (next !== shown) setPage(next)
    }, [parts, shown, animeId])

    const cardWidth = column ? PREVIEW_COLUMN_WIDTH : Math.round((window.width - 32) * 0.4)
    const box = previewBox(cardWidth, window)
    const labels: Record<PreviewPage, string> = {
        home: t("Home", "Startseite"),
        anime: t("Anime page", "Anime-Seite"),
        lists: t("Lists", "Listen"),
    }
    // opened on the "Anime page" group: the preview shows that page; once per opening, so a page picked by hand stays
    const focusPage = pageForGroup(focus?.group, labels)
    const focusNonce = focus?.nonce
    const [shownFocus, setShownFocus] = React.useState<typeof focusNonce>()
    if (focusNonce !== shownFocus) {
        setShownFocus(focusNonce)
        if (focusPage) setPage(focusPage)
    }
    const note = animeId == null
        ? t("The anime page shows once a title is in Continue watching.", "Die Anime-Seite erscheint, sobald ein Titel unter „Weiterschauen“ steht.")
        : t("Your own pages and list. Every change shows here at once.", "Deine echten Seiten mit deiner Liste. Änderungen siehst du hier sofort.")

    const switcher = <View accessibilityRole="radiogroup" accessibilityLabel={t("Page in the preview", "Seite in der Vorschau")}
        className={column ? "flex-row flex-wrap gap-1 rounded-ui bg-sm-surface-raised p-1" : "gap-1"}>
        {PREVIEW_PAGES.map(id => {
            const selected = id === shown
            const disabled = id === "anime" && animeId == null
            return <Pressable key={id} accessibilityRole="radio" accessibilityState={{ selected, disabled }} disabled={disabled}
                onPress={() => setPage(id)}
                className={cn("min-h-11 justify-center rounded-ui px-3 active:bg-sm-surface-control",
                    column && "grow items-center", selected ? "bg-sm-surface-control" : !column && "bg-sm-surface-raised", disabled && "opacity-40")}>
                <Text numberOfLines={1} className={cn("text-[15px]", selected && "font-semibold")}>{labels[id]}</Text>
            </Pressable>
        })}
    </View>

    const card = <View accessibilityLabel={t("Preview of the app", "Vorschau der App")}
        style={{ width: cardWidth, height: box.height, borderRadius: 14, overflow: "hidden", borderWidth: 1, borderColor: colors.smLine }}
        className="bg-background">
        {live && <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" focusable={false}
            style={{ position: "absolute", left: 0, top: 0, width: window.width, height: window.height,
                transform: [{ scale: box.scale }], transformOrigin: "0 0" }}>
            <PreviewFrame page={shown} animeId={animeId} />
        </View>}
    </View>

    return <SettingsGroup title={t("Preview", "Vorschau")}>
        {column
            ? <View className="gap-3">{switcher}{card}<Muted textBreakStrategy="simple" className="px-0.5 text-[13px] leading-[19px]">{note}</Muted></View>
            : <View className="flex-row gap-3">
                {card}
                <View className="min-w-0 flex-1 justify-between gap-3">
                    {switcher}
                    <Muted textBreakStrategy="simple" className="px-0.5 text-[13px] leading-[19px]">{note}</Muted>
                </View>
            </View>}
    </SettingsGroup>
}

const NO_OP = () => {}
const NO_PARAMS: Readonly<Record<string, string>> = {}

/** The main layout's frame around one real page (app/(main)/_layout.tsx): rail or bar/pill, the glass, the pill's scrim */
function PreviewFrame({ page, animeId }: { page: PreviewPage, animeId: number | null }) {
    const window = useWindowDimensions()
    // R22b: the page gets the window's own top inset (the status bar), as the real page under it
    const ownInsets = useSafeAreaInsets()
    const insets = React.useMemo(() => previewInsets(ownInsets, StatusBar.currentHeight), [ownInsets])
    const palette = usePalette()
    const colors = useThemeColors()
    const { rail, shortRail } = useTabletLayout()
    const items = useNavItems()
    const glass = useGlass()
    const navNew = useNavBarNew()
    const pill = !rail && navNew
    const glassBar = surfaceBlurs(glass.level, "bar") && !rail
    const liquidBar = !rail && surfaceLiquid(glass.level, "bar", Number(Platform.Version), liquidGlassSupported)
    const light = palette.mode === "light"
    const liquidHeight = useNavBarHeight() + insets.bottom
    const ground = rail ? accentGlow(TABLET_GROUND, undefined, palette) : undefined
    const blurTarget = React.useRef<React.ComponentRef<typeof View>>(null)
    const pathname = previewPathname(page)
    const value = React.useMemo<PagePreview>(() => ({ params: animeId != null ? { id: String(animeId) } : NO_PARAMS, pathname }), [animeId, pathname])
    const navProps = { items, pathname, menuOpen: false, onNavigate: NO_OP, onMenu: NO_OP }
    // A (R22b): the page mounts once the glass host has its size, as after a page switch (first frame empty otherwise)
    const [hostSized, setHostSized] = React.useState(false)
    return <SafeAreaInsetsContext.Provider value={insets}><PagePreviewContext.Provider value={value}>
        <View className="flex-1 flex-row bg-background" style={ground ? { backgroundImage: ground } : undefined}>
            {rail && <NavRail {...navProps} short={shortRail} floating={navNew} />}
            <BlurTargetView ref={glassBar ? blurTarget : undefined} style={{ flex: 1 }}>
                <LiquidGlassHost barHeight={liquidHeight} active={liquidBar} light={light}
                    readable={light ? LIQUID_READABLE.light : LIQUID_READABLE.dark}
                    pill={pill ? navPillGlass(insets.bottom, window.width) : undefined} style={{ flex: 1 }}
                    onLayout={event => setHostSized(event.nativeEvent.layout.height > 0)}>
                    {hostSized && (page === "home" ? <HomeScreen /> : page === "lists" ? <ListsPhone /> : <AnimeEntryPage />)}
                    {pill && <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: liquidHeight + 32,
                        backgroundImage: pillScrim(colors.background) }} />}
                </LiquidGlassHost>
            </BlurTargetView>
        </View>
        {!rail && <View pointerEvents="box-none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}>
            <NavBar {...navProps} blurTarget={glassBar ? blurTarget : undefined} liquid={liquidBar} pill={pill} compact={false} />
        </View>}
    </PagePreviewContext.Provider></SafeAreaInsetsContext.Provider>
}
