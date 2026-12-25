import { GlidePill, GlideStandIn, useGlide } from "@/components/ui/core/glide"
import { beginPageLeave } from "@/components/ui/core/page-transition"
import { appLanguageAtom } from "@/lib/language/app-language"
import { navItemTabLabel } from "@/lib/nav/nav-items"
import { sizes } from "@/lib/theme/tokens"
import { usePalette } from "@/lib/theme/appearance"
import { Image } from "expo-image"
import { useAtomValue } from "jotai"
import { GlassFill, useGlass, useGlassCapsule } from "@/components/ui/glass/glass-surface"
import { ScrollView, useWindowDimensions, View } from "react-native"
import { NAV_RAIL_FLOAT, navLabelSize, navRailLabelRoom } from "@/lib/nav/nav-pill"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { NavEntry, type NavProps, useOriginLit } from "@/components/navigation/nav-entry"

/**
 * Tablet (≥600dp window on a tablet screen): the rail down the left edge, the app's mark on top. `floating` (part
 * "navigation-bar" New) sets it as iOS 27's sidebar: a panel 8 dp in from the edges with round corners, its
 * own ring and shadow, the active entry on the neutral capsule with the accent on icon and label only. Glass stays level A
 * here (tint, no blur, no liquid lens): the rail lies beside the pages, a blur behind it shows nothing and cost the tablet
 * +1.4 pp janky frames (glass-rules BLUR_SURFACES / LIQUID_SURFACES `rail: false`).
 */
export function NavRail({ items, pathname, menuOpen, onNavigate, onMenu, short, floating }: NavProps & { short: boolean, floating?: boolean }) {
    const insets = useSafeAreaInsets()
    // one entry lit, as in the bar: the open More (its own pill, below), else the page's entry with the gliding pill
    // the rail lights the page's own entry, More on a More page, none on an anime page
    const lit = useOriginLit(menuOpen, !!floating, items, pathname, true)
    const glass = useGlass().on
    // as the bar, the New rail and the glass rail glide their capsule to More and back
    const glideMore = !!floating || glass
    const glide = useGlide(menuOpen && !glideMore ? null : lit)
    const lightMode = usePalette().mode === "light"
    // floating: iOS 27's neutral capsule, with glass off as a plain film (as the pill); Classic on glass the same lightened
    // glass, the tinted gradient capsule hardly showed on the rail's tint (glass off: unchanged, null)
    const capsule = useGlassCapsule({ neutral: lightMode ? "light" : "dark" })
        ?? (floating ? { backgroundColor: lightMode ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.1)" } : null)
    const inset = floating ? NAV_RAIL_FLOAT.inset : 0
    // as in the bar, every name in the size the widest one needs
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
                            // New's floating sidebar: the page in front starts its fade with the tap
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
                        // glass off (as the pill): fully opaque, iOS 27's #1C1C1E dark and white light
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
            {/* glass: level A, the rail is not blurred */}
            <GlassFill flat />
            {entries}
        </View>
    )
}
