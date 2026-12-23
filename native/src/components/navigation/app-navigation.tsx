import { useIncognito, useSetAppSwitches } from "@/api/hooks/app-switches.hooks"
import { scrimIn, scrimOut } from "@/components/ui/core/animations"
import { useCloseOnBack } from "@/components/ui/core/back-handler"
import { GlidePill, GlideStandIn, pressGlide, useGlide } from "@/components/ui/core/glide"
import { cn } from "@/components/ui/core/styling"
import { beginPageLeave } from "@/components/ui/core/page-transition"
import { usePressScale } from "@/components/ui/core/press"
import { Text } from "@/components/ui/text/text"
import { appLanguageAtom, translate } from "@/lib/app-language"
import { MobileIcon, type MobileIconName } from "@/lib/mobile-icons"
import { MAX_NAV_ITEMS, navHighlight, originHighlight, menuTargets, navIcon, navItemLabel, navItemTabLabel, navLabel, type NavItem } from "@/lib/nav/nav-items"
import { menuPageAtom, moreBackdropInsets, moreSupportRow } from "@/lib/nav/more-panel"
import { useAllNavItems } from "@/lib/nav/nav-store"
import { openTab } from "@/lib/helpers/browser"
import Heart from "lucide-react-native/icons/heart"
import { MoreProfileHead } from "@/components/navigation/more-profile-head"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { updateDotOn } from "@/main/extensions/_lib/extension-updates"
import { useExtensionUpdateCount } from "@/main/extensions/_lib/use-extension-updates"
import { useUpdatesCount } from "@/lib/updates/use-updates"
import { pressTourTarget, TOUR_TARGETS, useTourTarget } from "@/main/_features/tour/tour-targets"
import { radii, sizes } from "@/lib/theme/tokens"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { accentShiftHex, type GlassSet, glassGradient, menuPanelBackground, menuRowHighlight, rgbaText } from "@/lib/theme/palette"
import { Image } from "expo-image"
import { useAtomValue, useSetAtom } from "jotai"
import { anilistAccountsOpenAtom } from "@/lib/anilist/anilist-accounts-app"
import { LIQUID_LABEL, liquidActiveLabel, sheetScrim } from "@/lib/theme/glass-rules"
import { GlassFill, type GlassBlurTargetRef, useGlass, useGlassCapsule } from "@/components/ui/glass/glass-surface"
import React from "react"
import { type LayoutChangeEvent, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native"
import Animated, { Easing, ReduceMotion, type SharedValue, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import { NAV_PILL, NAV_PILL_CAPSULE, NAV_PILL_COMPACT_SCALE, NAV_RAIL_FLOAT, NAV_RAIL_LABEL_MIN_SCALE, navPillFrame, navBarLabelRoom, navLabelSize, navPillLabelRoom, navPillLabels, navRailItemWidth, navRailLabelRoom } from "@/lib/nav/nav-pill"
import { DISTANCE, DRAWER_EASE, DURATION, LIQUID, MOTION_EASE_OUT, PHONE_EASE, SCALE, SHEET_EASE_IN, SHEET_EASE_OUT, type SheetMotion } from "@/lib/motion"
import { useSafeAreaInsets } from "react-native-safe-area-context"

/*
 * The bottom bar (phone) and the navigation rail (tablet) with the bar's Menu, rebuilt from UIBottomNav.kt and the rail
 * rules of app/tablet.css. Same entries in the same order as the old app; their labels are storage keys, only the shown
 * text follows the app language. The active pill glides from entry to entry (segment-glide, glide.tsx).
 */
export function useNavItems() {
    const all = useAllNavItems()
    return React.useMemo(() => all.filter(item => item.placement === "nav"), [all])
}

/** Height the bar takes at the bottom of a phone screen (without the system inset); 60dp in landscape on a phone */
export function useNavBarHeight() {
    const { width, height } = useWindowDimensions()
    return width > height && height <= 600 ? sizes.navBarLandscape : sizes.navBar
}

type NavProps = {
    items: NavItem[]
    pathname: string
    menuOpen: boolean
    onNavigate: (item: NavItem) => void
    onMenu: () => void
}

function NavEntry({ item, active, dense, rail, railHeight, onPress, onPressIn, onPressOut, onLayout, standIn, liquid, pill, shrink, growing, neutral, showLabel = true, labelSize }: {
    item: NavItem
    active: boolean
    dense: boolean
    rail: boolean
    railHeight: number
    onPress: () => void
    onPressIn?: () => void
    onPressOut?: () => void
    onLayout: (event: LayoutChangeEvent) => void
    /** the pill on this entry until the gliding one has its place (GlideStandIn) */
    standIn: React.ReactNode
    /** the liquid bar (level C): resting entries in the template's full colour with a soft glyph shadow (LIQUID_LABEL) */
    liquid?: boolean
    /** the New layout's pill (package 7): round entries; `shrink` (0 open, 1 shrunk) fades the label and centres the icon */
    pill?: boolean
    shrink?: SharedValue<number>
    /** 1 while the pill grows back to full width (Kritik 39: its labels wait for 60 % of the way) */
    growing?: SharedValue<number>
    /** the New rail (package 7b): the neutral capsule, so the active entry keeps the accent on icon and label only */
    neutral?: boolean
    /** the pill's overflow rule (navPillLabels): false shows the icon alone */
    showLabel?: boolean
    /** the bar's one label size in dp, the system's text size included (navLabelSize) */
    labelSize?: number
}) {
    const colors = useThemeColors()
    const iconShift = useAnimatedStyle(() => ({ transform: [{ translateY: showLabel ? (shrink?.value ?? 0) * PILL_ICON_SHIFT : 0 }] }))
    // shrinking, the label leaves at once; growing back (Kritik 39) the width comes first and the label only from 60 %
    // of the way (shrink 0.4 → 0), so no faint label stands beside the narrow pill
    const labelFade = useAnimatedStyle(() => {
        const s = shrink?.value ?? 0
        return { opacity: growing?.value ? Math.min(1, Math.max(0, (0.4 - s) / 0.4)) : 1 - Math.min(1, s * 1.6) }
    })
    const IconBox = pill ? Animated.View : View
    const lightMode = usePalette().mode === "light"
    // iOS 27: the active entry keeps the accent on its icon and label only, shifted as far as 4.5:1 on the neutral capsule needs
    const lqMode = LIQUID_LABEL[lightMode ? "light" : "dark"]
    const lq = liquid ? { color: active ? liquidActiveLabel(colors.navActive, lightMode) : lqMode.color, shadow: lqMode.shadow } : null
    // the pill without liquid glass: the same accent on the neutral capsule
    const pillActive = (pill || neutral) && !liquid && active ? liquidActiveLabel(colors.navActive, lightMode) : null
    const language = useAtomValue(appLanguageAtom)
    const label = navItemTabLabel(item, language)
    // the setup tour points at the Menu button
    const tourRef = useTourTarget(item.isMenu ? TOUR_TARGETS.menu : null)
    // extension updates: a dot on Extensions, or on Menu while Extensions is in the Menu (extension-updates.ts)
    const updates = useExtensionUpdateCount()
    const extensionsInBar = useNavItems().some(entry => entry.href === "/extensions")
    // new episodes/chapters (Updates): a dot on its bar entry, or on Menu while Updates is in the Menu
    const fresh = useUpdatesCount()
    const updatesInBar = useNavItems().some(entry => entry.href === "/updates")
    const dot = updateDotOn(item, updates, extensionsInBar) || (fresh > 0 && (item.href === "/updates" || (!!item.isMenu && !updatesInBar)))
    // incognito mode: a small mask on the Menu button, so it is not forgotten (the switch is in the Menu)
    const incognito = useIncognito() && !!item.isMenu
    return (
        <Pressable
            ref={tourRef}
            accessibilityRole={item.isMenu ? "button" : "tab"}
            accessibilityState={{ selected: active }}
            accessibilityLabel={[navItemLabel(item, language), dot ? translate(language, "updates available", "Updates verfügbar") : "", incognito ? translate(language, "incognito on", "Inkognito an") : ""].filter(Boolean).join(", ")}
            onPress={() => {
                if (item.isMenu) pressTourTarget(TOUR_TARGETS.menu)
                onPress()
            }}
            onPressIn={onPressIn}
            onPressOut={onPressOut}
            onLayout={onLayout}
            // UIBottomNav.kt's 4px item margin stays on the rail: entries 76dp apart (4rem + 2 × 4px + the rail's .25rem gap)
            style={rail ? { width: navRailItemWidth(!!neutral), height: railHeight, marginVertical: 4 }
                : pill ? { borderRadius: NAV_PILL_CAPSULE.radius } : undefined}
            // the active entry's pill is the gliding bubble under the entries (GlidePill)
            className={cn(
                "items-center justify-center",
                rail ? "rounded-rail gap-[3.5px]" : cn("my-1 min-h-12 flex-1", !pill && "rounded-nav"),
                !rail && (dense ? "mx-[0.5px] gap-[3.2px]" : "mx-px gap-[3.5px] px-px"),
                "active:bg-nav-item-pressed",
            )}
        >
            {standIn}
            {/* Classic keeps its plain View: the bar stays as it was */}
            <IconBox style={pill ? iconShift : undefined}>
                <MobileIcon
                    name={navIcon(item)}
                    size={dense && !rail ? sizes.navIconDense : sizes.navIcon}
                    color={lq ? lq.color : pillActive ?? (active ? colors.navActive : colors.navItem)}
                />
                {dot && !incognito && <View pointerEvents="none" className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-sm-accent" />}
                {incognito && (
                    <View pointerEvents="none" style={{ backgroundColor: colors.smAccent }}
                        className="absolute -right-2.5 -top-1.5 h-[17px] w-[17px] items-center justify-center rounded-full border border-black/40">
                        <MobileIcon name="incognito" size={11} color={colors.background} />
                    </View>
                )}
            </IconBox>
            {/* UIBottomNav.kt: one line, never an ellipsis. Android lays the label out a little wider than the WebView did, so a
                label that just fit there ("Meine Listen") shrinks by up to 12 % instead of ending in "Meine Lis…" */}
            {/* the wrapper only on the pill: around the bar's label it changed adjustsFontSizeToFit's room (Classic unchanged) */}
            {showLabel && wrapPill(pill, labelFade, <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                // the pill's label keeps NAV_PILL_CAPSULE.labelInset off the capsule's round corners, so it may shrink a little more
                minimumFontScale={pill ? NAV_PILL_CAPSULE.minFontScale : rail ? NAV_RAIL_LABEL_MIN_SCALE : 0.88}
                // Rest 6: a large system font let the label run out under the capsule, so it grows 10 % at most
                maxFontSizeMultiplier={pill ? 1.1 : undefined}
                allowFontScaling={labelSize === undefined}
                className={cn(
                    "font-semibold leading-[1.2]",
                    dense && !rail ? "text-[10px] tracking-[-0.1px]" : "text-[11px] tracking-[-0.22px]",
                    active ? "text-nav-active-label" : "text-nav-item",
                )}
                // readability stays local on the liquid glass: a soft shadow right behind each glyph, the swaths around it
                style={[labelSize !== undefined && { fontSize: labelSize, lineHeight: Math.ceil(labelSize * 1.2) },
                    // V3-1: the label never reaches the sides of its highlight
                    rail && { maxWidth: navRailLabelRoom(!!neutral) },
                    lq ? { color: lq.color, textShadowColor: lq.shadow, textShadowRadius: 5, textShadowOffset: { width: 0, height: 0.5 } } : pillActive ? { color: pillActive } : undefined]}
            >
                {label}
            </Text>)}
        </Pressable>
    )
}

/** How long a tapped pill entry stays lit without its route arriving (a navigation that did not happen) */
const TAPPED_HOLD_MS = 1500

/** Phone: the bar along the bottom edge */
const wrapPill = (pill: boolean | undefined, style: ReturnType<typeof useAnimatedStyle>, child: React.ReactNode) =>
    pill ? <Animated.View style={[{ paddingHorizontal: NAV_PILL_CAPSULE.labelInset }, style]}>{child}</Animated.View> : child

/** the icon's way down to the shrunk pill's middle once the label is gone (half the label's line and gap) */
const PILL_ICON_SHIFT = 7

/** Phone: the bar along the bottom edge (Classic), or the New layout's floating pill (package 7, iOS 27) */
export function NavBar({ items, pathname, menuOpen, onNavigate, onMenu, blurTarget, liquid, pill, compact }: NavProps & {
    /** glass level B (package 4b): the pages to blur behind the glass bar */
    blurTarget?: GlassBlurTargetRef
    /** glass level C (package 13a): the pages' layer draws the bar's glass (modules/liquid-glass), so no fill here */
    liquid?: boolean
    /** part "navigation-bar" New: the floating pill; `compact` while a page scrolls down (nav-pill.ts) */
    pill?: boolean
    compact?: boolean
}) {
    const glass = useGlass().on
    const shrink = useSharedValue(0)
    const growing = useSharedValue(0)
    const reduced = useMotionMode() === "reduced"
    React.useEffect(() => {
        // as the liquid glass' own shrink (LiquidGlassView SHRINK_MS, the same curve)
        growing.value = compact ? 0 : 1
        shrink.value = withTiming(compact ? 1 : 0, { duration: 300, easing: Easing.bezier(0.2, 0, 0, 1), reduceMotion: reduced ? ReduceMotion.Always : ReduceMotion.System })
    }, [compact, shrink, growing, reduced])
    const pillScale = useAnimatedStyle(() => ({ transform: [{ scale: 1 - shrink.value * (1 - NAV_PILL_COMPACT_SCALE) }] }))
    // the liquid bar's active entry: iOS 27's neutral capsule (LIQUID_CAPSULE), the accent only on icon and label
    const lightMode = usePalette().mode === "light"
    // the pill with glass off: iOS 27's neutral capsule as a plain film; R7b (Kritik 7): Classic on Tinted/Blur glass the
    // same neutral capsule, no gold gradient (glass off: null, the 4.5 bar)
    const capsule = useGlassCapsule({ neutral: lightMode ? "light" : "dark" })
        ?? (pill ? { backgroundColor: lightMode ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.1)" } : null)
    const insets = useSafeAreaInsets()
    const barHeight = useNavBarHeight()
    const dense = items.length >= MAX_NAV_ITEMS
    // one entry lit (4.2.0 E): the open More with a pill of its own, else the page's entry with the gliding pill
    // Kritik 14: the pill lights the tapped entry at once and the page follows a frame later (tapPill); until the route
    // gets there the tapped entry stays lit, so no in-between route puts the capsule on a wrong tab
    const [tapped, setTapped] = React.useState<string | null>(null)
    const pageLit = useOriginLit(menuOpen, !!pill, items, pathname)
    const lit = tapped && !menuOpen ? tapped : pageLit
    // the route got there
    if (tapped && pageLit === tapped) setTapped(null)
    React.useEffect(() => {
        if (!tapped) return
        const timer = setTimeout(() => setTapped(null), TAPPED_HOLD_MS)
        return () => clearTimeout(timer)
    }, [tapped, pageLit])
    // R6c: the pill (every glass level) and the glass bar glide their capsule to More and back; Classic without glass
    // keeps More's own static pill (unchanged)
    const glideMore = !!pill || glass
    const glide = useGlide(menuOpen && !glideMore ? null : lit)
    const liquidMotion = useMotionMode() === "liquid"
    const tapPill = (item: NavItem) => {
        if (item.isMenu) return onMenu()
        if (item.id === lit) return onNavigate(item)
        setTapped(item.id)
        glide.select(item.id)
        // the page in front starts its fade on the UI thread now, the next one fades in over it once built (page-transition.tsx);
        // the entry of the page in front (tapped while More is open) only closes the panel, so nothing leaves
        if (item.href !== pathname) beginPageLeave()
        // the capsule's spring starts on the UI thread now and runs while the JS thread builds the page (a few hundred
        // ms); deferring the navigation a frame made the page come ~100 ms later (S22), so it starts in this tap too
        onNavigate(item)
    }
    // the pill's capsule: a rounded box, not a circle, so the active label stays inside it (NAV_PILL_CAPSULE)
    const round = pill ? undefined : "rounded-nav"
    const capsuleStyle = pill ? [capsule, { borderRadius: NAV_PILL_CAPSULE.radius }] : capsule
    // the pill's frame (centred, at most 480 dp in landscape) and its overflow rule: only the active label when crowded
    const { width: windowWidth, fontScale } = useWindowDimensions()
    const frame = navPillFrame(windowWidth)
    const language = useAtomValue(appLanguageAtom)
    const names = items.map(item => navItemTabLabel(item, language))
    const labels = pill ? navPillLabels(names, items.findIndex(item => item.id === lit), frame.width) : null
    // H2-7: every name of the bar in the size its widest one needs (the pill's grow 10 % at most, Rest 6)
    const labelSize = navLabelSize(labels ? names.filter((_, i) => labels[i]) : names,
        pill ? navPillLabelRoom(items.length, frame.width) : navBarLabelRoom(items.length, windowWidth, dense), dense ? 10 : 11, pill ? Math.min(fontScale, 1.1) : fontScale)
    const entries = items.map((item, i) => (
        <NavEntry
            key={item.id}
            item={item}
            dense={dense}
            rail={false}
            liquid={liquid}
            pill={pill}
            shrink={pill ? shrink : undefined}
            growing={pill ? growing : undefined}
            showLabel={labels ? labels[i] : true}
            labelSize={labelSize}
            railHeight={0}
            // the one lit entry (navHighlight): More while its panel is open, else the page's entry
            active={item.id === lit}
            onPress={() => pill ? tapPill(item) : item.isMenu ? onMenu() : onNavigate(item)}
            onPressIn={pill && liquidMotion && item.id === lit ? () => pressGlide(glide, true) : undefined}
            onPressOut={pill && liquidMotion ? () => pressGlide(glide, false) : undefined}
            onLayout={glide.onOptionLayout(item.id)}
            standIn={<GlideStandIn glide={glide} optionKey={item.id} style={capsuleStyle} className={cn(round, !capsule && "bg-nav-active-bg")} />}
        />
    ))
    if (pill) {
        return (
            <Animated.View
                accessibilityRole="tablist"
                // iOS 27's floating tab bar: 12 dp from the sides (centred, 480 dp at most), 8 dp over the safe bottom; it shrinks around its bottom centre
                style={[{ position: "absolute", left: frame.left, width: frame.width, bottom: insets.bottom + NAV_PILL.gap, height: NAV_PILL.height,
                    borderRadius: NAV_PILL.radius, transformOrigin: "bottom" },
                    // glass off (Kritik 1): fully opaque, iOS 27's #1C1C1E dark and white light
                    !glass && { backgroundColor: lightMode ? "#FFFFFF" : "#1C1C1E", boxShadow: lightMode ? "0 6px 18px rgba(0,0,0,0.14)" : "0 6px 18px rgba(0,0,0,0.36)" }, pillScale]}
                className={cn("px-1", !glass && "border border-nav-line")}
            >
                {/* the liquid glass draws the pill in the pages' layer (LiquidGlassView); level A/B fill it here */}
                {glass && !liquid && <GlassFill blurTarget={blurTarget} shape={{ borderRadius: NAV_PILL.radius }} />}
                <View className="flex-1 flex-row items-stretch">
                    <GlidePill glide={glide} className={cn(round, !capsule && "bg-nav-active-bg")} style={capsuleStyle} />
                    {entries}
                </View>
            </Animated.View>
        )
    }
    return (
        <View
            accessibilityRole="tablist"
            style={{ height: barHeight + insets.bottom, paddingBottom: insets.bottom }}
            className={cn("absolute bottom-0 left-0 right-0", !glass && "border-t border-nav-line bg-nav-bar", dense ? "px-1.5" : "px-1")}
        >
            {/* glass (package 4b): the full-width bar of template V3, blurred from level B; no outer shadow at the screen edge */}
            {!liquid && <GlassFill blurTarget={blurTarget} flat />}
            {/* without the bar's border: the pill and the entries' boxes count from the same corner (glide.tsx) */}
            <View className="flex-1 flex-row items-stretch">
                <GlidePill glide={glide} className={capsule ? "rounded-nav" : "rounded-nav bg-nav-active-bg"} style={capsule} />
                {items.map(item => (
                    <NavEntry
                        key={item.id}
                        item={item}
                        dense={dense}
                        rail={false}
                        liquid={liquid}
                        neutral={!!capsule}
                        labelSize={labelSize}
                        railHeight={0}
                        // the one lit entry (navHighlight): More while its panel is open, else the page's entry
                        active={item.id === lit}
                        onPress={() => item.isMenu ? onMenu() : onNavigate(item)}
                        onLayout={glide.onOptionLayout(item.id)}
                        standIn={item.isMenu && !glideMore
                            ? menuOpen && <View pointerEvents="none" style={capsule} className={capsule ? "absolute inset-0 rounded-nav" : "absolute inset-0 rounded-nav bg-nav-active-bg"} />
                            : <GlideStandIn glide={glide} optionKey={item.id} style={capsule} className={capsule ? "rounded-nav" : "rounded-nav bg-nav-active-bg"} />}
                    />
                ))}
            </View>
        </View>
    )
}

/**
 * Tablet (≥600dp window on a tablet screen): the rail down the left edge, the app's mark on top. `floating` (part
 * "navigation-bar" New, package 7b) sets it as iOS 27's sidebar: a panel 8 dp in from the edges with round corners, its
 * own ring and shadow, the active entry on the neutral capsule with the accent on icon and label only. Glass stays level A
 * here (tint, no blur, no liquid lens): the rail lies beside the pages, a blur behind it shows nothing and cost the tablet
 * +1.4 pp janky frames in package 0 (glass-rules BLUR_SURFACES / LIQUID_SURFACES `rail: false`).
 */
/**
 * Kritik 20: an anime's (staff's, studio's) page has no entry of its own; with `keep` (the New pill and rail, as iOS 27)
 * the entry of the tab it was opened from stays lit, else none
 */
function useOriginLit(menuOpen: boolean, keep: boolean, items: NavItem[], pathname: string, rail = false): string | null {
    const [origin, setOrigin] = React.useState<string | null>(null)
    const menuPage = useAtomValue(menuPageAtom)
    const lit = originHighlight(items, pathname, menuOpen, origin, menuPage, keep, rail)
    if (lit && !menuOpen && lit !== origin) setOrigin(lit)
    return lit
}

export function NavRail({ items, pathname, menuOpen, onNavigate, onMenu, short, floating }: NavProps & { short: boolean, floating?: boolean }) {
    const insets = useSafeAreaInsets()
    // one entry lit, as in the bar: the open More (its own pill, below), else the page's entry with the gliding pill
    // PL4 6 (replaces R7a): the rail lights the page's own entry, More on a More page, none on an anime page
    const lit = useOriginLit(menuOpen, !!floating, items, pathname, true)
    const glass = useGlass().on
    // R6c: as the bar, the New rail and the glass rail glide their capsule to More and back
    const glideMore = !!floating || glass
    const glide = useGlide(menuOpen && !glideMore ? null : lit)
    const lightMode = usePalette().mode === "light"
    // floating: iOS 27's neutral capsule, with glass off as a plain film (as the pill); Classic on glass the same lightened
    // glass (as Kritik 31), the tinted gradient capsule hardly showed on the rail's tint (glass off: unchanged, null)
    const capsule = useGlassCapsule({ neutral: lightMode ? "light" : "dark" })
        ?? (floating ? { backgroundColor: lightMode ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.1)" } : null)
    const inset = floating ? NAV_RAIL_FLOAT.inset : 0
    // V3-1: as in the bar, every name in the size the widest one needs
    const { fontScale } = useWindowDimensions()
    const language = useAtomValue(appLanguageAtom)
    const labelSize = navLabelSize(items.map(item => navItemTabLabel(item, language)), navRailLabelRoom(!!floating), 11, fontScale)
    const entries = (
        <>
            <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{
                    alignItems: "center",
                    gap: 4,
                    // floating: the panel starts `inset` lower, the entries stay where they were
                    paddingTop: (floating ? 0 : insets.top) + (short ? 8 : sizes.tabletRailTopPadding - inset),
                    paddingBottom: (floating ? 0 : insets.bottom) + 80 - inset,
                }}
            >
                <GlidePill glide={glide} className={capsule ? "rounded-rail" : "rounded-rail bg-nav-active-bg"} style={capsule} />
                {items.map(item => (
                    <NavEntry
                        key={item.id}
                        item={item}
                        dense={false}
                        rail
                        neutral={floating}
                        labelSize={labelSize}
                        railHeight={short ? sizes.tabletRailItemHeightShort : sizes.tabletRailItemHeight}
                        // the one lit entry (navHighlight): More while its panel is open, else the page's entry
                        active={item.id === lit}
                        onPress={() => {
                            // New's floating sidebar (Kritik 14): the page in front starts its fade with the tap
                            if (floating && !item.isMenu && item.id !== lit && item.href !== pathname) beginPageLeave()
                            if (item.isMenu) onMenu()
                            else onNavigate(item)
                        }}
                        onLayout={glide.onOptionLayout(item.id)}
                        standIn={item.isMenu && !glideMore
                            ? menuOpen && <View pointerEvents="none" style={capsule} className={capsule ? "absolute inset-0 rounded-rail" : "absolute inset-0 rounded-rail bg-nav-active-bg"} />
                            : <GlideStandIn glide={glide} optionKey={item.id} style={capsule} className={capsule ? "rounded-rail" : "rounded-rail bg-nav-active-bg"} />}
                    />
                ))}
            </ScrollView>
            {!short && (
                <Image
                    source={require("../../../assets/images/seanime-logo.png")}
                    accessibilityLabel="Seanime Mobile"
                    style={{ position: "absolute", top: (floating ? 0 : insets.top) + 20 - inset, left: (sizes.tabletRail - 2 * inset - sizes.tabletRailMark) / 2, width: sizes.tabletRailMark, height: sizes.tabletRailMark, borderRadius: 12 }}
                    contentFit="cover"
                />
            )}
        </>
    )
    if (floating) {
        // the same 88 dp column beside the pages; the panel inside it 8 dp from the edge, top and bottom (80 dp wide)
        return (
            <View accessibilityRole="tablist" style={{ width: sizes.tabletRail, paddingLeft: inset, paddingRight: inset, paddingTop: insets.top + inset, paddingBottom: insets.bottom + inset }}>
                <View
                    style={[{ flex: 1, borderRadius: NAV_RAIL_FLOAT.radius }, !glass && { boxShadow: lightMode ? "0 6px 18px rgba(0,0,0,0.14)" : "0 6px 18px rgba(0,0,0,0.36)" }]}
                >
                    {/* glass off: fill and ring as their own rounded layer (on the shadowed view Android drew them with square corners) */}
                    {glass
                        ? <GlassFill surface="rail" shape={{ borderRadius: NAV_RAIL_FLOAT.radius }} />
                        // glass off (Kritik 1, as the pill): fully opaque, iOS 27's #1C1C1E dark and white light
                        : <View pointerEvents="none" style={{ borderRadius: NAV_RAIL_FLOAT.radius, backgroundColor: lightMode ? "#FFFFFF" : "#1C1C1E" }} className="absolute inset-0 border border-nav-line" />}
                    {entries}
                </View>
            </View>
        )
    }
    return (
        <View
            accessibilityRole="tablist"
            style={{ width: sizes.tabletRail }}
            className={glass ? undefined : "border-r border-nav-rail-line"}
        >
            {/* glass (package 4b): level A, the rail is not blurred */}
            <GlassFill flat />
            {entries}
        </View>
    )
}

function MenuRow({ label, icon, current, first, tourTarget, onPress, count, countLabel, state }: {
    label: string
    icon: React.ComponentProps<typeof MobileIcon>["name"]
    current: boolean
    first: boolean
    /** a switch row (incognito mode): its state as a small "On"/"Off" at the row's end */
    state?: { on: boolean, label: string }
    /** a count at the row's end (Extensions: updates) and how it is read out */
    count?: number
    countLabel?: string
    /** the setup tour points at this row (Extensions) */
    tourTarget?: string
    onPress: () => void
}) {
    const { animatedStyle, pressIn, pressOut } = usePressScale(0.975, true)
    const tourRef = useTourTarget(tourTarget ?? null)
    const palette = usePalette()
    const highlight = menuRowHighlight(palette)
    // glass on: the rows a step lower, so the whole panel fits without scrolling (4b rest)
    const compact = useGlass().on
    const light = palette.mode === "light"
    const colors = useThemeColors()
    return (
        <Animated.View style={animatedStyle}>
            {!first && !current && <View pointerEvents="none" className={cn("absolute left-16 right-3 top-0 h-px", light ? "bg-black/5" : "bg-white/5")} />}
            <Pressable
                ref={tourRef}
                accessibilityRole={state ? "switch" : "button"}
                accessibilityState={state ? { checked: state.on } : { selected: current }}
                accessibilityLabel={count ? `${label}, ${countLabel ?? count}` : undefined}
                onPress={() => {
                    if (tourTarget) pressTourTarget(tourTarget)
                    onPress()
                }}
                onPressIn={pressIn}
                onPressOut={pressOut}
                style={current ? { backgroundImage: highlight.row } : undefined}
                className={cn(compact ? "min-h-12" : "min-h-14", "flex-row items-center gap-3.5 rounded-[16px] pl-2.5 pr-3 active:bg-subtle-highlight")}
            >
                <View
                    style={current ? {
                        backgroundImage: highlight.tile,
                        boxShadow: highlight.glow,
                        borderColor: highlight.border,
                    } : undefined}
                    className={cn("h-[38px] w-[38px] items-center justify-center rounded-[12px] border",
                        !current && "border-nav-line bg-subtle")}
                >
                    <MobileIcon name={icon} size={22} color={current ? "#ffffff" : light ? colors.smTextMuted : "rgba(255,255,255,0.78)"} />
                </View>
                <Text
                    numberOfLines={2}
                    className={cn("flex-1 text-[15.2px] tracking-[0.15px]", current ? "font-semibold" : light ? "font-medium text-sm-text" : "font-medium text-white/92")}
                    style={current ? { color: light ? colors.smAccent : accentShiftHex([237, 233, 254], palette) } : undefined}
                >
                    {label}
                </Text>
                {!!count && (
                    <View className="h-6 min-w-6 items-center justify-center rounded-full bg-sm-accent-soft px-2">
                        <Text className="text-[13px] font-semibold text-sm-accent" style={{ fontVariant: ["tabular-nums"] }}>{count}</Text>
                    </View>
                )}
                {!!state && (
                    <View className={cn("h-6 items-center justify-center rounded-full px-2.5", state.on ? "bg-sm-accent-soft" : "bg-subtle")}>
                        <Text className={cn("text-[12.5px] font-semibold", state.on ? "text-sm-accent" : light ? "text-sm-text-muted" : "text-white/60")}>{state.label}</Text>
                    </View>
                )}
            </Pressable>
        </Animated.View>
    )
}

/**
 * The last row of More (moreSupportRow): smaller and dimmer than the entries above it, a heart without its tile, the label
 * on the same line as theirs; opens Ko-fi outside the app.
 */
function SupportRow({ label, onPress }: { label: string, onPress: () => void }) {
    const { animatedStyle, pressIn, pressOut } = usePressScale(0.975, true)
    const light = usePalette().mode === "light"
    const colors = useThemeColors()
    return (
        <Animated.View style={animatedStyle}>
            <View pointerEvents="none" className={cn("absolute left-16 right-3 top-0 h-px", light ? "bg-black/5" : "bg-white/5")} />
            <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={onPress} onPressIn={pressIn} onPressOut={pressOut}
                className="min-h-12 flex-row items-center gap-3.5 rounded-[16px] pl-2.5 pr-3 active:bg-subtle-highlight">
                <View className="w-[38px] items-center">
                    <Heart size={17} strokeWidth={1.8} color={light ? colors.muted : "rgba(255,255,255,0.5)"} />
                </View>
                <Text numberOfLines={1} className={cn("flex-1 text-[13.5px] font-medium", light ? "text-sm-text-muted" : "text-white/60")}>{label}</Text>
            </Pressable>
        </Animated.View>
    )
}

/**
 * More (the old Menu, renamed in 4.2.0): the panel that unfolds above the bar (phone) or beside the rail (tablet). On top
 * the profile head, then the destinations that are not in the bar (Search among them in the default bar). It lists only
 * screens that exist (MENU_ENTRIES.ready). Back or a tap outside closes it.
 */
/** A menu row that runs an action instead of opening a page (the sidebar's buttons, e.g. "Sign in") */
export type NavMenuAction = { id: string, label: string, icon: MobileIconName, onPress: () => void }

/** The panel's unfold and fold, as menuIn/menuOut (animations.ts) did on mount and unmount */
const MENU_OUT_MS = 160
/** the sheet's rows start at this share of its progress, so the liquid glass (it leads, LiquidGlassView GLASS_LEAD) is under them first and still under them as they go */
const SHEET_ROWS_LAG = 0.12
/** leaving, the rows reach 0 at this share of the progress (the glass stays full down to 0.35) */
const SHEET_ROWS_OUT_END = 0.5
const MENU_PREBUILD_MS = 2500
const MENU_RISE = DISTANCE.menuRise
const MENU_ENTER_SCALE = SCALE.menuEnter
const menuEase = { tablet: Easing.bezier(...DRAWER_EASE), phone: Easing.bezier(...PHONE_EASE), out: Easing.bezier(...MOTION_EASE_OUT),
    sheetIn: Easing.bezier(...SHEET_EASE_IN), sheetOut: Easing.bezier(...SHEET_EASE_OUT) }

/** `sheet` (part "more" New): grows from the More button and leaves as a whole (sheetMotion), the glass in step */
export function useMenuPanelMotion(open: boolean, rail: boolean, sheet?: SheetMotion) {
    // built once the app has settled (or at the first open), then only shown and hidden
    const [built, setBuilt] = React.useState(open)
    if (open && !built) setBuilt(true)
    React.useEffect(() => {
        const timer = setTimeout(() => setBuilt(true), MENU_PREBUILD_MS)
        return () => clearTimeout(timer)
    }, [])
    const shown = useSharedValue(open ? 1 : 0)
    const motion = useMotionMode()
    const leaving = useSharedValue(false)
    const scrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null)
    // the state the last move ended in; while it differs from `open` the panel moves (and is one GPU layer)
    const [settled, setSettled] = React.useState(open)
    React.useEffect(() => {
        const curveMs = sheet ? (open ? sheet.inMs : sheet.outMs) : open ? (rail ? DURATION.menuInTablet : DURATION.menuInPhone) : MENU_OUT_MS
        // Liquid (package 6): the panel opens on a spring; Reduced (the app's setting too) at once
        const spring = !sheet && motion === "liquid" && open
        const ms = spring ? LIQUID.panel.duration : curveMs
        // every open starts at the profile head, as the panel built anew did
        if (open) scrollRef.current?.scrollTo({ y: 0, animated: false })
        leaving.value = !open
        const reduceMotion = motion === "reduced" ? ReduceMotion.Always : ReduceMotion.System
        // the sheet keeps its short fade under Reduced (sheetMotion), so the glass drawn natively fades with it
        shown.value = sheet
            ? withTiming(open ? 1 : 0, { duration: ms, easing: open ? menuEase.sheetIn : menuEase.sheetOut, reduceMotion: ReduceMotion.Never })
            : spring
            ? withSpring(1, { ...LIQUID.panel, reduceMotion })
            : withTiming(open ? 1 : 0, { duration: ms, easing: open ? (rail ? menuEase.tablet : menuEase.phone) : menuEase.out, reduceMotion })
        const timer = setTimeout(() => setSettled(open), ms + 32)
        return () => clearTimeout(timer)
    }, [open, rail, shown, leaving, motion, sheet])
    const sheetIn = sheet?.scaleIn ?? 1
    const sheetOut = sheet?.scaleOut ?? 1
    const panelMotion = useAnimatedStyle(() => {
        const rest = 1 - shown.value
        if (sheet) return {
            // leaving, the rows are gone by half way, while the glass (GLASS_OUT_HOLD) still stands full: no ghost text
            opacity: leaving.value
                ? Math.min(1, Math.max(0, (shown.value - SHEET_ROWS_OUT_END) / (1 - SHEET_ROWS_OUT_END)))
                : Math.min(1, Math.max(0, (shown.value - SHEET_ROWS_LAG) / (1 - SHEET_ROWS_LAG))),
            transform: [{ scale: leaving.value ? 1 - (1 - sheetOut) * rest : 1 - (1 - sheetIn) * rest }],
        }
        return {
            opacity: shown.value,
            transform: leaving.value
                ? [{ translateY: 8 * rest }, { scale: 1 - 0.02 * rest }]
                : [{ translateY: MENU_RISE * rest }, { scale: 1 - (1 - MENU_ENTER_SCALE) * rest }],
        }
    })
    // the layer is let go only once the panel stands open: kept while it is closed, it is there before the open's first frame
    // (allocated at the prebuild, not on the tap: 4.4.0 S22 atrace, allocateImageMemory 16 ms in the open's first frame)
    return { scrollRef, panelMotion, built, layer: !open || open !== settled, shown }
}

/** One carrier of the More panel while glass is on (level 2: its own tint, hairline and top line); off only its rows */
function MenuGroup({ glass, first, liquid, light, children }: { glass: GlassSet | null, first?: boolean, liquid?: boolean, light?: boolean, children: React.ReactNode }) {
    if (!glass) return <>{children}</>
    // liquid panel: each group a glass of its own over the swaths, template lg.css .cls.g .lt2 (tint at about half strength
    // so the panel's swaths show through, as on the template) with its rim (255,242,220,.46) at the top
    if (liquid) return (
        <View style={{
            marginTop: first ? 0 : 6, padding: 2, borderRadius: 18, borderCurve: "continuous", overflow: "hidden",
            experimental_backgroundImage: light
                ? "linear-gradient(180deg, rgba(255,255,255,0.42), rgba(246,247,250,0.30))"
                : "linear-gradient(180deg, rgba(78,72,62,0.30), rgba(40,37,32,0.40))",
            borderWidth: 1, borderColor: light ? "rgba(255,255,255,0.85)" : "rgba(236,240,248,0.34)",
            boxShadow: light ? "inset 0px 1px 0px rgba(255,255,255,0.95)" : "inset 0px 1.5px 0px rgba(255,242,220,0.46)",
        }}>
            {children}
        </View>
    )
    const c = glass.carrier
    return (
        <View style={{
            marginTop: first ? 0 : 6, padding: 2, borderRadius: 18, borderCurve: "continuous", overflow: "hidden",
            experimental_backgroundImage: glassGradient(c.tintA), boxShadow: c.shadow,
            borderWidth: StyleSheet.hairlineWidth, borderColor: rgbaText(glass.small.hairline),
        }}>
            {children}
        </View>
    )
}

/**
 * More's entries for both layouts (Classic panel, New sheet): the bar entries given back to More (Customize navigation) and
 * the ready screens that are not in the bar, with their counts (Extensions: updates, Updates: new episodes/chapters)
 */
export function useMoreEntries(barItems: NavItem[]) {
    const language = useAtomValue(appLanguageAtom)
    const updates = useExtensionUpdateCount()
    const fresh = useUpdatesCount()
    const allItems = useAllNavItems()
    // Manga only while it is on (Settings › More › Manga), as in the web sidebar
    const librarySettings = useServerStatus()?.settings?.library
    const mangaEnabled = !!librarySettings?.enableManga
    // Scan summaries only once a library folder is set, as in the web sidebar
    const hasLibrary = !!librarySettings?.libraryPath
    const entries = menuTargets(allItems).filter(e => !barItems.some(b => b.href === e.href)
        && (mangaEnabled || e.href !== "/manga")
        && (hasLibrary || e.href !== "/scan-summaries"))
    const count = (href: string | null) => href === "/extensions" ? updates : href === "/updates" ? fresh : undefined
    const countLabel = (href: string | null) => href === "/updates" ? translate(language, `${fresh} new`, `${fresh} neu`)
        : updates === 1 ? translate(language, "1 update available", "1 Update verfügbar")
            : translate(language, `${updates} updates available`, `${updates} Updates verfügbar`)
    return { entries, count, countLabel, language }
}

/** The props More takes in both layouts (Classic panel NavMenu, New sheet MoreSheet) */
export type MoreMenuProps = {
    open: boolean
    onClose: () => void
    pathname: string
    onOpen: (href: string) => void
    /** AniList's sign-in; since 4.6.0 the profile head opens the AniList accounts sheet instead, which has its own sign-in */
    onSignIn: () => void
    rail: boolean
    barItems: NavItem[]
    actions?: NavMenuAction[]
    /** above the entries: the app update panel (`#__seanime_update_menu_host`) */
    header?: React.ReactNode
    /** glass level C (package 13c): the pages' layer draws the panel's glass (modules/liquid-glass), so no fill here */
    liquid?: boolean
    /** the panel's frame for that glass: x, y, width, height, corner radius in dp */
    onLiquidRect?: (rect: number[]) => void
}

export function NavMenu({ open, onClose, pathname, onOpen, rail, barItems, actions = [], header, liquid, onLiquidRect }: MoreMenuProps) {
    const insets = useSafeAreaInsets()
    const barHeight = useNavBarHeight()
    const { height, width } = useWindowDimensions()
    const { entries, count, countLabel, language } = useMoreEntries(barItems)
    const incognito = useIncognito()
    const openAccounts = useSetAtom(anilistAccountsOpenAtom)
    const { mutate: setSwitches } = useSetAppSwitches()
    useCloseOnBack(open, onClose)
    const navPalette = usePalette()
    const panelBackground = menuPanelBackground(navPalette)
    // glass (package 4b): the panel is level A glass (no blur behind a menu); the rail's dimmer the glass scrim
    const glass = useGlass()
    const railScrim = sheetScrim(glass.on ? "a" : "off", glass.set.scrim, navPalette.mode === "light")
    const navColors = useThemeColors()
    const { scrollRef, panelMotion, built, layer } = useMenuPanelMotion(open, rail)
    if (!built) return null

    // Bar entries given back to the Menu (Customize navigation) and the ready screens that are not in the bar
    const support = moreSupportRow((en, de) => translate(language, en, de))
    // glass on: the panel's rows in three carriers as in the template (account and version, the pages, the tools)
    const isTail = (href: string) => href === "/extensions" || href === "/settings"
    const mainEntries = glass.on ? entries.filter(e => !isTail(e.href)) : entries
    const tailEntries = glass.on ? entries.filter(e => isTail(e.href)) : []
    const renderEntry = (entry: typeof entries[number], first: boolean) => (
        <MenuRow
            key={entry.id}
            label={navLabel(entry.label, language)}
            icon={entry.icon}
            first={first}
            current={pathname === entry.href}
            tourTarget={entry.href === "/extensions" ? TOUR_TARGETS.menuExtensions : undefined}
            count={count(entry.href)}
            countLabel={countLabel(entry.href)}
            onPress={() => onOpen(entry.href)}
        />
    )
    const panelStyle = rail
        ? { left: sizes.tabletRail + 12, bottom: insets.bottom + 16, width: Math.min(352, width - sizes.tabletRail - 24), maxHeight: height - insets.top - insets.bottom - 32, transformOrigin: "0% 100%" }
        // R7b (N2): on glass the groups' gaps make the panel taller, so it may reach up to 12 dp under the status bar
        : { left: 8, right: 8, bottom: insets.bottom + barHeight + 12, maxHeight: height - insets.top - insets.bottom - (glass.on ? barHeight + 24 : 144), transformOrigin: "50% 100%" }

    return (
        <View pointerEvents={open ? "box-none" : "none"} style={StyleSheet.absoluteFill}>
            {/* next to the rail the panel floats over the page: the page dims as under the sheets (sheet.tsx bg-black/80, the
                rail stays lit); the phone's panel keeps its undimmed page */}
            {/* the catcher leaves the rail/bar free: a tap on an entry there closes the panel and opens the page in one go */}
            {open && <Pressable accessibilityRole="button" accessibilityLabel={translate(language, "Close", "Schließen")} onPress={onClose}
                style={{ position: "absolute", ...moreBackdropInsets(rail, sizes.tabletRail, barHeight, insets.bottom) }}>
                {rail && <Animated.View pointerEvents="none" entering={scrimIn} exiting={scrimOut}
                    style={[StyleSheet.absoluteFill, railScrim.color ? { backgroundColor: railScrim.color } : null]} className={railScrim.className} />}
            </Pressable>}
            {/* The panel stays built once opened and only fades out: building every row anew on each open cost the S22
                11 % late frames (framestats 26.11.). Hidden it takes no touches and is left out for screen readers. */}
            <Animated.View
                accessibilityElementsHidden={!open}
                importantForAccessibility={open ? "auto" : "no-hide-descendants"}
                // The panel fades and scales as one GPU layer: without it Android drew all rows into a fresh offscreen
                // buffer for every frame of the fade (S22 framestats 09.11.: GPU 9–11 ms a frame, half the frames late);
                // not while it stands open, so a press on a row does not redraw the whole layer
                renderToHardwareTextureAndroid={layer}
                onLayout={liquid && onLiquidRect ? e => {
                    const f = e.nativeEvent.layout
                    onLiquidRect([f.x, f.y, f.width, f.height, radii.menu])
                } : undefined}
                style={[panelStyle, panelMotion, {
                    position: "absolute",
                    // The old panel was a blurred glass (backdrop-filter); without a blur the same colours are made
                    // nearly opaque so the page under it does not show through (at .97/.98 its text still read through)
                    backgroundImage: glass.on ? undefined : panelBackground,
                    // A native elevation shadow instead of two blurred box shadows (drawn again on every frame of the
                    // scale/fade in; a box shadow would also be cut off by the layer below); lifted a step higher so the
                    // panel separates from the page by its shadow, the outline only a hairline that traces the corners
                    elevation: liquid ? 0 : 24,
                    shadowColor: navPalette.mode === "light" ? navColors.smShadowStrong : "#000",
                    borderWidth: glass.on ? 0 : StyleSheet.hairlineWidth,
                    borderCurve: "continuous",
                }]}
                // the clip keeps rows and the scroll edge inside the rounded corners
                className="overflow-hidden rounded-menu border-menu-border p-2"
            >
                {!liquid && <GlassFill surface="morePanel" blurOn={open && !layer} shape={{ borderRadius: radii.menu }} flat />}
                <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} bounces={false}>
                    {/* who is signed in (AniList, the Seanime account); opens Settings › Account, without AniList its sign-in */}
                    {/* 4.6.0: the head opens the AniList accounts (switch, add, sign out; anilist-accounts-sheet.tsx) */}
                    <MenuGroup glass={glass.on ? glass.set : null} liquid={liquid} light={navPalette.mode === "light"} first>
                        <MoreProfileHead onPress={() => {
                            onClose()
                            openAccounts(true)
                        }} />
                        {/* the flat list parts the update line from the rows with a line; a glass group is a card with its own edge */}
                        {!!header && <View className={glass.on ? undefined : "mb-1.5 border-b border-sm-line"}>{header}</View>}
                    </MenuGroup>
                    <MenuGroup glass={glass.on ? glass.set : null} liquid={liquid} light={navPalette.mode === "light"}>
                    {/* the quick switch: stays open on a tap, so the change is seen */}
                    <MenuRow
                        label={translate(language, "Incognito mode", "Inkognito-Modus")}
                        icon="incognito"
                        first
                        current={incognito}
                        state={{ on: incognito, label: incognito ? translate(language, "On", "An") : translate(language, "Off", "Aus") }}
                        onPress={() => setSwitches({ incognitoMode: !incognito })}
                    />
                    </MenuGroup>
                    {/* glass on: incognito is a carrier of its own, the pages follow in the next one (template vorlage3 mehr) */}
                    <MenuGroup glass={glass.on ? glass.set : null} liquid={liquid} light={navPalette.mode === "light"}>
                    {mainEntries.map((entry, i) => renderEntry(entry, glass.on && i === 0))}
                    </MenuGroup>
                    <MenuGroup glass={glass.on ? glass.set : null} liquid={liquid} light={navPalette.mode === "light"}>
                    {tailEntries.map((entry, i) => renderEntry(entry, glass.on && i === 0))}
                    {actions.map((action, i) => (
                        <MenuRow
                            key={action.id}
                            label={navLabel(action.label, language)}
                            icon={action.icon}
                            first={glass.on && tailEntries.length === 0 && i === 0}
                            current={false}
                            onPress={() => {
                                onClose()
                                action.onPress()
                            }}
                        />
                    ))}
                    </MenuGroup>
                    <SupportRow label={support.label} onPress={() => {
                        onClose()
                        openTab(support.href)
                    }} />
                </ScrollView>
            </Animated.View>
        </View>
    )
}
