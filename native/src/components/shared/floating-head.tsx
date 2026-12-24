import { useGlass } from "@/components/ui/glass/glass-surface"
import { Heading, Muted } from "@/components/ui/text/text"
import { useProfileAvatar } from "@/lib/account/profile-picture"
import { moreOpenAtom } from "@/lib/nav/more-panel"
import { useAtomValue } from "jotai"
import { useTr } from "@/lib/app-language"
import { usePathname, useRouter } from "@/lib/navigation"
import { isActive } from "@/lib/nav/nav-items"
import { useAllNavItems } from "@/lib/nav/nav-store"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { glowGround } from "@/lib/theme/palette"
import { usePart } from "@/lib/theme/use-ui-settings"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { useCurrentUser } from "@/main/_hooks/use-server-status"
import { PluginTrayButton, usePluginTrayShown } from "@/main/_features/plugin/plugin-tray"
import { searchHeadLink } from "@/main/search/_lib/search-phone"
import { Image } from "expo-image"
import Bell from "lucide-react-native/icons/bell"
import ChevronLeft from "lucide-react-native/icons/chevron-left"
import Search from "lucide-react-native/icons/search"
import UserRound from "lucide-react-native/icons/user-round"
import React from "react"
import { Pressable, View } from "react-native"
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { FLOATING_HEAD_ROW, floatingHeadGround, HEAD_ACTION_SIZE, headSlots, TABLET_HEAD_GAP } from "./page-head"
import { pageTop } from "./page-top"

type HeadOptions = {
    /** the page's own head, shown as before with Classic */
    classic: React.ReactNode
    title?: string
    subtitle?: string
    /** the page's buttons (without Search); New groups them in one glass capsule */
    actions?: React.ReactNode
    /** the search link of the page ("/search", "/search?type=manga"): New shows it as its own round button */
    search?: string
    /** the bell to Updates (Home) */
    bell?: boolean
    /** the plugin tray joins the capsule (pages whose Classic head shows PhoneHeadTray) */
    tray?: boolean
    /** padding above the New title when the scroll view does not add the page top itself (Home) */
    titleTop?: number
    titleClassName?: string
    /** the scroll edge shows (default); Home hides it while its hero stands at the top, so the hero stays clear */
    edge?: boolean
}

/**
 * The switch point of part "headers": what stands at the top of the scroll view (`head`) and what floats over the page
 * outside it (`overlay`, render it after the scroll view). Classic returns the page's own head unchanged and no overlay.
 */
export function usePageHead(o: HeadOptions): { head: React.ReactNode, overlay: React.ReactNode } {
    const { floating } = headSlots(usePart("headers"))
    if (!floating) return { head: o.classic, overlay: null }
    return {
        head: o.title ? <NewPageTitle title={o.title} subtitle={o.subtitle} top={o.titleTop} className={o.titleClassName} /> : o.classic,
        overlay: o.title ? <FloatingHead actions={o.actions} search={o.search} bell={o.bell} tray={o.tray} edge={o.edge ?? true} /> : null,
    }
}

/** New: the large title scrolls with the page, under the free row the buttons float in */
function NewPageTitle({ title, subtitle, top = 0, className }: { title: string, subtitle?: string, top?: number, className?: string }) {
    const insets = useSafeAreaInsets()
    const { rail } = useTabletLayout()
    // the tablet's head stands lower than the page top (useFloatingTop), the title moves with it
    const lower = useFloatingTop() - pageTop(insets.top, rail)
    return (
        <View style={{ paddingTop: top + lower + FLOATING_HEAD_ROW }} className={className}>
            <Heading className="min-w-0">{title}</Heading>
            {!!subtitle && <Muted className="mt-[3px]" style={{ fontVariant: ["tabular-nums"] }}>{subtitle}</Muted>}
        </View>
    )
}

/** Where the floating buttons stand: the page top on the phone, TABLET_HEAD_GAP below the safe area on the tablet (Kritik 30) */
export function useFloatingTop() {
    const insets = useSafeAreaInsets()
    const { rail } = useTabletLayout()
    return rail ? Math.max(0, insets.top) + TABLET_HEAD_GAP : pageTop(insets.top)
}

type EdgeStyle = React.ComponentProps<typeof Animated.View>["style"]

/**
 * New: the scroll edge of iOS 26/27 (Kritik 5). The page ground covers the status bar and the buttons' row and fades out
 * where the title starts, so content scrolling up is gone before it reaches the buttons. No blur: a live blur over every
 * page costs frames on the phone (gfx budget), the opaque ground hides the content as well (r10c: full under the clock, so no
 * line reads through).
 */
function ScrollEdge({ top, style, shown = true }: { top: number, style?: EdgeStyle, shown?: boolean }) {
    // a page's own style replaces the fade-in: two animated opacities on one view race, and the edge stood over the banner at rest
    const fadeIn = useAnimatedStyle(() => ({ opacity: withTiming(shown ? 1 : 0, { duration: 180 }) }), [shown])
    const palette = usePalette()
    const ground = glowGround(0.16, palette).join(",")
    // R17 (Stresstest 18, 21): eased, so cards (and the rest of Home's hero on the tablet) fade out instead of meeting a hard line.
    // It ends where the title starts: reaching further down it greyed out the title's upper half at rest (VN3)
    const row = top + FLOATING_HEAD_ROW
    const below = top + HEAD_ACTION_SIZE
    const fade = `linear-gradient(180deg, rgba(${ground},1) 0px, rgba(${ground},0.97) ${below}px, rgba(${ground},0.72) ${below + 8}px, rgba(${ground},0.3) ${below + 16}px, rgba(${ground},0) 100%)`
    return <Animated.View pointerEvents="none"
        style={[{ position: "absolute", left: 0, right: 0, top: 0, height: row, experimental_backgroundImage: fade }, style ?? fadeIn]} />
}

function useFloatingGround() {
    const { on } = useGlass()
    const palette = usePalette()
    const colors = useThemeColors()
    const light = palette.mode === "light"
    return React.useMemo(() => floatingHeadGround(on, light, colors.smSurfaceRaised), [on, light, colors.smSurfaceRaised])
}

/**
 * New: the buttons float over the page (outside its scroll view) as single round glass buttons, the page's own buttons
 * together in one capsule. Behind the status bar a soft fade of the page ground keeps the clock legible; no bar.
 */
function FloatingHead({ actions, search, bell, tray, edge }: Pick<HeadOptions, "actions" | "search" | "bell" | "tray" | "edge">) {
    const top = useFloatingTop()
    const { rail } = useTabletLayout()
    const root = useTabRoot()
    // the tray button draws nothing without plugins: then no empty capsule (Kritik 4)
    const trayShown = usePluginTrayShown()
    const showTray = tray && !rail && trayShown
    const capsule = !!actions || !!bell || showTray
    // Kritik 8: while the New More sheet stands open the head's buttons step aside, so nothing stands out over the sheet
    const moreOpen = useAtomValue(moreOpenAtom)
    const aside = useAnimatedStyle(() => ({ opacity: withTiming(moreOpen ? 0 : 1, { duration: 150 }) }), [moreOpen])
    return (
        <View pointerEvents="box-none" className="absolute inset-x-0 top-0">
            <ScrollEdge top={top} shown={edge} />
            <Animated.View pointerEvents={moreOpen ? "none" : "box-none"} style={[{ paddingTop: top }, aside]} className="flex-row items-center gap-2 px-4">
                {/* Stresstest 1: the avatar only on the tab roots, every other page gets the round Back of the detail pages */}
                {root ? <AvatarButton /> : <PageBackButton />}
                <View className="flex-1" pointerEvents="none" />
                {capsule && (
                    <FloatingGround className="flex-row items-center px-0.5">
                        {showTray && <PluginTrayButton variant="bar" />}
                        {actions}
                        {bell && <BellButton />}
                    </FloatingGround>
                )}
                {!!search && <SearchButton href={search} />}
            </Animated.View>
        </View>
    )
}

/**
 * New (part "anime-header"): a detail page's floating buttons, Back on the left and the page's own buttons in one glass
 * capsule on the right, over its banner. No bar and no fade: the banner itself keeps the clock legible.
 */
export function FloatingBackHead({ onBack, actions, middle, edgeStyle }: {
    onBack: () => void
    actions?: React.ReactNode
    /** shares the row between the buttons, 12dp from each (Kritik 3: the anime page's pinned view switch) */
    middle?: React.ReactNode
    /** the scroll edge's (animated) style; without it no edge (the banner keeps the clock legible) */
    edgeStyle?: EdgeStyle
}) {
    const top = useFloatingTop()
    return (
        <View pointerEvents="box-none" className="absolute inset-x-0 top-0">
            {edgeStyle !== undefined && <ScrollEdge top={top} style={edgeStyle} />}
            <View pointerEvents="box-none" style={{ paddingTop: top }} className="flex-row items-center gap-2 px-4">
                <HeadBackButton onBack={onBack} />
                <View className="mx-1 min-w-0 flex-1" pointerEvents="box-none">{middle}</View>
                {!!actions && <FloatingGround className="flex-row items-center px-0.5">{actions}</FloatingGround>}
            </View>
        </View>
    )
}

/** Whether the shown page is one of the bar's own entries (Home, My Lists, Discover, Downloads or what the user put there) */
function useTabRoot() {
    const pathname = usePathname()
    const items = useAllNavItems()
    return items.some(item => item.placement === "nav" && !item.isMenu && isActive(item, pathname))
}

/** Back to where the page was opened from; opened from outside (a link), to Home */
function PageBackButton() {
    const router = useRouter()
    return <HeadBackButton onBack={() => router.canGoBack() ? router.back() : router.replace("/")} />
}

/** The round glass Back of the New heads (detail pages, Settings' areas) */
export function HeadBackButton({ onBack, label }: { onBack: () => void, label?: string }) {
    const t = useTr()
    const colors = useThemeColors()
    return (
        <RoundButton label={label ?? t("Back", "Zurück")} onPress={onBack}>
            <ChevronLeft size={24} color={colors.smText} strokeWidth={2.25} />
        </RoundButton>
    )
}

function FloatingGround({ className, children }: { className?: string, children: React.ReactNode }) {
    const ground = useFloatingGround()
    return <View className={className} style={[{ height: HEAD_ACTION_SIZE, minWidth: HEAD_ACTION_SIZE, borderRadius: HEAD_ACTION_SIZE / 2 }, ground]}>{children}</View>
}

/** The round glass button of the New heads; `size` for the smaller ones in a page (r10a: the anime page's side actions) */
export function RoundButton({ label, onPress, children, size = HEAD_ACTION_SIZE, disabled }: {
    label: string, onPress: () => void, children: React.ReactNode, size?: number, disabled?: boolean
}) {
    const ground = useFloatingGround()
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
            style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, opacity: disabled ? 0.45 : pressed ? 0.7 : 1 }, ground]}
            className="items-center justify-center overflow-hidden">
            {children}
        </Pressable>
    )
}

/** The signed-in AniList account (or the own picture); opens Settings › Account */
function AvatarButton() {
    const t = useTr()
    const router = useRouter()
    const colors = useThemeColors()
    const user = useCurrentUser()
    const viewer = user && !user.isSimulated ? user.viewer : undefined
    const avatar = useProfileAvatar(viewer?.avatar?.medium || viewer?.avatar?.large || null)
    return (
        <RoundButton label={t("Account", "Konto")} onPress={() => router.push("/settings?tab=account")}>
            {avatar
                ? <Image source={avatar} accessibilityIgnoresInvertColors style={{ width: 38, height: 38, borderRadius: 19 }} contentFit="cover" />
                : <UserRound size={22} color={colors.smText} />}
        </RoundButton>
    )
}

function BellButton() {
    const t = useTr()
    const router = useRouter()
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={t("Updates", "Updates")} onPress={() => router.push("/updates")}
            className="h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
            <Bell size={22} color={colors.smTextMuted} />
        </Pressable>
    )
}

function SearchButton({ href }: { href: string }) {
    const t = useTr()
    const router = useRouter()
    const colors = useThemeColors()
    return (
        <RoundButton label={t("Search", "Suche")} onPress={() => router.push(searchHeadLink(href, Date.now()))}>
            <Search size={22} color={colors.smText} strokeWidth={2.25} />
        </RoundButton>
    )
}
