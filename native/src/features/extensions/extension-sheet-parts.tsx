import type { ExtensionInfo } from "@/api/types"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { type Translate } from "@/lib/language/app-language"
import { accentInput } from "@/lib/theme/tokens"
import { useThemeColors } from "@/lib/theme/appearance"
import * as Clipboard from "expo-clipboard"
import { Image } from "expo-image"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import ClipboardPaste from "lucide-react-native/icons/clipboard-paste"
import SearchCheck from "lucide-react-native/icons/search-check"
import React from "react"
import { ActivityIndicator, Pressable, TextInput, View } from "react-native"
import { isExtensionIconUrl } from "./logic/extensions-phone"
import { isInsecureAddress } from "./logic/extensions-screen"
import { SourceCheckLine, useExtensionSourceCheck } from "./extensions-phone-source-check"


/*
 * Shared pieces of the Extensions tab's sheets. A sheet's title is the extension's name; the icon and the type line
 * open the body.
 */

/** Android's monospace face for code (Inter has none; Tailwind's font-mono stack does not resolve on Android) */
export const MONO = { fontFamily: "monospace" } as const

/** The extension's own picture on a quiet tile, else its first letter */
export function ExtensionIcon({ extension, large }: { extension: ExtensionInfo | undefined, large?: boolean }) {
    const icon = extension?.icon
    // the picture that failed to load; another icon gets its own try
    const [failedIcon, setFailedIcon] = React.useState<string>()
    const failed = !!icon && failedIcon === icon
    const size = large ? 48 : 44
    return (
        <View style={{ width: size, height: size }} className="items-center justify-center overflow-hidden rounded-surface-sm bg-sm-surface-control">
            {isExtensionIconUrl(icon) && !failed
                ? <Image source={{ uri: icon }} style={{ width: size, height: size }} contentFit="cover" cachePolicy="memory-disk" recyclingKey={icon} onError={() => setFailedIcon(icon)} accessibilityIgnoresInvertColors />
                : <Text className="text-lg font-bold text-sm-text-muted">{(extension?.name?.trim()[0] ?? "?").toUpperCase()}</Text>}
        </View>
    )
}

function SpinnerIcon({ size = 20, color }: { size?: number, color?: string }) {
    const colors = useThemeColors()
    return <ActivityIndicator size={size > 20 ? "large" : "small"} color={color ?? colors.smTextMuted} />
}

type IconType = React.ComponentType<{ size?: number, color?: string }>

/** Icon, label with a note (warning tone for "needs setup"), chevron; a spinner while it works */
export function SheetAction({ icon: Icon, label, note, tone, busy, disabled, onPress }: {
    icon: IconType
    label: string
    note?: string
    tone?: "danger" | "warning"
    busy?: boolean
    disabled?: boolean
    onPress: () => void
}) {
    const colors = useThemeColors()
    const iconColor = tone === "danger" ? colors.smDanger : colors.smTextMuted
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={note ? `${label}, ${note}` : label} accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
            disabled={disabled || busy} onPress={onPress}
            className={cn("min-h-[52px] w-full flex-row items-center gap-3.5 bg-sm-surface-raised px-4 py-2 active:bg-sm-surface-control", (disabled || busy) && "opacity-55")}>
            <View className="w-6 items-center">{busy ? <SpinnerIcon color={iconColor} /> : <Icon size={20} color={iconColor} />}</View>
            <View className="min-w-0 flex-1 gap-px">
                <Text className={cn("text-[15px]", tone === "danger" && "text-sm-danger")}>{label}</Text>
                {!!note && <Text className={cn("text-[13px] leading-[18px]", tone === "warning" ? "font-semibold text-sm-warning" : "text-sm-text-muted")}>{note}</Text>}
            </View>
            <ChevronRight size={18} color={colors.smTextSubtle} />
        </Pressable>
    )
}

/** What needs doing (permissions, an error, an update) with its actions underneath */
export function Block({ title, tone, children, actions }: { title: string, tone?: "warning" | "danger", children?: React.ReactNode, actions?: React.ReactNode }) {
    return (
        <View className="gap-2 rounded-surface bg-sm-surface-raised p-4">
            <Text className={cn("text-base font-bold leading-[21.6px]", tone === "warning" && "text-sm-warning", tone === "danger" && "text-sm-danger")}>{title}</Text>
            {children}
            {!!actions && <View className="mt-1.5 flex-row flex-wrap gap-2">{actions}</View>}
        </View>
    )
}

export function BlockText({ children, className }: { children: React.ReactNode, className?: string }) {
    return <Text className={cn("text-sm leading-[21px] text-sm-text-muted", className)}>{children}</Text>
}

/**
 * "Does it work?": tries a source before it is installed, only when tapped (one search with a popular AniList title,
 * nothing is installed). `inset` when it sits inside a card that is already raised.
 */
export function SourceCheckBlock({ t, extension, inset }: { t: Translate, extension: ExtensionInfo, inset?: boolean }) {
    const themeColors = useThemeColors()
    const check = useExtensionSourceCheck(extension, t)
    if (!check.checkable) return null
    const name = extension.name || extension.id
    const tone = check.tone === "warning" || check.tone === "danger" ? check.tone : undefined
    const title = t("Does it work?", "Funktioniert sie?")
    const busyNote = t("Another check is running.", "Eine andere Prüfung läuft.")
    const action = (
        <Button intent="secondary" wrapperClassName="grow" loading={check.busy} disabled={check.blocked}
            accessibilityLabel={t(`Check ${name}`, `${name} prüfen`)} accessibilityHint={check.blocked ? busyNote : undefined}
            leftIcon={<SearchCheck size={18} color={themeColors.smText} />} onPress={check.start}>
            {t("Check now", "Jetzt prüfen")}
        </Button>
    )
    const body = <>
        {check.state === "idle" && <BlockText>{t("Searches once with a popular title from AniList. Nothing is installed.", "Sucht einmal mit einem beliebten Titel von AniList. Es wird nichts installiert.")}</BlockText>}
        <SourceCheckLine check={check} type={extension.type} t={t} className="text-sm leading-[21px]" />
        {check.blocked && <BlockText>{busyNote}</BlockText>}
    </>
    if (!inset) return <Block title={title} tone={tone} actions={action}>{body}</Block>
    return (
        <View className="gap-2 rounded-surface-sm bg-sm-surface-sunken p-3">
            <Text className={cn("font-bold", tone === "warning" && "text-sm-warning", tone === "danger" && "text-sm-danger")}>{title}</Text>
            {body}
            <View className="mt-1 flex-row">{action}</View>
        </View>
    )
}

/**
 * A filled link field with the paste button inside, its error under it. `pasteInside={false}` when the sheet already
 * has its own big paste button, so there is one way to paste.
 */
export function UrlField({ t, label, value, onChange, placeholder, onSubmit, error, pasteInside = true, insecureHint }: {
    t: Translate
    label: string
    value: string
    onChange: (value: string) => void
    placeholder: string
    onSubmit?: () => void
    error?: string
    pasteInside?: boolean
    /** Replaces the http:// warning about an extension's code (the stream addons say what is at risk for them) */
    insecureHint?: string
}) {
    const colors = useThemeColors()
    const paste = async () => {
        const text = ((await Clipboard.getStringAsync().catch(() => "")) || "").trim()
        if (text) onChange(text)
        else toast.info(t("The clipboard is empty", "Die Zwischenablage ist leer"))
    }
    return (
        <View className="gap-1.5">
            <Text className="text-[13px] font-semibold text-sm-text-muted">{label}</Text>
            <View className="justify-center">
                <TextInput {...accentInput} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.smTextSubtle} accessibilityLabel={label}
                    keyboardType="url" autoCapitalize="none" autoCorrect={false} autoComplete="off" returnKeyType="go" onSubmitEditing={onSubmit}
                    style={error ? { borderWidth: 1.5, borderColor: colors.smDanger } : undefined}
                    className={cn("min-h-[52px] rounded-surface bg-sm-surface-raised pl-4 font-sans text-[15px] text-sm-text", pasteInside ? "pr-14" : "pr-4")} />
                {pasteInside && (
                    <Pressable accessibilityRole="button" accessibilityLabel={t("Paste link", "Link einfügen")} onPress={() => void paste()}
                        className="absolute right-0.5 h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
                        <ClipboardPaste size={20} color={colors.smTextMuted} />
                    </Pressable>
                )}
            </View>
            {error ? <Text className="text-[13px] text-sm-danger">{error}</Text> : isInsecureAddress(value) && (insecureHint ? <Text className="text-[13px] leading-[19.5px] text-sm-warning">{insecureHint}</Text> : <InsecureLinkHint t={t} />)}
        </View>
    )
}

/** Under an http:// link of a marketplace, repository, manifest or code file: its content is not encrypted on the way. */
export function InsecureLinkHint({ t }: { t: Translate }) {
    return (
        <Text className="text-[13px] leading-[19.5px] text-sm-warning">{t("This link uses http://, so it is not encrypted. Someone on the network could swap the extension's code. Use https:// if you can.",
            "Dieser Link nutzt http:// und ist nicht verschlüsselt. Jemand im Netzwerk könnte den Code der Erweiterung austauschen. Nutze https://, wenn möglich.")}</Text>
    )
}
