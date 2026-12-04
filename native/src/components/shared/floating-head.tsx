import { useGlass } from "@/components/ui/glass/glass-surface"
import { Heading, Muted } from "@/components/ui/text/text"
import { useProfileAvatar } from "@/lib/account/profile-picture"
import { useTr } from "@/lib/app-language"
import { useRouter } from "@/lib/navigation"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { glowGround } from "@/lib/theme/palette"
import { usePart } from "@/lib/theme/use-ui-settings"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { useCurrentUser } from "@/main/_hooks/use-server-status"
import { PluginTrayButton } from "@/main/_features/plugin/plugin-tray"
import { searchHeadLink } from "@/main/search/_lib/search-phone"
import { Image } from "expo-image"
import Bell from "lucide-react-native/icons/bell"
import ChevronLeft from "lucide-react-native/icons/chevron-left"
import Search from "lucide-react-native/icons/search"
import UserRound from "lucide-react-native/icons/user-round"
import React from "react"
import { Pressable, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { FLOATING_HEAD_ROW, floatingHeadGround, HEAD_ACTION_SIZE, headSlots } from "./page-head"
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
        overlay: o.title ? <FloatingHead actions={o.actions} search={o.search} bell={o.bell} tray={o.tray} /> : null,
    }
}

/** New: the large title scrolls with the page, under the free row the buttons float in */
function NewPageTitle({ title, subtitle, top = 0, className }: { title: string, subtitle?: string, top?: number, className?: string }) {
    return (
        <View style={{ paddingTop: top + FLOATING_HEAD_ROW }} className={className}>
            <Heading className="min-w-0">{title}</Heading>
            {!!subtitle && <Muted className="mt-[3px]" style={{ fontVariant: ["tabular-nums"] }}>{subtitle}</Muted>}
        </View>
    )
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
function FloatingHead({ actions, search, bell, tray }: Pick<HeadOptions, "actions" | "search" | "bell" | "tray">) {
    const insets = useSafeAreaInsets()
    const top = pageTop(insets.top)
    const palette = usePalette()
    const { rail } = useTabletLayout()
    const ground = glowGround(0.16, palette).join(",")
    const fade = `linear-gradient(180deg, rgba(${ground},0.92) 0%, rgba(${ground},0.72) ${insets.top}px, rgba(${ground},0) 100%)`
    const showTray = tray && !rail
    const capsule = !!actions || !!bell || showTray
    return (
        <View pointerEvents="box-none" className="absolute inset-x-0 top-0">
            <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, height: top + HEAD_ACTION_SIZE / 2, experimental_backgroundImage: fade }} />
            <View pointerEvents="box-none" style={{ paddingTop: top }} className="flex-row items-center gap-2 px-4">
                <AvatarButton />
                <View className="flex-1" pointerEvents="none" />
                {capsule && (
                    <FloatingGround className="flex-row items-center px-0.5">
                        {showTray && <PluginTrayButton variant="bar" />}
                        {actions}
                        {bell && <BellButton />}
                    </FloatingGround>
                )}
                {!!search && <SearchButton href={search} />}
            </View>
        </View>
    )
}

/**
 * New (part "anime-header"): a detail page's floating buttons, Back on the left and the page's own buttons in one glass
 * capsule on the right, over its banner. No bar and no fade: the banner itself keeps the clock legible.
 */
export function FloatingBackHead({ onBack, actions }: { onBack: () => void, actions?: React.ReactNode }) {
    const t = useTr()
    const insets = useSafeAreaInsets()
    const colors = useThemeColors()
    return (
        <View pointerEvents="box-none" className="absolute inset-x-0 top-0">
            <View pointerEvents="box-none" style={{ paddingTop: pageTop(insets.top) }} className="flex-row items-center gap-2 px-4">
                <RoundButton label={t("Back", "Zurück")} onPress={onBack}>
                    <ChevronLeft size={24} color={colors.smText} strokeWidth={2.25} />
                </RoundButton>
                <View className="flex-1" pointerEvents="none" />
                {!!actions && <FloatingGround className="flex-row items-center px-0.5">{actions}</FloatingGround>}
            </View>
        </View>
    )
}

function FloatingGround({ className, children }: { className?: string, children: React.ReactNode }) {
    const ground = useFloatingGround()
    return <View className={className} style={[{ height: HEAD_ACTION_SIZE, minWidth: HEAD_ACTION_SIZE, borderRadius: HEAD_ACTION_SIZE / 2 }, ground]}>{children}</View>
}

function RoundButton({ label, onPress, children }: { label: string, onPress: () => void, children: React.ReactNode }) {
    const ground = useFloatingGround()
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
            style={({ pressed }) => [{ width: HEAD_ACTION_SIZE, height: HEAD_ACTION_SIZE, borderRadius: HEAD_ACTION_SIZE / 2, opacity: pressed ? 0.7 : 1 }, ground]}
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
