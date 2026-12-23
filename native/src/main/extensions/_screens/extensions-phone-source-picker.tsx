import { useHostPickerSources } from "@/aniyomi"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { useInstallExternalExtension } from "@/api/hooks/extensions.hooks"
import { LoadingRows, Notice, RowGroup, TextAction } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Sheet, SheetGroup, useSheetScroll } from "@/components/ui/sheet/sheet"
import { Text } from "@/components/ui/text/text"
import { appLanguageAtom, type Translate } from "@/lib/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { PickSourceStepText, usePickSourceStep } from "@/main/_features/tour/mobile-tutorial"
import type { PickSheetExit } from "@/main/_features/tour/tour-logic"
import { TOUR_TARGETS } from "@/main/_features/tour/tour-targets"
import { useQueryClient } from "@tanstack/react-query"
import { useAtomValue } from "jotai"
import Check from "lucide-react-native/icons/check"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import Download from "lucide-react-native/icons/download"
import SearchCheck from "lucide-react-native/icons/search-check"
import React from "react"
import { AccessibilityInfo, ActivityIndicator, Pressable, View } from "react-native"
import { extensionMeta } from "../_lib/extensions-phone"
import {
    availableKinds, defaultKind, defaultLanguage, installedSourceCount, languageChips, type LanguageChip, pickSources, shownLanguageChips,
    type SourceEntry, type SourceKind, sourceKindLabel, sourceKindNote, sourceLanguageLabel,
} from "../_lib/source-picker"
import { ExtensionIcon } from "./extensions-phone-sheets"
import { SourceCheckLine, useExtensionSourceCheck } from "./extensions-phone-source-check"

/**
 * "Pick your sources": what the user wants to do with the marketplace in use (watch, read, torrents) and in which
 * language, then the matching sources with one install button each. It opens after a marketplace was added and from the
 * Marketplace tab. Nothing is installed without a tap; the order is the marketplace's own (source-picker.ts).
 * In the setup tour the card points at this sheet (on a phone a line at its top instead), and its two buttons lead the tour on
 * (usePickSourceStep).
 */
export function SourcePickerSheet({ t, open, onOpenChange, extensions, loading, failed, installedIds, onOtherMarketplace }: {
    t: Translate
    open: boolean
    onOpenChange: (open: boolean) => void
    /** The marketplace in use, as its list was loaded */
    extensions: SourceEntry[] | undefined
    loading: boolean
    failed: boolean
    installedIds: Set<string>
    /** "Add another marketplace": opens the sheet for a marketplace link */
    onOtherMarketplace: () => void
}) {
    const queryClient = useQueryClient()
    const colors = useThemeColors()
    const appLanguage = useAtomValue(appLanguageAtom)
    const [chosenKind, setChosenKind] = React.useState<SourceKind | null>(null)
    const [chosenLanguage, setChosenLanguage] = React.useState<string | null>(null)
    const [allLanguages, setAllLanguages] = React.useState(false)
    // installed from this sheet, before the list of installed extensions has them
    const [added, setAdded] = React.useState<Set<string>>(() => new Set())

    // installed APK sources join the marketplace's, marked "APK"
    const apkSources = useHostPickerSources()
    const sources = React.useMemo(() => [...(extensions ?? []), ...apkSources], [extensions, apkSources])
    const kinds = React.useMemo(() => availableKinds(sources), [sources])
    const kind = chosenKind && kinds.includes(chosenKind) ? chosenKind : defaultKind(kinds)
    const chips = React.useMemo(() => languageChips(sources, kind, appLanguage), [sources, kind, appLanguage])
    const language = chosenLanguage && chips.some(chip => chip.language === chosenLanguage) ? chosenLanguage : defaultLanguage(appLanguage)
    const languages = shownLanguageChips(chips, appLanguage, language, allLanguages)
    const pick = React.useMemo(() => pickSources(sources, kind, language), [sources, kind, language])
    const installed = React.useMemo(() => new Set([...installedIds, ...added, ...apkSources.map(source => source.id)]), [installedIds, added, apkSources])
    const hasSource = installedSourceCount(sources, installed) > 0
    // the installed line points at "Read manga" while manga sources are offered and another kind is shown
    const { showsText, leave } = usePickSourceStep(open, hasSource, kinds.includes("manga-provider") && kind !== "manga-provider")

    const close = (how: PickSheetExit) => {
        leave(how)
        onOpenChange(false)
        if (how === "other-marketplace") onOtherMarketplace()
    }
    const onInstalled = React.useCallback((id: string) => setAdded(before => new Set(before).add(id)), [])
    const rows = (items: SourceEntry[]) => (
        <RowGroup>
            {items.map(extension => <SourceRow key={extension.id} t={t} extension={extension} installed={installed.has(extension.id)} onInstalled={onInstalled} />)}
        </RowGroup>
    )
    const otherMarketplace = (
        <View className="flex-row">
            <Button intent="secondary" wrapperClassName="flex-1" onPress={() => close("other-marketplace")}>{t("Add another marketplace", "Anderen Marktplatz hinzufügen")}</Button>
        </View>
    )

    return (
        <Sheet open={open} onOpenChange={next => { if (!next && open) close("closed") }} title={t("Pick your sources", "Wähle deine Quellen")}
            tourTarget={TOUR_TARGETS.pickSheet}
            footer={<>
                <Button intent="secondary" size="lg" labelLines={2} wrapperClassName="flex-1" onPress={() => close("skip")}>{t("Skip for now", "Vorerst überspringen")}</Button>
                <Button size="lg" wrapperClassName="flex-1" disabled={!hasSource} onPress={() => close("done")}>{t("Done", "Fertig")}</Button>
            </>}>
            {/* the phone's tour step: its text here instead of a card over the sheet; read out again once a source is in */}
            {showsText && (
                <View accessibilityLiveRegion="polite" className="rounded-2xl bg-sm-accent-soft px-4 py-3">
                    <PickSourceStepText />
                </View>
            )}
            {loading ? <LoadingRows label={t("Loading sources", "Quellen werden geladen")} />
                : failed ? <Notice text={t("The marketplace could not be loaded.", "Der Marktplatz konnte nicht geladen werden.")}>
                    <TextAction label={t("Try again", "Erneut versuchen")}
                        onPress={() => void queryClient.refetchQueries({ queryKey: [API_ENDPOINTS.EXTENSIONS.GetMarketplaceExtensions.key], type: "active" })} />
                </Notice>
                    : !kinds.length ? (
                        <View className="gap-3">
                            <Notice text={t("This marketplace has no streaming, manga or torrent sources.", "Dieser Marktplatz hat keine Streaming-, Manga- oder Torrent-Quellen.")} />
                            {otherMarketplace}
                        </View>
                    ) : (
                        <>
                            <SheetGroup title={t("What do you want to do?", "Was willst du machen?")}>
                                <RowGroup>
                                    {kinds.map(item => <KindRow key={item} t={t} kind={item} chosen={item === kind} onPress={() => setChosenKind(item)} />)}
                                </RowGroup>
                            </SheetGroup>

                            {!!kind && (
                                <SheetGroup title={t("Language", "Sprache")}>
                                    <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
                                        {languages.shown.map(chip => <LanguageChipButton key={chip.language} t={t} chip={chip} chosen={chip.language === language}
                                            onPress={() => {
                                                setChosenLanguage(chip.language)
                                                setAllLanguages(false)
                                            }} />)}
                                        {languages.more && (
                                            <Pressable accessibilityRole="button" onPress={() => setAllLanguages(true)}
                                                className="min-h-12 flex-row items-center gap-1.5 rounded-full bg-sm-surface-raised px-4 active:bg-sm-surface-control">
                                                <Text className="text-sm font-medium text-sm-text-muted">{t("Other language", "Andere Sprache")}</Text>
                                                <ChevronDown size={16} color={colors.smTextMuted} />
                                            </Pressable>
                                        )}
                                    </View>
                                </SheetGroup>
                            )}

                            {!!kind && (pick.empty ? (
                                <View className="gap-4">
                                    <Text className="text-sm leading-[21px] text-sm-text-muted">
                                        {t(`This marketplace has no ${sourceLanguageLabel(language, t)} sources for ${sourceKindLabel(kind, t)}.`,
                                            `Dieser Marktplatz hat keine Quellen auf ${sourceLanguageLabel(language, t)} für ${sourceKindLabel(kind, t)}.`)}
                                    </Text>
                                    {pick.multi.length > 0 && (
                                        <SheetGroup title={t("These work in several languages", "Diese gibt es in mehreren Sprachen")}>{rows(pick.multi)}</SheetGroup>
                                    )}
                                    {pick.english.length > 0 && (
                                        <SheetGroup title={t("English sources", "Englische Quellen")}>{rows(pick.english)}</SheetGroup>
                                    )}
                                    {otherMarketplace}
                                </View>
                            ) : (
                                // the chosen language as its chip counts it, the several-language sources under their own title
                                <View className="gap-4">
                                    <View className="gap-2">
                                        <Text className="text-xs text-sm-text-subtle" style={{ fontVariant: ["tabular-nums"] }}>
                                            {pick.items.length === 1 ? t("1 source matches", "1 Quelle passt") : t(`${pick.items.length} sources match`, `${pick.items.length} Quellen passen`)}
                                        </Text>
                                        {rows(pick.items)}
                                    </View>
                                    {pick.multi.length > 0 && (
                                        <SheetGroup title={t("These work in several languages", "Diese gibt es in mehreren Sprachen")}>{rows(pick.multi)}</SheetGroup>
                                    )}
                                </View>
                            ))}

                            <View className="gap-1">
                                <Text className="text-xs leading-[18px] text-sm-text-muted">
                                    {t("Sources can stop working. Installing two is a good idea.", "Quellen können ausfallen. Zwei zu installieren ist eine gute Idee.")}
                                </Text>
                                <Text className="text-xs leading-[18px] text-sm-text-subtle">
                                    {t("Sorted by language, then in the marketplace's own order. Seanime Mobile does not rate sources.",
                                        "Sortiert nach Sprache, danach in der Reihenfolge des Marktplatzes. Seanime Mobile bewertet keine Quellen.")}
                                </Text>
                            </View>
                        </>
                    )}
        </Sheet>
    )
}

function KindRow({ t, kind, chosen, onPress }: { t: Translate, kind: SourceKind, chosen: boolean, onPress: () => void }) {
    const colors = useThemeColors()
    const note = sourceKindNote(kind, t)
    return (
        <Pressable accessibilityRole="radio" accessibilityState={{ checked: chosen }} onPress={onPress}
            className={cn("min-h-14 flex-row items-center gap-3 px-4 py-2.5", chosen ? "bg-sm-accent-soft" : "bg-sm-surface-raised active:bg-sm-surface-control")}>
            <View className="min-w-0 flex-1 gap-px">
                <Text className={cn("font-semibold", chosen && "text-sm-accent")}>{sourceKindLabel(kind, t)}</Text>
                {!!note && <Text className="text-[13px] leading-[19px] text-sm-text-muted">{note}</Text>}
            </View>
            {chosen && <Check size={20} color={colors.smAccent} />}
        </Pressable>
    )
}

/** A language with the number of sources it has; the app's own language stays in the row with 0, dimmed. `label` names another choice. */
export function LanguageChipButton({ t, chip, chosen, onPress, label }: { t: Translate, chip: LanguageChip, chosen: boolean, onPress: () => void, label?: string }) {
    return (
        <Pressable accessibilityRole="radio" accessibilityState={{ checked: chosen }} onPress={onPress}
            className={cn("min-h-12 flex-row items-center gap-1.5 rounded-full px-4", chosen ? "bg-sm-accent-soft" : "bg-sm-surface-raised active:bg-sm-surface-control",
                !chip.count && "opacity-60")}>
            <Text className={cn("text-sm", chosen ? "font-semibold text-sm-accent" : "font-medium text-sm-text-muted")}>{label ?? sourceLanguageLabel(chip.language, t)}</Text>
            <Text className={cn("text-sm", chosen ? "font-semibold text-sm-accent" : "text-sm-text-subtle")} style={{ fontVariant: ["tabular-nums"] }}>{chip.count}</Text>
        </Pressable>
    )
}

/** One source with its install button, as a marketplace row; installed ones show a check instead */
function SourceRow({ t, extension, installed, onInstalled }: { t: Translate, extension: SourceEntry, installed: boolean, onInstalled: (id: string) => void }) {
    const colors = useThemeColors()
    const { mutate: install, isPending } = useInstallExternalExtension()
    const name = extension.name
    const meta = extensionMeta(extension, t)
    const check = useExtensionSourceCheck(extension, t)
    // the check's result line grows the row; a row just above the footer would keep it under "Skip for now"/"Done"
    // (S22 29.11.), so once the check ends the sheet scrolls the row into view
    const sheetScroll = useSheetScroll()
    const rowRef = React.useRef<React.ComponentRef<typeof View>>(null)
    const wasBusy = React.useRef(false)
    React.useEffect(() => {
        if (wasBusy.current && !check.busy) sheetScroll?.(rowRef)
        wasBusy.current = check.busy
    }, [check.busy, sheetScroll])
    return (
        <View ref={rowRef} collapsable={false} className="min-h-[68px] flex-row items-center bg-sm-surface-raised">
            <View className="min-w-0 flex-1 flex-row items-center gap-3.5 self-stretch py-3 pl-4">
                <ExtensionIcon extension={extension} />
                <View className="min-w-0 flex-1 gap-0.5">
                    <View className="flex-row items-center gap-2">
                        <Text numberOfLines={1} className="shrink font-semibold leading-[20px]">{name}</Text>
                        {extension.kind === "apk" && (
                            <View accessible accessibilityLabel={t("APK extension", "APK-Erweiterung")} className="rounded-full bg-sm-surface-control px-2 py-px">
                                <Text className="text-[11px] font-semibold text-sm-text-muted">APK</Text>
                            </View>
                        )}
                    </View>
                    {!!extension.description && <Text numberOfLines={2} className="text-[13px] leading-[19px] text-sm-text-muted">{extension.description}</Text>}
                    {!!meta && <Text numberOfLines={1} className="text-xs text-sm-text-subtle">{meta}</Text>}
                    {!!extension.markedBroken && (
                        <Text className="text-xs text-sm-danger">{t("Marked as not working by this marketplace", "Laut diesem Marktplatz funktioniert sie nicht")}</Text>
                    )}
                    {extension.kind !== "apk" && <SourceCheckLine check={check} type={extension.type} t={t} className="text-xs" />}
                </View>
            </View>
            {installed ? (
                <View accessible accessibilityLabel={t(`${name} is installed`, `${name} ist installiert`)} className="mx-3 min-h-12 items-center justify-center gap-0.5">
                    <Check size={20} color={colors.smAccent} />
                    <Text className="text-[11px] font-medium text-sm-text-muted">{t("Installed", "Installiert")}</Text>
                </View>
            ) : (<>
                {check.checkable && (
                    <Pressable accessibilityRole="button" accessibilityLabel={t(`Check ${name}`, `${name} prüfen`)}
                        accessibilityHint={check.blocked ? t("Another check is running.", "Eine andere Prüfung läuft.") : undefined}
                        accessibilityState={{ busy: check.busy, disabled: check.busy || check.blocked }} disabled={check.busy || check.blocked}
                        onPress={check.start}
                        // while another row checks, the button reads as off (55 % alone looked fully active on the tablet, 29.11.)
                        className={cn("ml-2 h-12 w-12 items-center justify-center rounded-full bg-sm-surface-control active:bg-sm-surface-sunken", check.blocked && "opacity-40")}>
                        {check.busy ? <ActivityIndicator size="small" color={colors.smText} /> : <SearchCheck size={20} color={check.blocked ? colors.smTextMuted : colors.smText} />}
                    </Pressable>
                )}
                <Pressable accessibilityRole="button" accessibilityLabel={t(`Install ${name}`, `${name} installieren`)} disabled={isPending}
                    onPress={() => {
                        install({ manifestUri: extension.manifestURI }, {
                            onSuccess: () => {
                                onInstalled(extension.id)
                                // the row already shows the check and "Installed", a toast would cover the sheet head
                                AccessibilityInfo.announceForAccessibility(t(`Installed ${name}`, `${name} installiert`))
                            },
                        })
                    }}
                    className="mx-2 h-12 w-12 items-center justify-center rounded-full bg-sm-accent-soft active:bg-sm-accent-strong">
                    {isPending ? <ActivityIndicator size="small" color={colors.smAccent} /> : <Download size={20} color={colors.smAccent} />}
                </Pressable>
            </>)}
        </View>
    )
}
