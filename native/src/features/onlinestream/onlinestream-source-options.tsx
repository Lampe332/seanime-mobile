import { cn } from "@/components/ui/core/styling"
import { Select } from "@/components/ui/select/select"
import { Dialog, Sheet } from "@/components/ui/sheet/sheet"
import { Muted, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import RefreshCw from "lucide-react-native/icons/refresh-cw"
import Search from "lucide-react-native/icons/search"
import Settings from "lucide-react-native/icons/settings"
import React from "react"
import { ActivityIndicator, Pressable, View } from "react-native"
import { Tabs } from "@/components/ui/tabs/tabs"
import { ADD_PROVIDER } from "@/features/onlinestream/logic/use-online-source-switch"

type Option = { value: string, label: string }

type SourceOptionsProps = {
    providers: Option[]
    provider: string
    onProvider: (provider: string) => void
    servers: Option[]
    server: string | undefined
    onServer: (server: string) => void
    /** Sub/Dub; none for a source that does not tell them apart */
    audio: React.ReactNode
    /** download, more options and list/grid */
    buttons: React.ReactNode
    tryAll: React.ReactNode
}

/** Source and server, Sub/Dub and the round buttons above the player. New look: two compact pills with their caption inside */
export function SourceOptions({ fresh, ...props }: SourceOptionsProps & { fresh: boolean }) {
    const t = useTr()
    const label = t("Sources & playback options", "Quellen & Wiedergabeoptionen")
    const providers = [...props.providers, { value: ADD_PROVIDER, label: t("Find more sources", "Weitere Quellen finden") }]
    const actions = <>
        <View className="flex-row items-center gap-2">
            {props.audio}
            <View className="flex-1" />
            {props.buttons}
        </View>
        {!!props.tryAll && <View className="-mx-2 flex-row">{props.tryAll}</View>}
    </>
    if (fresh) return <View accessibilityLabel={label} className="gap-2.5 pb-3 pt-2">
        <View className="flex-row gap-2">
            <Select accessibilityLabel={t("Source", "Quelle")} prefix={t("Source", "Quelle")} value={props.provider} placeholder={t("Select source", "Quelle auswählen")}
                options={providers} onValueChange={props.onProvider} className="min-w-0 flex-1" triggerClassName="min-h-12 rounded-full pl-4 pr-3" valueClassName="font-semibold" />
            {!!props.servers.length && <Select accessibilityLabel={t("Server", "Server")} prefix={t("Server", "Server")} value={props.server} placeholder={t("Server", "Server")}
                disabled={props.servers.length <= 1} options={props.servers} onValueChange={props.onServer}
                className="min-w-0 flex-1" triggerClassName="min-h-12 rounded-full pl-4 pr-3" valueClassName="font-semibold" />}
        </View>
        {actions}
    </View>
    return <View accessibilityLabel={label} className="gap-2 pb-3 pt-4">
        <View className="flex-row flex-wrap gap-2">
            <View className="min-w-[136px] flex-1 gap-1">
                <Text className="px-1 text-xs font-semibold leading-[15.6px] text-sm-text-muted">{t("Source", "Quelle")}</Text>
                <Select accessibilityLabel={t("Source", "Quelle")} value={props.provider} placeholder={t("Select source", "Quelle auswählen")}
                    options={providers} onValueChange={props.onProvider} triggerClassName="rounded-surface-sm" />
            </View>
            {!!props.servers.length && <View className="min-w-[136px] flex-1 gap-1">
                <Text className="px-1 text-xs font-semibold leading-[15.6px] text-sm-text-muted">{t("Server", "Server")}</Text>
                <Select accessibilityLabel={t("Server", "Server")} value={props.server} placeholder={t("Server", "Server")} disabled={props.servers.length <= 1} triggerClassName="rounded-surface-sm"
                    options={props.servers} onValueChange={props.onServer} />
            </View>}
        </View>
        {actions}
    </View>
}

/** Sub/Dub ("Sub" and "Dub" in every language); the half just picked shows a spinner until its list is there */
export function AudioSwitch({ dubbed, canSwitch, pending, onChange, className }: {
    dubbed: boolean
    /** false: the source has no dub at all, so there is nothing to switch */
    canSwitch: boolean
    pending?: boolean
    onChange: (dub: boolean) => void
    className?: string
}) {
    const colors = useThemeColors()
    const t = useTr()
    if (!canSwitch) return <View className="min-h-12 justify-center px-2"><Muted className="text-[13px]">{t("Sub only", "Nur Sub")}</Muted></View>
    return <View accessibilityLabel={t("Audio", "Ton")} accessibilityState={{ busy: pending !== undefined }} className={className}>
        <Tabs value={dubbed ? "dub" : "sub"} onValueChange={value => onChange(value === "dub")}
            items={[{ value: "sub", label: "Sub" }, { value: "dub", label: "Dub" }]} />
        {pending !== undefined && <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, right: pending ? 10 : "50%", marginRight: pending ? 0 : 6, justifyContent: "center" }}>
            <ActivityIndicator size={14} color={colors.smAccent} />
        </View>}
    </View>
}

/** Tries every source in turn, or cancels the running trial */
export function TryAllAction({ trying, onPress }: { trying: boolean, onPress: () => void }) {
    const colors = useThemeColors()
    const t = useTr()
    return <Pressable accessibilityRole="button" accessibilityState={{ disabled: false }} disabled={false} onPress={onPress}
        className="min-h-12 shrink flex-row items-center gap-1.5 rounded-full px-2 active:bg-sm-surface-raised">
        <RefreshCw size={18} color={colors.smWarning} />
        <Text className="shrink text-[13px] font-medium" style={{ color: colors.smWarning }}>{trying ? t("Cancel", "Abbrechen") : t("Try all available sources", "Alle verfügbaren Quellen probieren")}</Text>
    </Pressable>
}

/** What rarely changes, behind the round options button */
export function SourceOptionsSheet({ open, onOpenChange, onMatch, onSavedStreams }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** undefined: this source has nothing to match */
    onMatch: (() => void) | undefined
    onSavedStreams: () => void
}) {
    const colors = useThemeColors()
    const t = useTr()
    return <Sheet compact open={open} onOpenChange={onOpenChange} title={t("Source options", "Quellen-Optionen")}>
        <View className="gap-1">
            {onMatch && <Pressable accessibilityRole="button" onPress={() => { onOpenChange(false); onMatch() }}
                className="min-h-12 flex-row items-center gap-3 rounded-surface-sm px-3 active:bg-sm-surface-control">
                <Search size={19} color={colors.smTextMuted} />
                <Text className="flex-1 text-[16px] text-sm-text">{t("Match by hand", "Von Hand zuordnen")}</Text>
            </Pressable>}
            <Pressable accessibilityRole="button" onPress={() => { onOpenChange(false); onSavedStreams() }}
                className="min-h-12 flex-row items-center gap-3 rounded-surface-sm px-3 active:bg-sm-surface-control">
                <Settings size={19} color={colors.smTextMuted} />
                <Text className="flex-1 text-[16px] text-sm-text">{t("Saved streams", "Gespeicherte Streams")}</Text>
            </Pressable>
        </View>
    </Sheet>
}

export function SavedStreamsDialog({ open, onOpenChange, clearing, onClear }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    clearing: boolean
    onClear: () => void
}) {
    const t = useTr()
    return <Dialog open={open} onOpenChange={onOpenChange} title={t("Saved streams", "Gespeicherte Streams")}
        description={t("Clears the saved streams of this anime. Use it when an episode does not load or stops.",
            "Leert die gespeicherten Streams dieses Anime. Hilft, wenn eine Folge nicht lädt oder hängt.")}>
        <View className="gap-2">
            {/* The request stays pending until the source is fetched again, which can take long; the cache is cleared right
                away and a toast confirms it, so the dialog closes at once */}
            <Pressable accessibilityRole="button" disabled={clearing} onPress={() => {
                onClear()
                onOpenChange(false)
            }} className={cn("min-h-12 items-center justify-center rounded-surface-sm border border-sm-danger bg-sm-surface-raised active:opacity-80", clearing && "opacity-60")}>
                <Text className="text-[15px] font-semibold text-sm-danger">{clearing ? t("Clearing…", "Wird geleert …") : t("Clear saved streams", "Gespeicherte Streams leeren")}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => onOpenChange(false)}
                className="min-h-12 items-center justify-center rounded-surface-sm bg-sm-surface-raised active:bg-sm-surface-control">
                <Text className="text-[15px] font-semibold">{t("Cancel", "Abbrechen")}</Text>
            </Pressable>
        </View>
    </Dialog>
}
