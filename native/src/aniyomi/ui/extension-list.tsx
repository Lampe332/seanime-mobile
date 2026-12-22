import { useRouter } from "@/lib/navigation"
import { browseHref } from "@/main/extensions/_lib/source-browse"
import Search from "lucide-react-native/icons/search"
import { mangaProviderIdOf } from "../core/manga-provider"
import { providerIdOf } from "../core/provider"
import type { InstalledExtension } from "../core/routes"
// geschrieben nach: src/main/extensions/_screens/extensions-phone-source-picker.tsx (LanguageChipButton, SourceRow)
// The extension list of the APK section: what the trusted repos offer and what is installed, by kind and language.
import { LoadingRows, Notice, RowGroup } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { Dialog } from "@/components/ui/sheet/sheet"
import { Text } from "@/components/ui/text/text"
import { appLanguageAtom, type Translate } from "@/lib/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { defaultLanguage, sourceLanguage, sourceLanguageLabel } from "@/main/extensions/_lib/source-picker"
import { BlockText, ExtensionIcon } from "@/main/extensions/_screens/extensions-phone-sheets"
import { LanguageChipButton } from "@/main/extensions/_screens/extensions-phone-source-picker"
import { useAtomValue } from "jotai"
import Download from "lucide-react-native/icons/download"
import RefreshCw from "lucide-react-native/icons/refresh-cw"
import Settings2 from "lucide-react-native/icons/settings-2"
import Trash from "lucide-react-native/icons/trash"
import React from "react"
import { AccessibilityInfo, ActivityIndicator, Pressable, View } from "react-native"

import type { ExtensionKind } from "../core/repos"
import { useHostExtensions, useInstallHostExtension, useRemoveHostExtension } from "../hooks"
import { HostPreferencesSheet } from "./preferences-sheet"
import {
    defaultHostKind, type ExtensionRow, extensionRows, hostKindChips, hostLanguageChips, iconEntry, incompatibleReason, installProblem, installProblemOf, kindLabel, listView,
    rowActions, rowsFor,
} from "./section-logic"

function statusOf(error: unknown): number | undefined {
    return (error as { response?: { status?: number } } | null)?.response?.status
}

/** `hasRepos`: without one the section above says what to do, so an empty list stays silent */
export function ExtensionList({ t, hasRepos }: { t: Translate, hasRepos: boolean }) {
    const appLanguage = useAtomValue(appLanguageAtom)
    const extensions = useHostExtensions(true)
    const rows = React.useMemo(() => extensionRows(extensions.data), [extensions.data])
    const [chosenKind, setChosenKind] = React.useState<ExtensionKind>()
    const [chosenLanguage, setChosenLanguage] = React.useState<string>()
    const [removing, setRemoving] = React.useState<ExtensionRow | null>(null)
    const [configuring, setConfiguring] = React.useState<ExtensionRow | null>(null)

    const kinds = hostKindChips(rows)
    const kind = chosenKind && kinds.includes(chosenKind) ? chosenKind : defaultHostKind(kinds)
    const chips = hostLanguageChips(rows, kind, appLanguage)
    const language = chosenLanguage && chips.some(chip => chip.language === chosenLanguage) ? chosenLanguage : defaultLanguage(appLanguage)
    const shown = rowsFor(rows, kind, language)
    const failures = extensions.data?.failures.length ?? 0

    const view = listView(extensions)
    if (view === "loading") return <LoadingRows label={t("Loading extensions", "Erweiterungen werden geladen")} count={3} />
    if (view === "error") return <Notice text={t("The extensions could not be loaded.", "Die Erweiterungen konnten nicht geladen werden.")} />

    if (!rows.length && !hasRepos && !failures) return null

    const ofKind = rows.filter(row => row.kind === kind)
    const installedCount = ofKind.filter(row => row.installed).length
    return (
        <View className="gap-3">
            {!rows.length ? (
                <Notice text={t("Your repos have no extensions right now.", "Deine Repos haben gerade keine Erweiterungen.")} />
            ) : (
                <>
                    {/* V19 (R21a): the chips below the repos said nothing of what they filter */}
                    <Text accessibilityRole="header" className="pt-2 text-[15px] font-semibold">{t("Extensions in your repos", "Erweiterungen aus deinen Repos")}</Text>
                    {/* kind and language chips share one wrapping row, so a single language chip does not sit alone */}
                    <View className="flex-row flex-wrap gap-2">
                        <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
                            {kinds.map(item => <LanguageChipButton key={item} t={t} chip={{ language: item, count: rows.filter(row => row.kind === item).length }}
                                chosen={item === kind} label={kindLabel(item, t)} onPress={() => setChosenKind(item)} />)}
                        </View>
                        <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
                        {chips.map(chip => <LanguageChipButton key={chip.language} t={t} chip={chip} chosen={chip.language === language}
                            onPress={() => setChosenLanguage(chip.language)} />)}
                        </View>
                    </View>
                    <Text className="text-xs text-sm-text-subtle">
                        {t(`${installedCount} of ${ofKind.length} installed`, `${installedCount} von ${ofKind.length} installiert`)}
                    </Text>
                    {shown.length
                        ? <RowGroup>{shown.map(row => <HostRow key={row.pkg} t={t} row={row} onRemove={() => setRemoving(row)} onSettings={() => setConfiguring(row)} />)}</RowGroup>
                        : <Notice text={t("Nothing in this language yet.", "In dieser Sprache gibt es noch nichts.")} />}
                </>
            )}
            {failures > 0 && (
                <Text className="text-xs text-sm-text-subtle">
                    {failures === 1
                        ? t("One repo could not be loaded.", "Ein Repo konnte nicht geladen werden.")
                        : t(`${failures} repos could not be loaded.`, `${failures} Repos konnten nicht geladen werden.`)}
                </Text>
            )}
            {configuring && <HostPreferencesSheet key={configuring.pkg} t={t} pkg={configuring.pkg} name={configuring.name} onClose={() => setConfiguring(null)} />}
            {removing && <RemoveExtensionDialog key={removing.pkg} t={t} row={removing} onClose={() => setRemoving(null)} />}
        </View>
    )
}

function HostRow({ t, row, onRemove, onSettings }: { t: Translate; row: ExtensionRow; onRemove: () => void; onSettings: () => void }) {
    const colors = useThemeColors()
    const install = useInstallHostExtension()
    const name = row.name
    const actions = rowActions(row)
    const router = useRouter()
    const browse = browseTargets(useHostExtensions(true).data?.installed?.find(extension => extension.pkg === row.pkg))
    const canInstall = actions.includes("install") || actions.includes("update")
    const updating = row.installed
    const reason = incompatibleReason(row, t)

    const run = () => {
        if (!row.repoId) return
        install.mutate({ repoId: row.repoId, pkg: row.pkg }, {
            onSuccess: () => AccessibilityInfo.announceForAccessibility(updating ? t(`${name} is updated`, `${name} ist aktualisiert`) : t(`${name} is installed`, `${name} ist installiert`)),
            onError: error => AccessibilityInfo.announceForAccessibility(installProblemOf(error, t)),
        })
    }
    const status = install.isPending
        ? (updating ? t("Updating…", "Wird aktualisiert …") : t("Installing…", "Wird installiert …"))
        : install.isError ? installProblemOf(install.error, t)
            : row.broken ? t("Broken: keeps crashing", "Defekt: stürzt wiederholt ab")
            : reason ?? (row.hasUpdate ? t("Update available", "Update verfügbar") : row.installed ? t("Installed", "Installiert") : "")
    const meta = [kindLabel(row.kind, t), sourceLanguageLabel(sourceLanguage(row.lang), t), row.versionName].filter(Boolean).join(" · ")

    return (
        <View className="min-h-[68px] flex-row items-center bg-sm-surface-raised">
            <View className={`min-w-0 flex-1 flex-row items-center gap-3.5 self-stretch py-3 pl-4${row.compatible ? "" : " opacity-60"}`}>
                <ExtensionIcon extension={iconEntry(row)} />
                <View className="min-w-0 flex-1 gap-0.5">
                    <Text numberOfLines={2} className="font-semibold leading-[20px]">{name}</Text>
                    <Text numberOfLines={1} className="text-xs text-sm-text-subtle">{meta}</Text>
                    {!!status && <Text accessibilityLiveRegion="polite" numberOfLines={2} className="text-xs text-sm-text-subtle">{status}</Text>}
                </View>
            </View>
            {canInstall && (
                <Pressable accessibilityRole="button" disabled={install.isPending} onPress={run}
                    accessibilityLabel={actions.includes("update") ? t(`Update ${name}`, `${name} aktualisieren`) : t(`Install ${name}`, `${name} installieren`)}
                    accessibilityState={{ busy: install.isPending, disabled: install.isPending }}
                    className="ml-2 h-12 w-12 items-center justify-center rounded-full bg-sm-accent-soft active:bg-sm-accent-strong">
                    {install.isPending
                        ? <ActivityIndicator size="small" color={colors.smAccent} />
                        : actions.includes("update") ? <RefreshCw size={20} color={colors.smAccent} /> : <Download size={20} color={colors.smAccent} />}
                </Pressable>
            )}
            {row.installed && !row.broken && browse.length > 0 && (
                <Pressable accessibilityRole="button" accessibilityLabel={t(`Browse ${name}`, `${name} durchstöbern`)}
                    onPress={() => router.push(browseHref({ ...browse[0], apk: true, name: browse.length > 1 ? name : browse[0].name, options: browse }))}
                    className="ml-2 h-12 w-12 items-center justify-center rounded-full bg-sm-surface-control active:bg-sm-surface-sunken">
                    <Search size={20} color={colors.smText} />
                </Pressable>
            )}
            {row.installed && !row.broken && (
                <Pressable accessibilityRole="button" accessibilityLabel={t(`Settings of ${name}`, `Einstellungen von ${name}`)} disabled={install.isPending} onPress={onSettings}
                    className="ml-2 h-12 w-12 items-center justify-center rounded-full bg-sm-surface-control active:bg-sm-surface-sunken">
                    <Settings2 size={20} color={colors.smText} />
                </Pressable>
            )}
            {actions.includes("remove") && (
                <Pressable accessibilityRole="button" accessibilityLabel={t(`Remove ${name}`, `${name} entfernen`)} disabled={install.isPending} onPress={onRemove}
                    className="ml-2 h-12 w-12 items-center justify-center rounded-full bg-sm-surface-control active:bg-sm-surface-sunken">
                    <Trash size={20} color={colors.smText} />
                </Pressable>
            )}
            <View className="w-2" />
        </View>
    )
}

function RemoveExtensionDialog({ t, row, onClose }: { t: Translate; row: ExtensionRow; onClose: () => void }) {
    const remove = useRemoveHostExtension()
    const done = () => {
        AccessibilityInfo.announceForAccessibility(t(`${row.name} is removed`, `${row.name} ist entfernt`))
        onClose()
    }
    return (
        <Dialog open onOpenChange={next => !next && onClose()} title={t(`Remove ${row.name}?`, `${row.name} entfernen?`)}
            footer={<>
                <Button intent="secondary" wrapperClassName="grow" onPress={onClose}>{t("Cancel", "Abbrechen")}</Button>
                <Button intent="danger" wrapperClassName="grow" loading={remove.isPending} onPress={() => remove.mutate({ pkg: row.pkg }, { onSuccess: done })}>{t("Remove", "Entfernen")}</Button>
            </>}>
            <BlockText>{remove.isError
                ? installProblem(statusOf(remove.error), t)
                : t("Its sources are removed from the source list. You can install it again from its repo.", "Ihre Quellen verschwinden aus der Quellenauswahl. Du kannst sie aus ihrem Repo wieder installieren.")}</BlockText>
        </Dialog>
    )
}

/** The browsable sources of an installed APK package, as provider ids of the matching kind */
function browseTargets(extension: InstalledExtension | undefined): { provider: string; name: string; kind: "anime" | "manga" }[] {
    if (!extension || !extension.enabled) return []
    const kind = extension.kind === "manga" ? "manga" : "anime"
    const many = extension.sources.length > 1
    return extension.sources.map(source => ({
        provider: kind === "manga" ? mangaProviderIdOf(source.id) : providerIdOf(source.id),
        name: many ? `${source.name} (${source.lang})` : source.name,
        kind,
    }))
}
