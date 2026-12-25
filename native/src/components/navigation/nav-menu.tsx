import { useIncognito, useSetAppSwitches } from "@/api/hooks/app-switches.hooks"
import { scrimIn, scrimOut } from "@/components/ui/core/animations"
import { useCloseOnBack } from "@/components/ui/core/back-handler"
import { cn } from "@/components/ui/core/styling"
import { usePressScale } from "@/components/ui/core/press"
import { Text } from "@/components/ui/text/text"
import { translate } from "@/lib/language/app-language"
import { MobileIcon } from "@/lib/mobile-icons/mobile-icons"
import { navLabel } from "@/lib/nav/nav-items"
import { moreBackdropInsets, moreSupportRow } from "@/lib/nav/more-panel"
import { openTab } from "@/lib/helpers/browser"
import Heart from "lucide-react-native/icons/heart"
import { MoreProfileHead } from "@/components/navigation/more-profile-head"
import { pressTourTarget, TOUR_TARGETS, useTourTarget } from "@/features/tour/logic/tour-targets"
import { radii, sizes } from "@/lib/theme/tokens"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { accentShiftHex, type GlassSet, glassGradient, menuPanelBackground, menuRowHighlight, rgbaText } from "@/lib/theme/palette"
import { useSetAtom } from "jotai"
import { anilistAccountsOpenAtom } from "@/lib/anilist/anilist-accounts-app"
import { sheetScrim } from "@/lib/theme/glass-rules"
import { GlassFill, useGlass } from "@/components/ui/glass/glass-surface"
import React from "react"
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native"
import Animated from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useMenuPanelMotion } from "@/components/navigation/use-menu-panel-motion"
import { type MoreMenuProps, useMoreEntries } from "@/components/navigation/use-more-entries"
import { useNavBarHeight } from "@/components/navigation/use-nav-items"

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

/** One carrier of the More panel while glass is on (level 2: its own tint, hairline and top line); off only its rows */
function MenuGroup({ glass, first, liquid, light, children }: { glass: GlassSet | null, first?: boolean, liquid?: boolean, light?: boolean, children: React.ReactNode }) {
    if (!glass) return <>{children}</>
    // liquid panel: each group a glass of its own over the swaths (tint at about half strength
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
    // glass: the panel is level A glass (no blur behind a menu); the rail's dimmer the glass scrim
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
        // on glass the groups' gaps make the panel taller, so it may reach up to 12 dp under the status bar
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
                    {/* The head opens the AniList accounts (switch, add, sign out; anilist-accounts-sheet.tsx) */}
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
