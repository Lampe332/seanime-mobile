import { cn } from "@/components/ui/core/styling"
import { Muted, Text } from "@/components/ui/text/text"
import { type Translate, useTr } from "@/lib/language/app-language"
import { accountAtom } from "@/lib/account/account-app"
import { noteWithout, sameEverywhereAtom } from "@/lib/account/same-everywhere"
import { useThemeColors } from "@/lib/theme/appearance"
import { type RowReveal, useRowFocus } from "@/features/settings/settings-page"
import { useAtomValue } from "jotai"
import RefreshCw from "lucide-react-native/icons/refresh-cw"
import Smartphone from "lucide-react-native/icons/smartphone"
import React from "react"
import { Animated, Dimensions, Easing, View } from "react-native"
import { ROW_GLOW, rowSettled } from "@/features/settings/logic/settings-focus"
import { useReducedMotion } from "react-native-reanimated"

/** A text field of the settings pages and sheets */
export const FIELD = "min-h-[52px] rounded-surface bg-sm-surface-raised px-4 py-3 font-sans text-base text-sm-text"

/** The title of the group a row stands in: two groups of one page may hold a row of the same name */
export const GroupTitleContext = React.createContext<string | undefined>(undefined)

/**
 * The row a search hit opened (settings-page.tsx `focus`): the page scrolls to it and an accent tint fades in and out
 * over it once the row stands in sight, about 1.8 s in all. It lies under the row's text and takes no touches; every other row renders nothing here.
 */
export function RowHighlight({ label }: { label: string }) {
    const target = useRowFocus(label, React.useContext(GroupTitleContext))
    return target ? <RowGlow key={target.nonce} reveal={target.reveal} /> : null
}

function RowGlow({ reveal }: { reveal: RowReveal }) {
    const colors = useThemeColors()
    const ref = React.useRef<React.ComponentRef<typeof View>>(null)
    const [opacity] = React.useState(() => new Animated.Value(0))
    const reducedMotion = useReducedMotion()
    React.useEffect(() => {
        reveal(ref)
        let alive = true
        let timer: ReturnType<typeof setTimeout> | undefined
        let glow: Animated.CompositeAnimation | undefined
        let polls = 0
        let lastY: number | undefined
        const fade = (toValue: number, duration: number) => Animated.timing(opacity, {
            toValue, duration: reducedMotion ? 0 : duration, easing: Easing.out(Easing.cubic), useNativeDriver: true,
        })
        // the page may wait for its layout before it scrolls (up to a second) and a sheet slides in first: the glow starts
        // once the row stands still in sight, so it is never spent off screen
        const start = () => {
            glow = Animated.sequence([fade(1, ROW_GLOW.fadeInMs), Animated.delay(ROW_GLOW.holdMs), fade(0, ROW_GLOW.fadeOutMs)])
            glow.start()
        }
        const check = () => {
            const node = ref.current
            if (!alive) return
            if (!node) return start()
            node.measureInWindow((_x, y, _width, height) => {
                if (!alive) return
                const settled = rowSettled(lastY, y, height, Dimensions.get("window").height)
                lastY = y
                polls += 1
                if (settled || polls >= ROW_GLOW.maxPolls) start()
                else timer = setTimeout(check, ROW_GLOW.pollMs)
            })
        }
        timer = setTimeout(check, ROW_GLOW.pollMs)
        return () => {
            alive = false
            clearTimeout(timer)
            glow?.stop()
        }
    }, [opacity, reducedMotion, reveal])
    return (
        <View ref={ref} collapsable={false} pointerEvents="none" className="absolute inset-0">
            {/* the soft tint alone was lost on a raised row: an accent edge around it makes the row stand out */}
            <Animated.View style={{ flex: 1, backgroundColor: colors.smAccentSoft, borderWidth: 2, borderColor: colors.smAccent, opacity }} />
        </View>
    )
}

/** Sub-settings of the switch above them (spoiler parts, blur of adult covers) sit 2rem in */
export const SUB = "pl-8"

/** One row shape for every setting: the name, one sentence under it, the value or the switch on the right */
export const ROW = "w-full flex-row items-center gap-3 bg-sm-surface-raised px-4 py-3 active:bg-sm-surface-control"
export const rowHeight = (note: unknown) => note ? "min-h-[60px]" : "min-h-14"
export const VALUE = "text-right text-sm text-sm-text-muted"
export const VALUE_STYLE = { flexShrink: 0, maxWidth: "55%" } as const
/** A path can lose its middle, a label like "Bibliotheksordner" must not break inside the word */
export const PATH_STYLE = { ...VALUE_STYLE, maxWidth: "40%" } as const
/** A value that may wrap leaves the name and its note the wider side (VE1) */
export const WRAPPED_VALUE_STYLE = { flexShrink: 0, maxWidth: "42%" } as const

/** Where a setting lives: only on this device, or carried to the user's other devices by the account's sync */
export type SettingScope = "device" | "synced"

export function scopeText(t: Translate, scope: SettingScope | undefined) {
    if (!scope) return undefined
    return scope === "device" ? t("This device only", "Nur dieses Gerät") : t("Same on all your devices", "Auf allen Geräten gleich")
}

/** Without an account nothing travels, so "same on all your devices" is left out (VH10) */
export function useShownScope(scope: SettingScope | undefined) {
    const signedIn = useAtomValue(accountAtom).signedIn
    return scope === "synced" && !signedIn ? undefined : scope
}

/** A note as it is true now: with "Everything the same on all devices" on, no "Only on this device." */
export function useTrueNote(note: string | undefined, staysHere = false) {
    const t = useTr()
    const signedIn = useAtomValue(accountAtom).signedIn
    const same = useAtomValue(sameEverywhereAtom)
    return note && same && signedIn && !staysHere ? noteWithout(note, t("Only on this device.", "Nur auf diesem Gerät.")) : note
}

export function changedText(t: Translate, changed: boolean | undefined) {
    return changed ? t("Changed from default", "Weicht vom Standard ab") : undefined
}

export function spoken(...parts: (string | undefined)[]) {
    return parts.filter(Boolean).join(", ")
}

/**
 * The text side of a row: name, note, where the setting lives. A value that is not the default puts an accent dot right
 * after the name, on its last line and never alone on a new one (as a box beside a wrapped name it stood out between
 * the text and the switch, S22/Pixel Tablet).
 */
export function RowText({ label, note, scope, changed, tone, className }: {
    label: string
    note?: string
    scope?: SettingScope
    changed?: boolean
    tone?: "danger" | "accent"
    className?: string
}) {
    const colors = useThemeColors()
    const t = useTr()
    const ScopeIcon = scope === "device" ? Smartphone : RefreshCw
    return (
        <View className={cn("min-w-0 gap-0.5", className ?? "flex-1")}>
            <Text accessibilityLabel={spoken(label, changedText(t, changed))}
                className={cn("text-base", tone === "danger" && "text-sm-danger", tone === "accent" && "text-sm-accent")}>
                {label}
                {/* the word instead of an unexplained dot */}
                {changed && <Text className="text-xs font-semibold" style={{ color: colors.smAccent }}>{"  " + t("Changed", "Geändert")}</Text>}
            </Text>
            {!!note && <Muted className="text-[13px] leading-[19px]">{note}</Muted>}
            {!!scope && <View className="mt-0.5 flex-row items-center gap-1.5">
                <ScopeIcon size={12} color={colors.smTextSubtle} />
                <Text className="text-xs text-sm-text-subtle">{scopeText(t, scope)}</Text>
            </View>}
        </View>
    )
}
