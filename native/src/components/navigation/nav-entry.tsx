import { useIncognito } from "@/api/hooks/app-switches.hooks"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { appLanguageAtom, translate } from "@/lib/language/app-language"
import { MobileIcon } from "@/lib/mobile-icons/mobile-icons"
import { litOrigin, type LitTrail, nextLitTrail, originHighlight, navIcon, navItemLabel, navItemTabLabel, type NavItem } from "@/lib/nav/nav-items"
import { menuPageAtom } from "@/lib/nav/more-panel"
import { updateDotOn } from "@/features/extensions/logic/extension-updates"
import { useExtensionUpdateCount } from "@/features/extensions/logic/use-extension-updates"
import { useUpdatesCount } from "@/lib/updates/use-updates"
import { pressTourTarget, TOUR_TARGETS, useTourTarget } from "@/features/tour/logic/tour-targets"
import { sizes } from "@/lib/theme/tokens"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { useAtomValue } from "jotai"
import { LIQUID_LABEL, liquidActiveLabel } from "@/lib/theme/glass-rules"
import React from "react"
import { type LayoutChangeEvent, Pressable, View } from "react-native"
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated"
import { NAV_PILL_CAPSULE, NAV_RAIL_LABEL_MIN_SCALE, navRailItemWidth, navRailLabelRoom } from "@/lib/nav/nav-pill"
import { useNavItems } from "@/components/navigation/use-nav-items"

export type NavProps = {
    items: NavItem[]
    pathname: string
    menuOpen: boolean
    onNavigate: (item: NavItem) => void
    onMenu: () => void
}

export function NavEntry({ item, active, dense, rail, railHeight, onPress, onPressIn, onPressOut, onLayout, standIn, liquid, pill, shrink, growing, neutral, showLabel = true, labelSize }: {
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
    /** the New layout's pill: round entries; `shrink` (0 open, 1 shrunk) fades the label and centres the icon */
    pill?: boolean
    shrink?: SharedValue<number>
    /** 1 while the pill grows back to full width (its labels wait for 60 % of the way) */
    growing?: SharedValue<number>
    /** the New rail: the neutral capsule, so the active entry keeps the accent on icon and label only */
    neutral?: boolean
    /** the pill's overflow rule (navPillLabels): false shows the icon alone */
    showLabel?: boolean
    /** the bar's one label size in dp, the system's text size included (navLabelSize) */
    labelSize?: number
}) {
    const colors = useThemeColors()
    // the entry's own width: that of the window changes before the bar is laid out anew
    const [room, setRoom] = React.useState(0)
    const iconShift = useAnimatedStyle(() => ({ transform: [{ translateY: showLabel ? (shrink?.value ?? 0) * PILL_ICON_SHIFT : 0 }] }))
    // shrinking, the label leaves at once; growing back the width comes first and the label only from 60 %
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
            onLayout={event => {
                setRoom(Math.round(event.nativeEvent.layout.width))
                onLayout(event)
            }}
            // the rail's entries stand 76dp apart (4rem + 2 × 4px + the rail's .25rem gap)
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
            {/* one line, never an ellipsis. Android lays the label out a little wider than it measures, so a
                label that just fit there ("Meine Listen") shrinks by up to 12 % instead of ending in "Meine Lis…" */}
            {/* the wrapper only on the pill: around the bar's label it changed adjustsFontSizeToFit's room (Classic unchanged) */}
            {showLabel && wrapPill(pill, labelFade, <Text
                // Android keeps the size a label shrank to in a narrow window (picture in picture, landscape): a new width measures anew
                key={room}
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
                    // the label never reaches the sides of its highlight
                    rail && { maxWidth: navRailLabelRoom(!!neutral) },
                    lq ? { color: lq.color, textShadowColor: lq.shadow, textShadowRadius: 5, textShadowOffset: { width: 0, height: 0.5 } } : pillActive ? { color: pillActive } : undefined]}
            >
                {label}
            </Text>)}
        </Pressable>
    )
}

/** Phone: the bar along the bottom edge */
const wrapPill = (pill: boolean | undefined, style: ReturnType<typeof useAnimatedStyle>, child: React.ReactNode) =>
    pill ? <Animated.View style={[{ paddingHorizontal: NAV_PILL_CAPSULE.labelInset }, style]}>{child}</Animated.View> : child

/** the icon's way down to the shrunk pill's middle once the label is gone (half the label's line and gap) */
const PILL_ICON_SHIFT = 7

/**
 * An anime's (staff's, studio's) page has no entry of its own; with `keep` (the New pill and rail, as iOS 27)
 * the entry of the tab it was opened from stays lit, else none
 */
export function useOriginLit(menuOpen: boolean, keep: boolean, items: NavItem[], pathname: string, rail = false): string | null {
    const [trail, setTrail] = React.useState<LitTrail>([])
    const menuPage = useAtomValue(menuPageAtom)
    const lit = originHighlight(items, pathname, menuOpen, litOrigin(trail, pathname), menuPage, keep, rail)
    const next = menuOpen ? trail : nextLitTrail(trail, pathname, lit)
    if (next !== trail) setTrail(next)
    return lit
}
