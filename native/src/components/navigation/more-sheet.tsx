import { useIncognito, useSetAppSwitches } from "@/api/hooks/app-switches.hooks"
import { scrimIn, scrimOut } from "@/components/ui/core/animations"
import { useCloseOnBack } from "@/components/ui/core/back-handler"
import { usePressScale } from "@/components/ui/core/press"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { GlassFill, useGlass } from "@/components/ui/glass/glass-surface"
import { MoreProfileHead } from "@/components/navigation/more-profile-head"
import { type MoreMenuProps, type NavMenuAction, useMenuPanelMotion, useMoreEntries, useNavBarHeight } from "@/components/navigation/app-navigation"
import { anilistAccountsOpenAtom } from "@/lib/anilist/anilist-accounts-app"
import { translate } from "@/lib/app-language"
import { openTab } from "@/lib/helpers/browser"
import { MobileIcon, type MobileIconName } from "@/lib/mobile-icons"
import { navLabel } from "@/lib/nav/nav-items"
import { moreBackdropInsets, moreSupportRow } from "@/lib/nav/more-panel"
import { NAV_PILL } from "@/lib/nav/nav-pill"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { liquidActiveLabel, sheetScrim } from "@/lib/theme/glass-rules"
import { menuPanelBackground } from "@/lib/theme/palette"
import { sizes } from "@/lib/theme/tokens"
import { pressTourTarget, TOUR_TARGETS, useTourTarget } from "@/main/_features/tour/tour-targets"
import { useSetAtom } from "jotai"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import Heart from "lucide-react-native/icons/heart"
import React from "react"
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native"
import Animated from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

/*
 * Part "more" New (package 9): More as an iOS 27 sheet over the pill. The rows sit straight on the glass in a few quietly
 * set-off groups (the pages; incognito; settings and tools), the profile on top with Refresh as a round button. Same
 * entries, counts, actions and tour anchors as the Classic panel (NavMenu); the same unfold and prebuild (useMenuPanelMotion).
 */

/** iOS 27's large sheets: a rounder corner than the Classic panel (radii.menu 24), inset from the screen edge */
const SHEET_RADIUS = 30
const SHEET_SIDE = 10
const SHEET_GAP = 10

/** the frost under the tinted sheet: the surface at 80 %, so the page under it stays a soft shape */
const sheetFrost = (s: readonly number[]) => `rgba(${s[0]},${s[1]},${s[2]},0.8)`

type Tone ={ text: string, muted: string, icon: string, group: string, line: string, badge: string }

function useTone(glassOn: boolean): Tone {
    const light = usePalette().mode === "light"
    const colors = useThemeColors()
    return light
        ? { text: colors.smText, muted: colors.smTextMuted, icon: colors.smTextMuted, group: glassOn ? "rgba(255,255,255,0.42)" : "rgba(0,0,0,0.04)",
            line: "rgba(0,0,0,0.07)", badge: "rgba(0,0,0,0.08)" }
        : { text: "rgba(255,255,255,0.94)", muted: "rgba(255,255,255,0.56)", icon: "rgba(255,255,255,0.82)", group: "rgba(255,255,255,0.065)",
            line: "rgba(255,255,255,0.07)", badge: "rgba(255,255,255,0.14)" }
}

/** a quietly set-off group: no rim, no shadow, the rows straight on the glass (iOS 27) */
function Group({ tone, children }: { tone: Tone, children: React.ReactNode }) {
    return <View style={{ backgroundColor: tone.group, borderRadius: 20, borderCurve: "continuous", overflow: "hidden", marginTop: 8 }}>{children}</View>
}

function SheetRow({ label, icon, tone, first, current, count, countLabel, tourTarget, toggle, onPress }: {
    label: string
    icon: MobileIconName
    tone: Tone
    first: boolean
    current?: boolean
    count?: number
    countLabel?: string
    /** the setup tour points at this row (Extensions) */
    tourTarget?: string
    /** a switch row (incognito): a switch at the end instead of the chevron */
    toggle?: { on: boolean, accent: string }
    onPress: () => void
}) {
    const { animatedStyle, pressIn, pressOut } = usePressScale(0.985)
    const tourRef = useTourTarget(tourTarget ?? null)
    const light = usePalette().mode === "light"
    const accent = liquidActiveLabel(useThemeColors().navActive, light)
    const ink = current ? accent : tone.text
    return (
        <Animated.View style={animatedStyle}>
            {!first && <View pointerEvents="none" style={{ position: "absolute", left: 52, right: 14, top: 0, height: StyleSheet.hairlineWidth, backgroundColor: tone.line }} />}
            <Pressable
                ref={tourRef}
                accessibilityRole={toggle ? "switch" : "button"}
                accessibilityState={toggle ? { checked: toggle.on } : { selected: !!current }}
                accessibilityLabel={count ? `${label}, ${countLabel ?? count}` : label}
                onPress={() => {
                    if (tourTarget) pressTourTarget(tourTarget)
                    onPress()
                }}
                onPressIn={pressIn}
                onPressOut={pressOut}
                className="min-h-[52px] flex-row items-center gap-3.5 pl-4 pr-3.5 active:bg-subtle-highlight"
            >
                <MobileIcon name={icon} size={22} color={current ? accent : tone.icon} />
                <Text numberOfLines={1} className="flex-1 text-[16px] font-semibold tracking-[-0.1px]" style={{ color: ink }}>{label}</Text>
                {!!count && (
                    <View style={{ backgroundColor: tone.badge }} className="h-6 min-w-6 items-center justify-center rounded-full px-2">
                        <Text className="text-[13px] font-semibold" style={{ color: tone.text, fontVariant: ["tabular-nums"] }}>{count}</Text>
                    </View>
                )}
                {toggle
                    ? (
                        <View style={{ width: 46, height: 28, borderRadius: 14, padding: 3, backgroundColor: toggle.on ? toggle.accent : tone.badge, alignItems: toggle.on ? "flex-end" : "flex-start" }}>
                            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: "#ffffff" }} />
                        </View>
                    )
                    : <ChevronRight size={18} strokeWidth={2} color={tone.muted} />}
            </Pressable>
        </Animated.View>
    )
}

export function MoreSheet({ open, onClose, pathname, onOpen, rail, barItems, actions = [], header, liquid, onLiquidRect, pill }: MoreMenuProps & {
    /** part "navigation-bar" New: the sheet stands over the floating pill, else over the full-width bar */
    pill?: boolean
}) {
    const insets = useSafeAreaInsets()
    const barHeight = useNavBarHeight()
    const { height, width } = useWindowDimensions()
    const { entries, count, countLabel, language } = useMoreEntries(barItems)
    const incognito = useIncognito()
    const openAccounts = useSetAtom(anilistAccountsOpenAtom)
    const { mutate: setSwitches } = useSetAppSwitches()
    useCloseOnBack(open, onClose)
    const palette = usePalette()
    const light = palette.mode === "light"
    const colors = useThemeColors()
    const glass = useGlass()
    const tone = useTone(glass.on)
    const railScrim = sheetScrim(glass.on ? "a" : "off", glass.set.scrim)
    const { scrollRef, panelMotion, built, layer } = useMenuPanelMotion(open, rail)
    if (!built) return null

    const t = (en: string, de: string) => translate(language, en, de)
    const support = moreSupportRow(t)
    // Settings and Extensions close the sheet's last group with the tools; Refresh moves to the profile row (decision 16)
    const isTail = (href: string | null) => href === "/extensions" || href === "/settings"
    const pages = entries.filter(e => !isTail(e.href))
    const tail = entries.filter(e => isTail(e.href)).sort((a, b) => (a.href === "/settings" ? -1 : 0) - (b.href === "/settings" ? -1 : 0))
    const refresh = actions.find(a => a.id === "refresh-anilist")
    const tools = actions.filter(a => a !== refresh)
    const run = (action: NavMenuAction) => {
        onClose()
        action.onPress()
    }
    const entryRow = (entry: typeof entries[number], first: boolean) => (
        <SheetRow key={entry.id} label={navLabel(entry.label, language)} icon={entry.icon} tone={tone} first={first}
            current={pathname === entry.href} count={count(entry.href)} countLabel={countLabel(entry.href)}
            tourTarget={entry.href === "/extensions" ? TOUR_TARGETS.menuExtensions : undefined}
            onPress={() => onOpen(entry.href)} />
    )
    const above = pill ? NAV_PILL.gap + NAV_PILL.height : barHeight
    const sheetStyle = rail
        ? { left: sizes.tabletRail + 12, bottom: insets.bottom + 16, width: Math.min(372, width - sizes.tabletRail - 24), maxHeight: height - insets.top - insets.bottom - 32, transformOrigin: "0% 100%" }
        : { left: SHEET_SIDE, right: SHEET_SIDE, bottom: insets.bottom + above + SHEET_GAP, maxHeight: height - insets.top - insets.bottom - above - 56, transformOrigin: "50% 100%" }

    return (
        <View pointerEvents={open ? "box-none" : "none"} style={StyleSheet.absoluteFill}>
            {/* a tap outside closes; the bar/rail stays free, so a tap on its entry closes and opens the page in one go */}
            {open && <Pressable accessibilityLabel={navLabel("More", language)} onPress={onClose}
                style={{ position: "absolute", ...moreBackdropInsets(rail, sizes.tabletRail, barHeight, insets.bottom) }}>
                {rail && <Animated.View pointerEvents="none" entering={scrimIn} exiting={scrimOut}
                    style={[StyleSheet.absoluteFill, railScrim.color ? { backgroundColor: railScrim.color } : null]} className={railScrim.className} />}
            </Pressable>}
            {/* built once, then only shown and hidden as one GPU layer while it moves (as NavMenu, useMenuPanelMotion) */}
            <Animated.View
                accessibilityElementsHidden={!open}
                importantForAccessibility={open ? "auto" : "no-hide-descendants"}
                renderToHardwareTextureAndroid={layer}
                onLayout={liquid && onLiquidRect ? e => {
                    const f = e.nativeEvent.layout
                    onLiquidRect([f.x, f.y, f.width, f.height, SHEET_RADIUS])
                } : undefined}
                style={[sheetStyle, panelMotion, {
                    position: "absolute",
                    borderRadius: SHEET_RADIUS,
                    borderCurve: "continuous",
                    overflow: "hidden",
                    padding: 8,
                    paddingTop: 6,
                    // iOS 27's deep soft shadow (the liquid glass draws its own)
                    borderWidth: glass.on ? 0 : StyleSheet.hairlineWidth,
                    borderColor: colors.navLine,
                    elevation: liquid ? 0 : 24,
                    shadowColor: light ? colors.smShadowStrong : "#000",
                }]}
            >
                {/* glass off: the Classic panel's surface on a solid ground, drawn by a plain child view (on the animated
                    sheet itself the gradient was not drawn, so its shadow and the page read through, S22 05.12.) */}
                {!glass.on && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.smSurface, backgroundImage: menuPanelBackground(palette) }]} />}
                {/* tinted glass has no blur behind the sheet: a frost of the surface under the glass keeps the page's text from
                    reading through between the rows (the glass's rim and sheen stay on top) */}
                {glass.on && !liquid && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: sheetFrost(palette.surfaces.smSurface) }]} />}
                {glass.on && !liquid && <GlassFill surface="morePanel" blurOn={open} shape={{ borderRadius: SHEET_RADIUS }} flat />}
                <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} bounces={false}>
                    <View className="flex-row items-center">
                        <View className="flex-1">
                            <MoreProfileHead onPress={() => {
                                onClose()
                                openAccounts(true)
                            }} />
                        </View>
                        {refresh && (
                            <Pressable accessibilityRole="button" accessibilityLabel={navLabel(refresh.label, language)} onPress={() => run(refresh)}
                                hitSlop={4} className="ml-1 mr-1 h-11 w-11 items-center justify-center rounded-full active:bg-subtle-highlight"
                                style={{ backgroundColor: tone.group }}>
                                <MobileIcon name={refresh.icon} size={20} color={tone.icon} />
                            </Pressable>
                        )}
                    </View>
                    {pages.length > 0 && <Group tone={tone}>{pages.map((entry, i) => entryRow(entry, i === 0))}</Group>}
                    <Group tone={tone}>
                        {/* the quick switch: stays open on a tap, so the change is seen */}
                        <SheetRow label={t("Incognito mode", "Inkognito-Modus")} icon="incognito" tone={tone} first
                            toggle={{ on: incognito, accent: colors.smAccent }} onPress={() => setSwitches({ incognitoMode: !incognito })} />
                    </Group>
                    {tail.length + tools.length > 0 && (
                        <Group tone={tone}>
                            {tail.map((entry, i) => entryRow(entry, i === 0))}
                            {tools.map((action, i) => (
                                <SheetRow key={action.id} label={navLabel(action.label, language)} icon={action.icon} tone={tone}
                                    first={tail.length === 0 && i === 0} onPress={() => run(action)} />
                            ))}
                        </Group>
                    )}
                    {/* the app update panel (#__seanime_update_menu_host) next to Settings, away from the profile's AniList refresh */}
                    {header && <Group tone={tone}>{header}</Group>}
                    <Pressable accessibilityRole="link" accessibilityLabel={support.label} onPress={() => {
                        onClose()
                        openTab(support.href)
                    }} className="mt-1 min-h-11 flex-row items-center justify-center gap-2 rounded-full active:bg-subtle-highlight">
                        <Heart size={15} strokeWidth={1.8} color={tone.muted} />
                        <Text numberOfLines={1} className="text-[13.5px] font-medium" style={{ color: tone.muted }}>{support.label}</Text>
                    </Pressable>
                </ScrollView>
            </Animated.View>
        </View>
    )
}
