import { GlidePill, GlideStandIn, pressGlide, useGlide } from "@/components/ui/core/glide"
import { cn } from "@/components/ui/core/styling"
import { beginPageLeave } from "@/components/ui/core/page-transition"
import { appLanguageAtom } from "@/lib/language/app-language"
import { MAX_NAV_ITEMS, navItemTabLabel, type NavItem } from "@/lib/nav/nav-items"
import { usePalette } from "@/lib/theme/appearance"
import { useAtomValue } from "jotai"
import { GlassFill, type GlassBlurTargetRef, useGlass, useGlassCapsule } from "@/components/ui/glass/glass-surface"
import React from "react"
import { useWindowDimensions, View } from "react-native"
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import { NAV_PILL, NAV_PILL_CAPSULE, NAV_PILL_COMPACT_SCALE, navPillFrame, navBarLabelRoom, navLabelSize, navPillLabelRoom, navPillLabels } from "@/lib/nav/nav-pill"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { NavEntry, type NavProps, useOriginLit } from "@/components/navigation/nav-entry"
import { useNavBarHeight } from "@/components/navigation/use-nav-items"

/** How long a tapped pill entry stays lit without its route arriving (a navigation that did not happen) */
const TAPPED_HOLD_MS = 1500

/** Phone: the bar along the bottom edge (Classic), or the New layout's floating pill (iOS 27) */
export function NavBar({ items, pathname, menuOpen, onNavigate, onMenu, blurTarget, liquid, pill, compact }: NavProps & {
    /** glass level B: the pages to blur behind the glass bar */
    blurTarget?: GlassBlurTargetRef
    /** glass level C: the pages' layer draws the bar's glass (modules/liquid-glass), so no fill here */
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
    // the pill with glass off: iOS 27's neutral capsule as a plain film; Classic on Tinted/Blur glass the
    // same neutral capsule, no gold gradient (glass off: null, the 4.5 bar)
    const capsule = useGlassCapsule({ neutral: lightMode ? "light" : "dark" })
        ?? (pill ? { backgroundColor: lightMode ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.1)" } : null)
    const insets = useSafeAreaInsets()
    const barHeight = useNavBarHeight()
    const dense = items.length >= MAX_NAV_ITEMS
    // one entry lit: the open More with a pill of its own, else the page's entry with the gliding pill
    // the pill lights the tapped entry at once and the page follows a frame later (tapPill); until the route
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
    // the pill (every glass level) and the glass bar glide their capsule to More and back; Classic without glass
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
    // every name of the bar in the size its widest one needs (the pill's grow 10 % at most, Rest 6)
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
                    // glass off: fully opaque, iOS 27's #1C1C1E dark and white light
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
            {/* glass: the full-width bar , blurred from level B; no outer shadow at the screen edge */}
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
